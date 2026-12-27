import { NextRequest, NextResponse } from "next/server";
import { syncOrderWithUpstream } from "@/lib/fulfillment";

// 【功能】查询单笔订单状态并节流同步 Orbitcard 上游进度与人机验证任务
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const { orderNo } = await context.params;
  const force = new URL(request.url).searchParams.get("force") === "1";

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
