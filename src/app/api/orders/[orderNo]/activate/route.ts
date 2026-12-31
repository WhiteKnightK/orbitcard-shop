import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  extractOrderClaimFromCookie,
  getInFlightOrdersSet,
  getStoredOrder,
  ORDER_CLAIM_COOKIE,
  setOrderCredential,
  updateStoredOrder,
  verifyOrderClaimToken,
} from "@/lib/order-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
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
    const { orderNo } = await context.params;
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
    const cookieClaim = extractOrderClaimFromCookie(
      request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
      orderNo
    );
    const hasHighEntropyOrderSecret = /^OP-\d{6}-[0-9A-F]{8,24}$/i.test(
      orderNo
    );
    const hasValidClaim =
      verifyOrderClaimToken(orderNo, bodyClaim) ||
      verifyOrderClaimToken(orderNo, cookieClaim);
    const hasForgedClaim =
      Boolean(bodyClaim || cookieClaim) && !hasValidClaim;

    if (hasForgedClaim || (!hasValidClaim && !hasHighEntropyOrderSecret)) {
      return NextResponse.json(
        {
          error:
            "订单校验未通过，请核对完整的 OP- 订单号后重试或联系右下角在线客服",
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

    const body = rawBody as {
      sessionJson?: unknown;
    };

    const validSession =
      (typeof body.sessionJson === "string" &&
        body.sessionJson.trim().length > 0 &&
        body.sessionJson.length <= 524_288) ||
      (typeof body.sessionJson === "object" &&
        body.sessionJson !== null &&
        !Array.isArray(body.sessionJson));

    if (!validSession) {
      return NextResponse.json(
        { error: "请先粘贴有效的账号充值凭证（内容不能为空且不超过 512KB）" },
        { status: 400 }
      );
    }

    let parsedCredential: string | Record<string, unknown> =
      body.sessionJson as string | Record<string, unknown>;
    let targetEmail: string | undefined = existing.targetEmail;

    if (
      existing.serviceCode === "chatgpt" ||
      existing.serviceCode === "google-one"
    ) {
      if (typeof body.sessionJson === "string") {
        try {
          parsedCredential = JSON.parse(body.sessionJson) as Record<
            string,
            unknown
          >;
        } catch {
          return NextResponse.json(
            { error: "凭证不是完整的 JSON 格式（须以 { 开头、以 } 结尾），请全选复制重试" },
            { status: 400 }
          );
        }
      }
      if (typeof parsedCredential === "object" && parsedCredential !== null) {
        const userObj = parsedCredential.user as
          | Record<string, unknown>
          | undefined;
        if (typeof userObj?.email === "string") {
          targetEmail = userObj.email;
        } else if (typeof parsedCredential.email === "string") {
          targetEmail = parsedCredential.email;
        }
        if (
          existing.serviceCode === "chatgpt" &&
          JSON.stringify(parsedCredential).length > 60_000
        ) {
          const slimUser = userObj
            ? {
                id: userObj.id,
                name: userObj.name,
                email: userObj.email,
                idp: userObj.idp,
                iat: userObj.iat,
                mfa: userObj.mfa,
              }
            : undefined;
          parsedCredential = {
            ...(slimUser ? { user: slimUser } : {}),
            ...(parsedCredential.expires ? { expires: parsedCredential.expires } : {}),
            ...(parsedCredential.accessToken
              ? { accessToken: parsedCredential.accessToken }
              : {}),
            ...(parsedCredential.authProvider
              ? { authProvider: parsedCredential.authProvider }
              : {}),
            ...(parsedCredential.account ? { account: parsedCredential.account } : {}),
          };
        }
      }
    }

    setOrderCredential(orderNo, parsedCredential);
    const retrySuffix = isFailedRetry
      ? `_rt${crypto.randomBytes(2).toString("hex")}`
      : "";
    updateStoredOrder(orderNo, {
      status: "awaiting_credential",
      targetEmail,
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
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to activate paid order" },
      { status: 500 }
    );
  }
}
