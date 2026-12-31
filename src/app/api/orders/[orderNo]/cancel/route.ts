import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { peekCryptoOrderDepositState } from "@/lib/crypto-pay";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  consumeOrderCredential,
  extractOrderClaimFromCookie,
  getInFlightOrdersSet,
  getStoredOrder,
  ORDER_CLAIM_COOKIE,
  toPublicOrder,
  updateStoredOrder,
  verifyOrderClaimToken,
} from "@/lib/order-store";
import { queryEpayOrderPaid } from "@/lib/payment-hook";
import { notifyPaymentReceived } from "@/lib/pushplus";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
  releaseRateLimitSlot,
} from "@/lib/rate-limit";
import {
  cancelPendingResellerTopupOrder,
  RESELLER_TOPUP_PLAN_TYPE,
} from "@/lib/reseller-store";

const globalQrCache = globalThis as unknown as {
  __orbitEpayQrCache?: Map<string, unknown>;
};

// 【功能】清理已取消订单在内存中的易支付二维码缓存
function purgeOrderEpayQrCache(orderNo: string): void {
  const cache = globalQrCache.__orbitEpayQrCache;
  if (!cache) return;
  cache.delete(`${orderNo}:alipay`);
  cache.delete(`${orderNo}:wxpay`);
}

// 【功能】买家主动取消未支付历史订单（先实时核验法币与链上是否已到账，确认零入账后安全取消并释放限流额度）
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit("cancel_order", ip, 25, 5 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const { orderNo } = await context.params;
    if (!/^OP-[A-Z0-9-]{6,40}$/i.test(orderNo)) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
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

    const rawBody = (await parseJsonObject(request)) ?? {};
    const bodyClaim =
      typeof rawBody.claimToken === "string" ? rawBody.claimToken.trim() : "";
    const cookieClaim = extractOrderClaimFromCookie(
      request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
      orderNo
    );
    const isLegacyPreClaimOrder = /^OP-\d{6}-[0-9A-F]{8}$/i.test(orderNo);
    const claimAuthorized =
      isLegacyPreClaimOrder ||
      verifyOrderClaimToken(orderNo, bodyClaim) ||
      verifyOrderClaimToken(orderNo, cookieClaim);

    if (!claimAuthorized) {
      return NextResponse.json(
        {
          error:
            "无法校验订单归属，请在原下单浏览器中取消，或直接点击首页「去支付」重新创建新订单",
        },
        { status: 403 }
      );
    }

    if (existing.status === "cancelled") {
      return NextResponse.json({
        ok: true,
        order: toPublicOrder(existing),
      });
    }

    if (existing.status !== "pending_payment") {
      return NextResponse.json(
        {
          error: "该订单已完成支付或正在处理中，无法取消",
          order: toPublicOrder(existing),
        },
        { status: 409 }
      );
    }

    const [epayState, cryptoState] = await Promise.all([
      queryEpayOrderPaid(orderNo),
      peekCryptoOrderDepositState(orderNo),
    ]);

    const epayPaidValid =
      epayState.paid &&
      typeof epayState.money === "number" &&
      epayState.money + 0.001 >= existing.amountCny;
    const cryptoPaidValid =
      cryptoState.paid &&
      typeof cryptoState.baseUsd === "number" &&
      typeof cryptoState.paidUsd === "number" &&
      cryptoState.baseUsd > 0 &&
      cryptoState.paidUsd + 0.01 >= cryptoState.baseUsd;

    if (epayPaidValid || cryptoPaidValid) {
      if (cryptoPaidValid && cryptoState.paidUsdText) {
        updateStoredOrder(orderNo, {
          cryptoPaidUsd: cryptoState.paidUsdText,
          cryptoOverpaidUsd: cryptoState.overpaidUsdText || "0.00",
        });
      }
      const claimed = claimOrderPaymentTransition(orderNo);
      const fulfilled = await fulfillPaidOrder(orderNo);
      if (claimed) {
        recordAnalyticsEvent({
          visitorId: cryptoPaidValid ? "crypto_cancel_guard" : "epay_cancel_guard",
          eventType: "order_paid",
          serviceCode: fulfilled.order.serviceCode,
          planType: fulfilled.order.planType,
          planName: fulfilled.order.planName,
          paymentRegion: fulfilled.order.paymentRegion,
          amountCny: fulfilled.order.amountCny,
          paymentMethod: fulfilled.order.paymentMethod,
          path: "/api/orders/cancel",
        });
        const latest = getStoredOrder(orderNo) ?? existing;
        notifyPaymentReceived({
          orderNo: latest.orderNo,
          planName: latest.planName,
          paymentRegion: latest.paymentRegion,
          amountCny: latest.amountCny,
          paymentMethod: latest.paymentMethod,
          redeemCode: latest.redeemCode,
          targetEmail: latest.targetEmail,
          cryptoPaidUsd: latest.cryptoPaidUsd,
          cryptoOverpaidUsd: latest.cryptoOverpaidUsd,
        });
      }
      return NextResponse.json(
        {
          error: "检测到该订单已支付到账，系统已自动为您进入下一步激活流程",
          alreadyPaid: true,
          order: fulfilled.order,
        },
        { status: 409 }
      );
    }

    if (cryptoState.hasDeposits) {
      return NextResponse.json(
        {
          error:
            "检测到该订单专属地址已有链上转账记录，为保障资金安全暂不支持取消，请等待确认或补齐差额完成结算",
          order: toPublicOrder(existing),
        },
        { status: 409 }
      );
    }

    consumeOrderCredential(orderNo);
    purgeOrderEpayQrCache(orderNo);

    const cancelled = updateStoredOrder(orderNo, {
      status: "cancelled",
      failureMessage: undefined,
    });
    if (!cancelled) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (cancelled.planType === RESELLER_TOPUP_PLAN_TYPE) {
      cancelPendingResellerTopupOrder(orderNo);
    }

    releaseRateLimitSlot("create_order", ip);
    releaseRateLimitSlot("epay_qr", ip);

    return NextResponse.json({
      ok: true,
      order: toPublicOrder(cancelled),
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to cancel order, please try again" },
      { status: 500 }
    );
  }
}
