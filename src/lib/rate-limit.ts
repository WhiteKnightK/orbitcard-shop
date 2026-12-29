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
};

function getBuckets() {
  if (!globalRateState.__orbitRateBuckets) {
    globalRateState.__orbitRateBuckets = new Map();
  }
  return globalRateState.__orbitRateBuckets;
}

function getLoginLocks() {
  if (!globalRateState.__orbitLoginLocks) {
    globalRateState.__orbitLoginLocks = new Map();
  }
  return globalRateState.__orbitLoginLocks;
}

// 【功能】从反向代理头提取真实客户端 IP
export function getClientIp(request: NextRequest): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

// 【功能】滑动窗口内存限流（防恶意脚本刷单占死码支付金额坑位或刷屏）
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
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    map.set(key, entry);
    return { allowed: false, retryAfterSec };
  }

  entry.timestamps.push(now);
  map.set(key, entry);
  return { allowed: true, retryAfterSec: 0 };
}

// 【功能】检查管理员登录是否处于暴力猜密锁定期
export function checkAdminLoginLock(ip: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const entry = getLoginLocks().get(ip);
  if (!entry || entry.lockedUntil <= now) {
    return { locked: false, retryAfterSec: 0 };
  }
  return {
    locked: true,
    retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
  };
}

// 【功能】记录管理员密码错误（10 分钟内错满 5 次锁定 15 分钟）
export function recordAdminLoginFailure(ip: string): void {
  const now = Date.now();
  const locks = getLoginLocks();
  const entry = locks.get(ip) ?? { failures: [], lockedUntil: 0 };
  entry.failures = entry.failures.filter((t) => now - t < 10 * 60_000);
  entry.failures.push(now);
  if (entry.failures.length >= 5) {
    entry.lockedUntil = now + 15 * 60_000;
  }
  locks.set(ip, entry);
}

// 【功能】登录成功后清空该 IP 的失败计数
export function clearAdminLoginFailures(ip: string): void {
  getLoginLocks().delete(ip);
}
