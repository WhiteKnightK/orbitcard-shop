import { NextRequest, NextResponse } from "next/server";
import {
  appendOrderClaimCookieValue,
  ORDER_CLAIM_COOKIE,
  signOrderClaimToken,
} from "@/lib/order-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { submitRedeemCodeAndFulfill } from "@/lib/redeem-service";

// 【功能】凭卡密原子核销建单并立即触发自动订阅履约（杜绝孤儿未付单，含防爆破限流）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(
    "redeem_submit",
    getClientIp(request),
    6,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `卡密核销尝试过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const rawBody = await parseJsonObject(request);
    if (!rawBody) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }
    const body = rawBody as {
      code?: unknown;
      sessionJson?: unknown;
      paymentRegion?: unknown;
      authorized?: unknown;
    };

    if (!body.authorized) {
      return NextResponse.json(
        { error: "Authorization confirmation is required" },
        { status: 400 }
      );
    }

    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    const outcome = await submitRedeemCodeAndFulfill({
      rawCode: typeof body.code === "string" ? body.code : "",
      rawSessionJson: body.sessionJson,
      paymentRegion:
        typeof body.paymentRegion === "string" ? body.paymentRegion : undefined,
      visitorId,
      analyticsPath: "/",
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.httpStatus }
      );
    }

    const claimToken = signOrderClaimToken(outcome.order.orderNo);
    const res = NextResponse.json(
      { order: outcome.order, mode: outcome.mode, claimToken },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
    res.cookies.set(
      ORDER_CLAIM_COOKIE,
      appendOrderClaimCookieValue(
        request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
        outcome.order.orderNo,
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
  } catch {
    return NextResponse.json({ error: "Redeem failed" }, { status: 500 });
  }
}
