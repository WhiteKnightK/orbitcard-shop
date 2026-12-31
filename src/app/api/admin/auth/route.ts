import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_PREAUTH_COOKIE_NAME,
  bumpAdminHoneypotViewCount,
  createAdminPreAuthToken,
  createAdminSessionToken,
  getAdminHoneypotConfig,
  getAdminHoneypotHitCount,
  getAdminPasswordConfig,
  isAdminRequest,
  isSameOriginMutation,
  recordAdminHoneypotHit,
  verifyAdminPreAuthToken,
} from "@/lib/admin-auth";
import {
  checkAdminLoginLock,
  checkRateLimit,
  clearAdminLoginFailures,
  getClientIp,
  parseJsonObject,
  recordAdminLoginFailure,
} from "@/lib/rate-limit";

// 【功能】检查当前管理员会话状态并下发绑定 IP 的前置挑战 Cookie（携带 honeypot=1 时同步累加蜜罐战绩计数）
export async function GET(request: NextRequest) {
  const authenticated = isAdminRequest(request);
  const { isDefaultPassword } = getAdminPasswordConfig();
  const ip = getClientIp(request);
  const isHoneypotView =
    request.nextUrl.searchParams.get("honeypot") === "1";
  let honeypotCount: number | undefined;
  let honeypotTaunt: string | undefined;
  if (isHoneypotView) {
    const hpCfg = getAdminHoneypotConfig();
    honeypotTaunt = hpCfg.tauntHeadline;
    const bumpGate = checkRateLimit("honeypot_view_bump", ip, 1, 3_000);
    honeypotCount = bumpGate.allowed
      ? bumpAdminHoneypotViewCount()
      : getAdminHoneypotHitCount();
  }
  const res = NextResponse.json(
    {
      authenticated,
      isDefaultPassword:
        process.env.NODE_ENV !== "production" && isDefaultPassword,
      ...(honeypotCount !== undefined
        ? { honeypotCount, honeypotTaunt }
        : {}),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
  res.cookies.set(ADMIN_PREAUTH_COOKIE_NAME, createAdminPreAuthToken(ip), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/admin/auth",
    maxAge: 15 * 60,
  });
  return res;
}

// 【功能】校验管理员密码（前置 IP 挑战拦截无状态代理池脚本 + 恒定时间比对 + 防暴力猜密锁定）
export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: "Forbidden cross-origin request" }, { status: 403 });
  }
  const ip = getClientIp(request);
  const preAuthToken = request.cookies.get(ADMIN_PREAUTH_COOKIE_NAME)?.value;
  if (!verifyAdminPreAuthToken(preAuthToken, ip)) {
    return NextResponse.json(
      { error: "安全校验已过期，请刷新后台页面后重试" },
      { status: 403 }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const candidate =
    typeof body.password === "string" ? body.password.slice(0, 256) : "";
  const honeypot = getAdminHoneypotConfig();

  const lock = checkAdminLoginLock(ip);
  if (lock.locked) {
    if (honeypot.enabled && candidate) {
      const hpCandidate = Buffer.from(candidate, "utf8");
      const hpTarget = Buffer.from(honeypot.baitPassword, "utf8");
      if (
        hpCandidate.length === hpTarget.length &&
        crypto.timingSafeEqual(hpCandidate, hpTarget)
      ) {
        const ua = request.headers.get("user-agent") || "";
        const writeGate = checkRateLimit("honeypot_db_write", ip, 3, 60_000);
        const hit = writeGate.allowed
          ? recordAdminHoneypotHit(ip, ua)
          : { hitNumber: getAdminHoneypotHitCount(), capturedAt: "" };
        if (writeGate.allowed) {
          console.warn(
            `[honeypot] Locked IP triggered admin bait password (#${hit.hitNumber}) from IP=${ip}`
          );
        }
        return NextResponse.json(
          {
            authenticated: false,
            honeypot: true,
            taunt: honeypot.tauntHeadline,
            hitNumber: hit.hitNumber,
            capturedAt: hit.capturedAt,
          },
          { status: 418 }
        );
      }
    }
    return NextResponse.json(
      { error: `密码连续错误次数过多，请 ${Math.ceil(lock.retryAfterSec / 60)} 分钟后再试` },
      { status: 429 }
    );
  }

  const { password, isDefaultPassword, loginDisabled } = getAdminPasswordConfig();
  if (loginDisabled) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD is not configured on the server" },
      { status: 503 }
    );
  }

  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(password, "utf8");
  const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!candidate || !matched) {
    recordAdminLoginFailure(ip);
    if (honeypot.enabled && candidate) {
      const hpCandidate = Buffer.from(candidate, "utf8");
      const hpTarget = Buffer.from(honeypot.baitPassword, "utf8");
      const isBaitMatched =
        hpCandidate.length === hpTarget.length &&
        crypto.timingSafeEqual(hpCandidate, hpTarget);
      if (isBaitMatched) {
        const ua = request.headers.get("user-agent") || "";
        const writeGate = checkRateLimit("honeypot_db_write", ip, 3, 60_000);
        const hit = writeGate.allowed
          ? recordAdminHoneypotHit(ip, ua)
          : { hitNumber: getAdminHoneypotHitCount(), capturedAt: "" };
        if (writeGate.allowed) {
          console.warn(
            `[honeypot] Admin bait password triggered (#${hit.hitNumber}) from IP=${ip}`
          );
        }
        return NextResponse.json(
          {
            authenticated: false,
            honeypot: true,
            taunt: honeypot.tauntHeadline,
            hitNumber: hit.hitNumber,
            capturedAt: hit.capturedAt,
          },
          { status: 418 }
        );
      }
    }
    return NextResponse.json(
      { error: "管理员密码错误" },
      { status: 401 }
    );
  }

  clearAdminLoginFailures(ip);

  const token = createAdminSessionToken();
  const res = NextResponse.json({
    authenticated: true,
    isDefaultPassword,
  });
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return res;
}

// 【功能】退出管理后台并清理会话 Cookie
export async function DELETE(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: "Forbidden cross-origin request" }, { status: 403 });
  }
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
