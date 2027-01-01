import { NextRequest } from "next/server";

interface RateBucketEntry {
  timestamps: number[];
}

interface LoginLockEntry {
  failures: number[];
  lockedUntil: number;
}

const globalRateState = globalThis as unknown as {
  __orbitRateBuckets?: Map<string, RateBucketEntry>;
  __orbitLoginLocks?: Map<string, LoginLockEntry>;
  __orbitGlobalLoginFailures?: number[];
  __orbitGlobalLoginLockUntil?: number;
};

// 【功能】获取全局内存限流桶映射表
function getBuckets() {
  if (!globalRateState.__orbitRateBuckets) {
    globalRateState.__orbitRateBuckets = new Map();
  }
  return globalRateState.__orbitRateBuckets;
}

// 【功能】获取管理员登录失败锁定表
function getLoginLocks() {
  if (!globalRateState.__orbitLoginLocks) {
    globalRateState.__orbitLoginLocks = new Map();
  }
  return globalRateState.__orbitLoginLocks;
}

const MAX_JSON_BODY_BYTES = 1_048_576;

// 【功能】安全解析 JSON 对象请求体（限制 1MB 原始体积、拦截表单 Content-Type 跨站伪造，格式非法或非对象时统一返回 null）
export async function parseJsonObject(
  request: NextRequest
): Promise<Record<string, unknown> | null> {
  const ct = (request.headers.get("content-type") || "").toLowerCase();
  if (
    ct.includes("application/x-www-form-urlencoded") ||
    ct.includes("multipart/form-data") ||
    ct.includes("text/plain")
  ) {
    return null;
  }
  const clHeader = request.headers.get("content-length");
  if (clHeader) {
    const declaredLen = Number(clHeader);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_JSON_BODY_BYTES) {
      return null;
    }
  }
  try {
    const rawText = await request.text();
    if (!rawText || Buffer.byteLength(rawText, "utf8") > MAX_JSON_BODY_BYTES) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawText);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

// 【功能】提取仅由可信反向代理注入的真实客户端 IP（无代理头时返回空串，供 IP 白名单严格闭锁校验）
export function getVerifiedClientIp(request: NextRequest): string {
  if (process.env.TRUST_CF_CONNECTING_IP === "true") {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp.slice(0, 64);
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last.slice(0, 64);
  }

  return "";
}

// 【功能】从反向代理头提取不可伪造的真实客户端 IP（优先取 Nginx 覆盖的 X-Real-IP 或 XFF 最右侧跳）
export function getClientIp(request: NextRequest): string {
  return getVerifiedClientIp(request) || "127.0.0.1";
}

// 【功能】滑动窗口内存限流（防恶意脚本刷单、猜卡密或刷屏）
export function checkRateLimit(
  bucket: string,
  ip: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const map = getBuckets();

  if (map.size > 5000) {
    for (const [k, v] of map.entries()) {
      if (v.timestamps.every((t) => now - t > windowMs)) {
        map.delete(k);
      }
    }
  }

  const entry = map.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    map.set(key, entry);
    return { allowed: false, retryAfterSec };
  }

  entry.timestamps.push(now);
  map.set(key, entry);
  return { allowed: true, retryAfterSec: 0 };
}

// 【功能】在买家主动取消未支付订单后释放一次建单/取码限流配额
export function releaseRateLimitSlot(bucket: string, ip: string): void {
  const key = `${bucket}:${ip}`;
  const map = getBuckets();
  const entry = map.get(key);
  if (!entry || entry.timestamps.length === 0) {
    return;
  }
  entry.timestamps.pop();
  if (entry.timestamps.length === 0) {
    map.delete(key);
  } else {
    map.set(key, entry);
  }
}

// 【功能】检查管理员登录是否处于单 IP 或全局防爆破锁定期
export function checkAdminLoginLock(ip: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const globalUntil = globalRateState.__orbitGlobalLoginLockUntil ?? 0;
  if (globalUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((globalUntil - now) / 1000)),
    };
  }

  const entry = getLoginLocks().get(ip);
  if (!entry || entry.lockedUntil <= now) {
    return { locked: false, retryAfterSec: 0 };
  }
  return {
    locked: true,
    retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
  };
}

// 【功能】记录管理员密码错误（单 IP 5 次锁 15 分钟；全局 5 分钟错满 20 次触发 5 分钟全局熔断防代理池爆破）
export function recordAdminLoginFailure(ip: string): void {
  const now = Date.now();
  const locks = getLoginLocks();
  if (locks.size > 2000) {
    for (const [k, v] of locks.entries()) {
      if (v.lockedUntil <= now && v.failures.every((t) => now - t > 10 * 60_000)) {
        locks.delete(k);
      }
    }
  }
  const entry = locks.get(ip) ?? { failures: [], lockedUntil: 0 };
  entry.failures = entry.failures.filter((t) => now - t < 10 * 60_000);
  entry.failures.push(now);
  if (entry.failures.length >= 5) {
    entry.lockedUntil = now + 15 * 60_000;
  }
  locks.set(ip, entry);

  const globalFails = (globalRateState.__orbitGlobalLoginFailures ?? []).filter(
    (t) => now - t < 5 * 60_000
  );
  globalFails.push(now);
  globalRateState.__orbitGlobalLoginFailures = globalFails;
  if (globalFails.length >= 20) {
    globalRateState.__orbitGlobalLoginLockUntil = now + 5 * 60_000;
  }
}

// 【功能】登录成功后清空该 IP 的失败计数
export function clearAdminLoginFailures(ip: string): void {
  getLoginLocks().delete(ip);
}
