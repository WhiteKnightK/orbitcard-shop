import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { formatLocalTime } from "@/lib/db";
import {
  getPushPlusConfig,
  sendPushPlusMessage,
  setPushPlusEnabled,
} from "@/lib/pushplus";

// 【功能】获取 PushPlus 推送开关状态与服务端配置的接收人数
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  return NextResponse.json(getPushPlusConfig(), {
    headers: { "Cache-Control": "no-store" },
  });
}

// 【功能】开启或关闭 PushPlus 推送投递
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json()) as { enabled?: boolean };
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { error: "enabled boolean is required" },
        { status: 400 }
      );
    }

    const updated = setPushPlusEnabled(body.enabled);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

// 【功能】发送一条 PushPlus 测试推送以验证 Token 连通性
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const result = await sendPushPlusMessage(
    "[AI代充] PushPlus 推送测试",
    `### 测试推送成功\n- 当前时间：${formatLocalTime()}\n- 覆盖事件：新付款通知、客户客服消息、客服回复通知`,
    { force: true }
  );

  return NextResponse.json(result);
}
