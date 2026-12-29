import { NextRequest, NextResponse } from "next/server";
import { syncOrderWithUpstream } from "@/lib/fulfillment";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// 【功能】查询单笔订单状态并节流同步 Orbitcard 上游进度与人机验证任务
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const { orderNo } = await context.params;
  if (!/^OP-[A-Z0-9-]{6,32}$/i.test(orderNo)) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  let force = new URL(request.url).searchParams.get("force") === "1";
  if (force) {
    const rl = checkRateLimit(
      "order_force_sync",
      getClientIp(request),
      8,
      60_000
    );
    if (!rl.allowed) {
      force = false;
    }
  }

  const order = await syncOrderWithUpstream(orderNo, force);
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  return NextResponse.json(
    { order },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
