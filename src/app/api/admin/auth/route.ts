import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminPasswordConfig,
  isAdminRequest,
} from "@/lib/admin-auth";
import {
  checkAdminLoginLock,
  clearAdminLoginFailures,
  getClientIp,
  recordAdminLoginFailure,
} from "@/lib/rate-limit";

// 【功能】检查当前管理员会话状态
export async function GET(request: NextRequest) {
  const { isDefaultPassword } = getAdminPasswordConfig();
  return NextResponse.json(
    {
      authenticated: isAdminRequest(request),
      isDefaultPassword,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// 【功能】校验管理员密码（恒定时间比对 + 防暴力猜密锁定）并签发 HttpOnly 登录 Cookie
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const lock = checkAdminLoginLock(ip);
  if (lock.locked) {
    return NextResponse.json(
      { error: `密码连续错误次数过多，请 ${Math.ceil(lock.retryAfterSec / 60)} 分钟后再试` },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as { password?: string };
    const { password, isDefaultPassword } = getAdminPasswordConfig();
    const candidate = String(body.password || "");

    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(password, "utf8");
    const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!candidate || !matched) {
      recordAdminLoginFailure(ip);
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
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

// 【功能】退出管理后台并清理会话 Cookie
export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
