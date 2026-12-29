import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { notifySupportVisitorMessage } from "@/lib/pushplus";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  addSupportMessage,
  listSessionMessages,
  markSessionReadByVisitor,
} from "@/lib/support-store";

// 【功能】获取当前访客的在线客服聊天记录与未读回复数（支持传入 sessionId 找回历史对话）
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const querySession = searchParams.get("sessionId")?.trim();
  const visitorId =
    (querySession && /^[a-zA-Z0-9_-]{4,64}$/.test(querySession)
      ? querySession
      : null) || request.cookies.get("orbit_vid")?.value;

  if (!visitorId) {
    return NextResponse.json(
      { sessionId: null, messages: [], unreadCount: 0 },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (searchParams.get("markRead") === "1") {
    markSessionReadByVisitor(visitorId);
  }

  const messages = listSessionMessages(visitorId);
  const unreadCount = messages.filter(
    (m) => m.sender === "admin" && !m.readByVisitor
  ).length;

  const res = NextResponse.json(
    { sessionId: visitorId, messages, unreadCount },
    { headers: { "Cache-Control": "no-store" } }
  );
  if (querySession && visitorId === querySession) {
    res.cookies.set("orbit_vid", visitorId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    });
  }
  return res;
}

// 【功能】访客在平台客服发送消息并自动触发 PushPlus 推送通知（含频率限制防刷屏）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit("support_msg", getClientIp(request), 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `发送消息过快，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }
  try {
    const body = (await request.json()) as {
      content?: string;
      orderNo?: string;
    };
    const content = body.content?.trim();
    if (!content) {
      return NextResponse.json(
        { error: "请输入消息内容" },
        { status: 400 }
      );
    }

    let visitorId = request.cookies.get("orbit_vid")?.value;
    const isNewVisitor = !visitorId;
    if (!visitorId) {
      visitorId = `v_${crypto.randomBytes(8).toString("hex")}`;
    }

    const message = addSupportMessage({
      sessionId: visitorId,
      sender: "visitor",
      content,
      orderNo: body.orderNo,
    });

    notifySupportVisitorMessage({
      sessionId: visitorId,
      content: message.content,
      orderNo: message.orderNo,
    });

    const res = NextResponse.json({ message }, { status: 201 });
    if (isNewVisitor) {
      res.cookies.set("orbit_vid", visitorId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 180 * 24 * 60 * 60,
      });
    }
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send message" },
      { status: 500 }
    );
  }
}
