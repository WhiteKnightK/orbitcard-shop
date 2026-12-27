import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminPasswordConfig,
  isAdminRequest,
} from "@/lib/admin-auth";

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

// 【功能】校验管理员密码并签发 HttpOnly 登录 Cookie
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { password?: string };
    const { password, isDefaultPassword } = getAdminPasswordConfig();

    if (!body.password || body.password !== password) {
      return NextResponse.json(
        { error: "管理员密码错误" },
        { status: 401 }
      );
    }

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
