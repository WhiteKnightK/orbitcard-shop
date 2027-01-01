import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  appendOrderClaimCookieValue,
  extractOrderClaimFromCookie,
  getInFlightOrdersSet,
  getStoredOrder,
  ORDER_CLAIM_COOKIE,
  setOrderCredential,
  signOrderClaimToken,
  updateStoredOrder,
  verifyOrderClaimToken,
} from "@/lib/order-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { validateAndParseActivationCredential } from "@/lib/redeem-service";
import { RESELLER_TOPUP_PLAN_TYPE } from "@/lib/reseller-store";

// 【功能】已支付订单提交账号凭证并立即触发自动开通（强制校验买家归属权签名防截胡）
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const rl = checkRateLimit(
    "activate_order",
    getClientIp(request),
    8,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `提交过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const rawParams = await context.params;
    const orderNo = (rawParams.orderNo || "").trim().toUpperCase();
    const rawBody = await parseJsonObject(request);
    if (!rawBody) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    if (getInFlightOrdersSet().has(orderNo)) {
      return NextResponse.json(
        { error: "Order is currently being processed, please wait" },
        { status: 409 }
      );
    }

    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (existing.planType === RESELLER_TOPUP_PLAN_TYPE) {
      return NextResponse.json(
        { error: "Wallet top-up orders do not use credential activation" },
        { status: 400 }
      );
    }

    const bodyClaim =
      typeof rawBody.claimToken === "string" ? rawBody.claimToken.trim() : "";
    const headerClaim = (request.headers.get("x-order-claim") || "").trim();
    const cookieClaim = extractOrderClaimFromCookie(
      request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
      orderNo
    );
    const hasValidClaim =
      verifyOrderClaimToken(orderNo, bodyClaim) ||
      verifyOrderClaimToken(orderNo, headerClaim) ||
      verifyOrderClaimToken(orderNo, cookieClaim);

    if (!hasValidClaim) {
      return NextResponse.json(
        {
          error:
            "订单归属权安全签名校验未通过，请在原下单设备打开或使用带安全签名的专属激活链接访问",
        },
        { status: 403 }
      );
    }

    const isFailedRetry =
      existing.status === "failed" &&
      existing.paymentMethod === "direct" &&
      existing.subscriptionSucceeded !== true;
    const priorRetryCount = (
      existing.subscriptionIdempotencyKey.match(/_rt[a-f0-9]+/gi) ?? []
    ).length;

    if (isFailedRetry && priorRetryCount >= 3) {
      return NextResponse.json(
        {
          error:
            "订单自助重试次数已达上限（3 次），请联系右下角在线客服协助核实处理",
        },
        { status: 429 }
      );
    }

    const canActivate =
      existing.status === "awaiting_credential" || isFailedRetry;

    if (!canActivate) {
      return NextResponse.json(
        {
          error:
            existing.status === "pending_payment"
              ? "Order has not been paid yet"
              : "Order is already being processed or completed",
        },
        { status: 409 }
      );
    }

    const credCheck = validateAndParseActivationCredential(
      existing.serviceCode,
      rawBody.sessionJson,
      existing.targetEmail
    );
    if (!credCheck.ok) {
      return NextResponse.json(
        { error: credCheck.error },
        { status: credCheck.httpStatus }
      );
    }

    setOrderCredential(orderNo, credCheck.parsedCredential);
    const retrySuffix = isFailedRetry
      ? `_rt${crypto.randomBytes(2).toString("hex")}`
      : "";
    updateStoredOrder(orderNo, {
      status: "awaiting_credential",
      targetEmail: credCheck.targetEmail,
      failureMessage: undefined,
      ...(isFailedRetry
        ? {
            upstreamTaskNo: undefined,
            subscriptionSucceeded: null,
            createCardIdempotencyKey: `crd_${orderNo}${retrySuffix}`,
            createCardProductCode: undefined,
            createCardInitialAmount: undefined,
            rechargeIdempotencyKey: `rcg_${orderNo}${retrySuffix}`,
            subscriptionIdempotencyKey: `sub_${orderNo}${retrySuffix}`,
          }
        : {}),
    });

    const result = await fulfillPaidOrder(orderNo);
    const canonicalClaim = signOrderClaimToken(orderNo);
    const res = NextResponse.json(result);
    res.cookies.set(
      ORDER_CLAIM_COOKIE,
      appendOrderClaimCookieValue(
        request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
        orderNo,
        canonicalClaim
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
    return NextResponse.json(
      { error: "Failed to activate paid order" },
      { status: 500 }
    );
  }
}
