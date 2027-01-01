import { NextRequest, NextResponse } from "next/server";
import { syncOrderWithUpstream } from "@/lib/fulfillment";
import {
  extractOrderClaimFromCookie,
  ORDER_CLAIM_COOKIE,
  verifyOrderClaimToken,
} from "@/lib/order-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// 【功能】查询单笔订单状态、校验当前客户端归属权签名并节流同步上游进度与人机验证任务
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const ip = getClientIp(request);
  const pollRl = checkRateLimit("order_poll", ip, 45, 60_000);
  if (!pollRl.allowed) {
    return NextResponse.json(
      { error: "Polling too fast, please wait a moment" },
      { status: 429 }
    );
  }

  const rawParams = await context.params;
  const orderNo = (rawParams.orderNo || "").trim().toUpperCase();
  if (!/^OP-[A-Z0-9-]{6,40}$/.test(orderNo)) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const searchParams = request.nextUrl.searchParams;
  let force = searchParams.get("force") === "1";
  if (force) {
    const rl = checkRateLimit("order_force_sync", ip, 8, 60_000);
    if (!rl.allowed) {
      force = false;
    }
  }

  const order = await syncOrderWithUpstream(orderNo, force);
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const headerClaim = (request.headers.get("x-order-claim") || "").trim();
  const queryClaim = (searchParams.get("claim") || "").trim();
  const cookieClaim = extractOrderClaimFromCookie(
    request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
    orderNo
  );
  const claimVerified =
    verifyOrderClaimToken(orderNo, headerClaim) ||
    verifyOrderClaimToken(orderNo, queryClaim) ||
    verifyOrderClaimToken(orderNo, cookieClaim);

  return NextResponse.json(
    { order, claimVerified },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
