import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { formatLocalTime, getDb, getInternalHmacSecret } from "@/lib/db";

export const ADMIN_COOKIE_NAME = "orbit_admin_session";
export const ADMIN_PREAUTH_COOKIE_NAME = "orbit_admin_preauth";
const KEY_ADMIN_HONEYPOT_STATS = "admin_honeypot_stats";
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const PREAUTH_TTL_SEC = 15 * 60;

const globalAdminSecret = globalThis as unknown as {
  __orbitEphemeralAdminKey?: string;
  __orbitHoneypotLiveCount?: number;
  __orbitHoneypotFlushedAt?: number;
};

// 【功能】生成当前进程一次性随机签名密钥（未配置 ADMIN_PASSWORD 时防静态密钥伪造）
function getEphemeralAdminKey(): string {
  if (!globalAdminSecret.__orbitEphemeralAdminKey) {
    globalAdminSecret.__orbitEphemeralAdminKey = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalAdminSecret.__orbitEphemeralAdminKey;
}

// 【功能】读取管理后台密码配置（生产环境未配置 ADMIN_PASSWORD 时默认锁定禁止弱口令登录）
export function getAdminPasswordConfig(): {
  password: string;
  isDefaultPassword: boolean;
  loginDisabled: boolean;
} {
  const envPwd = process.env.ADMIN_PASSWORD?.trim();
  if (envPwd) {
    return {
      password: envPwd,
      isDefaultPassword: false,
      loginDisabled: false,
    };
  }
  if (process.env.NODE_ENV === "production") {
    return {
      password: getEphemeralAdminKey(),
      isDefaultPassword: false,
      loginDisabled: true,
    };
  }
  return {
    password: "dev-only-local-admin",
    isDefaultPassword: true,
    loginDisabled: false,
  };
}

// 【功能】生成管理会话签名令牌（结合服务端 256 位内部随机密钥与密码摘要，改密即自动吊销旧会话）
export function createAdminSessionToken(): string {
  const { password } = getAdminPasswordConfig();
  const internalKey = getInternalHmacSecret();
  const pwdDigest = crypto.createHash("sha256").update(password).digest("hex");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = String(expiresAt);
  const sig = crypto
    .createHmac("sha256", `orbitcard-admin:${internalKey}:${pwdDigest}`)
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

// 【功能】校验管理会话签名令牌是否有效
export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const { password, loginDisabled } = getAdminPasswordConfig();
  if (loginDisabled) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expiresAt = Number(payload);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const internalKey = getInternalHmacSecret();
  const pwdDigest = crypto.createHash("sha256").update(password).digest("hex");
  const expected = crypto
    .createHmac("sha256", `orbitcard-admin:${internalKey}:${pwdDigest}`)
    .update(payload)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

// 【功能】校验状态变更请求是否来自同源站点（防御跨站与跨子域 CSRF）
export function isSameOriginMutation(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    return false;
  }

  const rawHostHeader =
    process.env.TRUST_FORWARDED_HOST === "true"
      ? request.headers.get("x-forwarded-host") || request.headers.get("host") || ""
      : request.headers.get("host") || "";
  const host = rawHostHeader
    .split(",")[0]
    .trim()
    .toLowerCase();

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (process.env.NODE_ENV === "production" && secFetchSite !== "same-origin") {
    return false;
  }

  return true;
}

// 【功能】检查请求是否具备合法管理员会话且满足同源防伪要求
export function isAdminRequest(request: NextRequest): boolean {
  if (!isSameOriginMutation(request)) {
    return false;
  }
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

// 【功能】提取客户端 IP 网段前缀（IPv4 取 /24、IPv6 取前 3 组），兼顾防跨网段住宅代理池重放与管理员同运营商出口微漂移
function normalizeIpPrefixForPreAuth(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  if (trimmed.includes(".")) {
    const octets = trimmed.split(".");
    if (octets.length === 4) {
      return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
    }
  }
  if (trimmed.includes(":")) {
    return trimmed.split(":").slice(0, 3).join(":");
  }
  return trimmed;
}

// 【功能】生成绑定客户端网段的登录前置挑战令牌（使用 256 位随机内部密钥，与 ADMIN_PASSWORD 完全零关联）
export function createAdminPreAuthToken(ip: string): string {
  const secret = getInternalHmacSecret();
  const expiresAt = Math.floor(Date.now() / 1000) + PREAUTH_TTL_SEC;
  const prefix = normalizeIpPrefixForPreAuth(ip);
  const sig = crypto
    .createHmac("sha256", `orbitcard-admin-preauth:${secret}`)
    .update(`${prefix}|${expiresAt}`)
    .digest("hex");
  return `${expiresAt}.${sig}`;
}

// 【功能】校验登录前置挑战令牌是否与当前客户端网段匹配且在有效期内
export function verifyAdminPreAuthToken(
  token: string | undefined,
  ip: string
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const secret = getInternalHmacSecret();
  const prefix = normalizeIpPrefixForPreAuth(ip);
  const expected = crypto
    .createHmac("sha256", `orbitcard-admin-preauth:${secret}`)
    .update(`${prefix}|${expiresAt}`)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

// 【功能】未登录时返回统一 401 响应
export function unauthorizedAdminResponse() {
  return NextResponse.json(
    { error: "Admin authentication required" },
    { status: 401 }
  );
}

// 【功能】读取管理后台反攻击蜜罐诱饵配置（默认开启诱饵口令 12345678，若与真实管理员密码冲突则自动禁用防误锁）
export function getAdminHoneypotConfig(): {
  enabled: boolean;
  baitPassword: string;
  tauntHeadline: string;
} {
  const baitPassword =
    (process.env.ADMIN_HONEYPOT_PASSWORD || "12345678").trim().slice(0, 128) ||
    "12345678";
  const tauntHeadline =
    (process.env.ADMIN_HONEYPOT_TAUNT || "你他妈还真信了？")
      .trim()
      .slice(0, 120) || "你他妈还真信了？";
  const { password: realPassword, loginDisabled } = getAdminPasswordConfig();
  const collidesWithReal =
    !loginDisabled &&
    Buffer.byteLength(baitPassword) === Buffer.byteLength(realPassword) &&
    crypto.timingSafeEqual(
      Buffer.from(baitPassword, "utf8"),
      Buffer.from(realPassword, "utf8")
    );
  const enabled =
    process.env.ADMIN_HONEYPOT_ENABLED !== "false" && !collidesWithReal;
  return {
    enabled,
    baitPassword,
    tauntHeadline,
  };
}

// 【功能】读取当前已累计捕获的后台蜜罐触发次数
export function getAdminHoneypotHitCount(): number {
  if (typeof globalAdminSecret.__orbitHoneypotLiveCount === "number") {
    return globalAdminSecret.__orbitHoneypotLiveCount;
  }
  let storedCount = 0;
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .get(KEY_ADMIN_HONEYPOT_STATS) as { value?: string } | undefined;
    if (row?.value) {
      const parsed = JSON.parse(row.value) as { totalHits?: number };
      storedCount = Math.max(0, Number(parsed.totalHits || 0));
    }
  } catch {}
  globalAdminSecret.__orbitHoneypotLiveCount = storedCount;
  return storedCount;
}

// 【功能】累加一次蜜罐嘲笑页触发计数并按节流窗口落盘
export function bumpAdminHoneypotViewCount(): number {
  const nextCount = getAdminHoneypotHitCount() + 1;
  globalAdminSecret.__orbitHoneypotLiveCount = nextCount;
  const nowMs = Date.now();
  const lastFlushed = globalAdminSecret.__orbitHoneypotFlushedAt ?? 0;
  if (nowMs - lastFlushed >= 2_500) {
    globalAdminSecret.__orbitHoneypotFlushedAt = nowMs;
    try {
      const db = getDb();
      const row = db
        .prepare("SELECT value FROM app_settings WHERE key = ?")
        .get(KEY_ADMIN_HONEYPOT_STATS) as { value?: string } | undefined;
      let recent: Array<{ ip: string; ua: string; at: string }> = [];
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value) as {
            recent?: Array<{ ip: string; ua: string; at: string }>;
          };
          if (Array.isArray(parsed.recent)) {
            recent = parsed.recent.slice(0, 30);
          }
        } catch {}
      }
      const nowStr = formatLocalTime();
      db.prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).run(
        KEY_ADMIN_HONEYPOT_STATS,
        JSON.stringify({ totalHits: nextCount, recent }),
        nowStr
      );
    } catch {}
  }
  return nextCount;
}

