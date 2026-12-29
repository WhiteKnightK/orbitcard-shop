import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "orbit_admin_session";
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;

// 【功能】读取管理后台密码与默认密码状态
export function getAdminPasswordConfig(): {
  password: string;
  isDefaultPassword: boolean;
} {
  const envPwd = process.env.ADMIN_PASSWORD?.trim();
  if (envPwd) {
    return { password: envPwd, isDefaultPassword: false };
  }
  return { password: "admin123", isDefaultPassword: true };
}

// 【功能】生成管理会话签名令牌
export function createAdminSessionToken(): string {
  const { password } = getAdminPasswordConfig();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = String(expiresAt);
  const sig = crypto
    .createHmac("sha256", `orbitcard-admin:${password}`)
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

// 【功能】校验管理会话签名令牌是否有效
export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expiresAt = Number(payload);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const { password } = getAdminPasswordConfig();
  const expected = crypto
    .createHmac("sha256", `orbitcard-admin:${password}`)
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

  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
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

// 【功能】未登录时返回统一 401 响应
export function unauthorizedAdminResponse() {
  return NextResponse.json(
    { error: "Admin authentication required" },
    { status: 401 }
  );
}
