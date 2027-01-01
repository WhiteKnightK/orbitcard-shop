import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const UPSTREAM_GOOGLE_EXT_URL =
  process.env.GOOGLE_COOKIE_EXTENSION_URL?.trim() ||
  "https://file.orbitcard.cc/extensions/google-cookie.zip";
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_ZIP_BYTES = 25 * 1024 * 1024;

const globalExtCache = globalThis as unknown as {
  __orbitGoogleExtZip?: {
    buffer: Buffer;
    expiresAt: number;
  };
  __orbitGoogleExtInFlight?: Promise<Buffer>;
};

// 【功能】校验字节缓冲区是否具备标准 ZIP 本地文件头魔数 PK\x03\x04
function isValidZipArchiveBuffer(buf: Buffer): boolean {
  return (
    buf.byteLength >= 22 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

// 【功能】以流式分块限额方式从上游拉取扩展压缩包并校验 ZIP 魔数
async function fetchUpstreamExtensionZipStreamed(): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(UPSTREAM_GOOGLE_EXT_URL, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Upstream extension fetch failed (${res.status})`);
    }

    const clHeader = res.headers.get("content-length");
    if (clHeader) {
      const declaredBytes = Number(clHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_ZIP_BYTES) {
        controller.abort();
        throw new Error("Extension archive exceeds maximum allowed size");
      }
    }

    if (!res.body) {
      throw new Error("Upstream response body is empty");
    }

    const reader = res.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_ZIP_BYTES) {
          await reader.cancel().catch(() => {});
          controller.abort();
          throw new Error("Extension archive stream exceeded maximum allowed size");
        }
        chunks.push(Buffer.from(value));
      }
    }

    const buf = Buffer.concat(chunks, totalBytes);
    if (!isValidZipArchiveBuffer(buf)) {
      throw new Error("Upstream payload is not a valid ZIP archive");
    }

    globalExtCache.__orbitGoogleExtZip = {
      buffer: buf,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】从纯内存缓存或单飞合并请求加载导出插件压缩包
async function loadGoogleExtensionZipBuffer(): Promise<Buffer> {
  const now = Date.now();
  const mem = globalExtCache.__orbitGoogleExtZip;
  if (mem && mem.expiresAt > now && isValidZipArchiveBuffer(mem.buffer)) {
    return mem.buffer;
  }

  if (!globalExtCache.__orbitGoogleExtInFlight) {
    globalExtCache.__orbitGoogleExtInFlight = fetchUpstreamExtensionZipStreamed()
      .catch((err) => {
        if (mem && isValidZipArchiveBuffer(mem.buffer)) {
          return mem.buffer;
        }
        throw err;
      })
      .finally(() => {
        globalExtCache.__orbitGoogleExtInFlight = undefined;
      });
  }

  return globalExtCache.__orbitGoogleExtInFlight;
}

// 【功能】无痕白标代理下载 Google 导出浏览器扩展压缩包（零磁盘落盘、完全隐藏上游域名与响应头）
export async function GET(request: NextRequest) {
  const rl = checkRateLimit(
    "google_extension_download",
    getClientIp(request),
    20,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `下载请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const zipBuffer = await loadGoogleExtensionZipBuffer();
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition":
          'attachment; filename="google-cookie-helper.zip"',
        "Content-Length": String(zipBuffer.byteLength),
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Extension package temporarily unavailable, please retry shortly" },
      { status: 502 }
    );
  }
}