// 【功能】读取脱敏后的后台蜜罐捕获统计与最近咬钩记录（自动隐去末段 IP 与本机自测记录）
export function getPublicHoneypotWallStats(): {
  totalHits: number;
  recentHits: Array<{ maskedIp: string; ua: string; at: string }>;
} {
  const liveTotal = getAdminHoneypotHitCount();
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .get(KEY_ADMIN_HONEYPOT_STATS) as { value?: string } | undefined;
    if (!row?.value) {
      return { totalHits: liveTotal, recentHits: [] };
    }
    const parsed = JSON.parse(row.value) as {
      totalHits?: number;
      recent?: Array<{ ip?: string; ua?: string; at?: string }>;
    };
    const selfIp = (process.env.SERVER_PUBLIC_IP || "154.9.244.41").trim();
    const rawList = Array.isArray(parsed.recent) ? parsed.recent : [];
    const filtered = rawList.filter((item) => {
      const ip = String(item.ip || "").trim();
      return (
        ip &&
        ip !== "127.0.0.1" &&
        ip !== "::1" &&
        ip !== "unknown" &&
        ip !== selfIp
      );
    });
    const recentHits = filtered.slice(0, 20).map((item) => {
      const ip = String(item.ip || "").trim();
      let maskedIp = ip;
      if (ip.includes(".")) {
        const parts = ip.split(".");
        if (parts.length === 4) {
          maskedIp = `${parts[0]}.${parts[1]}.${parts[2]}.*`;
        }
      } else if (ip.includes(":")) {
        maskedIp = `${ip.split(":").slice(0, 3).join(":")}:*`;
      }
      return {
        maskedIp,
        ua: String(item.ua || "unknown").slice(0, 90),
        at: String(item.at || ""),
      };
    });
    return {
      totalHits: liveTotal,
      recentHits,
    };
  } catch {
    return { totalHits: liveTotal, recentHits: [] };
  }
}

