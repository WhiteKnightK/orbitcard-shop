import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { notifySupportAdminReply } from "@/lib/pushplus";
import {
  addSupportMessage,
  countUnreadSupportMessages,
  listSessionMessages,
  listSupportSessions,
  markSessionReadByAdmin,
} from "@/lib/support-store";

// 【功能】管理后台获取客服会话列表或指定会话消息记录
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId")?.trim();

  if (sessionId) {
    markSessionReadByAdmin(sessionId);
    const messages = listSessionMessages(sessionId);
    return NextResponse.json(
      {
        sessionId,
        messages,
        unreadTotal: countUnreadSupportMessages(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const sessions = listSupportSessions();
  return NextResponse.json(
    {
      sessions,
      unreadTotal: countUnreadSupportMessages(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// 【功能】管理后台回复客户消息并触发 PushPlus 推送通知
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json()) as {
      sessionId?: string;
      content?: string;
      orderNo?: string;
    };
    const sessionId = body.sessionId?.trim();
    const content = body.content?.trim();

    if (!sessionId || !content) {
      return NextResponse.json(
        { error: "sessionId and content are required" },
        { status: 400 }
      );
    }

    markSessionReadByAdmin(sessionId);
    const message = addSupportMessage({
      sessionId,
      sender: "admin",
      content,
      orderNo: body.orderNo,
    });

    notifySupportAdminReply({
      sessionId,
      content: message.content,
      orderNo: message.orderNo,
    });

    return NextResponse.json(
      {
        message,
        unreadTotal: countUnreadSupportMessages(),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reply" },
      { status: 500 }
    );
  }
}
