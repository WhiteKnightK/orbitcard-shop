import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "orbit_admin_session";
export const ADMIN_PREAUTH_COOKIE_NAME = "orbit_admin_preauth";
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const PREAUTH_TTL_SEC = 15 * 60;

const globalAdminSecret = globalThis as unknown as {
  __orbitEphemeralAdminKey?: string;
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
  const { password, loginDisabled } = getAdminPasswordConfig();
  if (loginDisabled) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expiresAt = Number(payload);
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }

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

// 【功能】生成绑定客户端 IP 的登录前置防爆破挑战令牌
export function createAdminPreAuthToken(ip: string): string {
  const { password } = getAdminPasswordConfig();
  const expiresAt = Math.floor(Date.now() / 1000) + PREAUTH_TTL_SEC;
  const payload = `${ip}|${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", `orbitcard-admin-preauth:${password}`)
    .update(payload)
    .digest("hex");
  return `${expiresAt}.${sig}`;
}

// 【功能】校验登录前置挑战令牌是否与当前客户端 IP 匹配且在有效期内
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
  const { password } = getAdminPasswordConfig();
  const expected = crypto
    .createHmac("sha256", `orbitcard-admin-preauth:${password}`)
    .update(`${ip}|${expiresAt}`)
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