// 【功能】记录攻击者触发后台蜜罐诱饵口令的捕获计数与最近 30 条留底
export function recordAdminHoneypotHit(
  ip: string,
  userAgent: string
): { hitNumber: number; capturedAt: string } {
  const capturedAt = formatLocalTime();
  const hitNumber = getAdminHoneypotHitCount() + 1;
  globalAdminSecret.__orbitHoneypotLiveCount = hitNumber;
  globalAdminSecret.__orbitHoneypotFlushedAt = Date.now();
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .get(KEY_ADMIN_HONEYPOT_STATS) as { value?: string } | undefined;
    let recent: Array<{ ip: string; ua: string; at: string }> = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value) as {
          recent?: Array<{ ip: string; ua: string; at: string }>;
        };
        if (Array.isArray(parsed.recent)) {
          recent = parsed.recent.slice(0, 29);
        }
      } catch {}
    }
    const nextRecent = [
      {
        ip: ip.slice(0, 64),
        ua: userAgent.slice(0, 160),
        at: capturedAt,
      },
      ...recent,
    ].slice(0, 30);
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(
      KEY_ADMIN_HONEYPOT_STATS,
      JSON.stringify({ totalHits: hitNumber, recent: nextRecent }),
      capturedAt
    );
    return { hitNumber, capturedAt };
  } catch {
    return { hitNumber, capturedAt };
  }
}
