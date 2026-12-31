import { NextRequest, NextResponse } from "next/server";
import {
  appendOrderClaimCookieValue,
  ORDER_CLAIM_COOKIE,
  signOrderClaimToken,
} from "@/lib/order-store";
import { checkRateLimit, getClientIp, parseJsonObject } from "@/lib/rate-limit";
import {
  createResellerTopupOrder,
  getAuthenticatedResellerFromRequest,
} from "@/lib/reseller-store";

// 【功能】分销商发起在线余额充值建单（无缝复用站内支付宝扫码与 8 链 USDT/USDC 收银管道）
export async function POST(request: NextRequest) {
  const reseller = getAuthenticatedResellerFromRequest(request);
  if (!reseller) {
    return NextResponse.json({ error: "请先登录分销商账号" }, { status: 401 });
  }

  const rl = checkRateLimit(
    "reseller_topup_create",
    `${reseller.id}:${getClientIp(request)}`,
    12,
    10 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `创建充值单过快，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  try {
    const order = createResellerTopupOrder(reseller.id, Number(body.amountCny));
    const claimToken = signOrderClaimToken(order.orderNo);
    const res = NextResponse.json(
      { ok: true, order, claimToken },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
    res.cookies.set(
      ORDER_CLAIM_COOKIE,
      appendOrderClaimCookieValue(
        request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
        order.orderNo,
        claimToken
      ),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      }
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "创建充值单失败" },
      { status: 400 }
    );
  }
}
