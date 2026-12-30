import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import {
  createOrFetchCryptoCheckout,
  isCryptoPaymentReady,
  submitCryptoOrderTransaction,
} from "@/lib/crypto-pay";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  getStoredOrder,
  toPublicOrder,
} from "@/lib/order-store";
import { notifyPaymentReceived } from "@/lib/pushplus";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// 【功能】创建加密支付会话，或接收前端钱包广播的 txHash 立即触发链上回执核验与订单放行
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit("crypto_session_action", ip, 25, 5 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    if (!(await isCryptoPaymentReady())) {
      return NextResponse.json(
        { error: "加密货币收款通道暂未启用" },
        { status: 503 }
      );
    }

    const { orderNo } = await context.params;
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      chainId?: number;
      txHash?: string;
    };

    if (
      typeof body.chainId === "number" &&
      body.chainId > 0 &&
      typeof body.txHash === "string" &&
      /^0x[0-9a-fA-F]{64}$/.test(body.txHash.trim())
    ) {
      const verifiedSession = await submitCryptoOrderTransaction(
        orderNo,
        body.chainId,
        body.txHash.trim()
      );
      if (verifiedSession.status === "paid" && existing.status === "pending_payment") {
        const claimed = claimOrderPaymentTransition(orderNo);
        const fulfilled = await fulfillPaidOrder(orderNo);
        if (claimed) {
          recordAnalyticsEvent({
            visitorId: "crypto_wallet_tx",
            eventType: "order_paid",
            serviceCode: fulfilled.order.serviceCode,
            planType: fulfilled.order.planType,
            planName: fulfilled.order.planName,
            paymentRegion: fulfilled.order.paymentRegion,
            amountCny: fulfilled.order.amountCny,
            paymentMethod: fulfilled.order.paymentMethod,
            path: "/pay/crypto",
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
          });
        }
      }
      const latestOrder = getStoredOrder(orderNo) ?? existing;
      return NextResponse.json(
        { ...verifiedSession, order: toPublicOrder(latestOrder) },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (existing.status !== "pending_payment") {
      const snap = await createOrFetchCryptoCheckout(
        toPublicOrder(existing),
        "GET"
      ).catch(() => null);
      return NextResponse.json(
        {
          ...(snap ?? {}),
          order: toPublicOrder(existing),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const session = await createOrFetchCryptoCheckout(
      toPublicOrder(existing),
      "POST"
    );
    return NextResponse.json(
      { ...session, order: toPublicOrder(existing) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "初始化加密货币支付会话失败，请稍后重试",
      },
      { status: 502 }
    );
  }
}

// 【功能】实时轮询单笔订单的链上区块确认进度与订单状态
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const rl = checkRateLimit(
    "crypto_session_poll",
    getClientIp(request),
    40,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Polling too fast, please wait" },
      { status: 429 }
    );
  }

  try {
    const { orderNo } = await context.params;
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const session = await createOrFetchCryptoCheckout(
      toPublicOrder(existing),
      "GET"
    );
    if (session.status === "paid" && existing.status === "pending_payment") {
      const claimed = claimOrderPaymentTransition(orderNo);
      const fulfilled = await fulfillPaidOrder(orderNo);
      if (claimed) {
        recordAnalyticsEvent({
          visitorId: "crypto_wallet_poll",
          eventType: "order_paid",
          serviceCode: fulfilled.order.serviceCode,
          planType: fulfilled.order.planType,
          planName: fulfilled.order.planName,
          paymentRegion: fulfilled.order.paymentRegion,
          amountCny: fulfilled.order.amountCny,
          paymentMethod: fulfilled.order.paymentMethod,
          path: "/pay/crypto",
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
        });
      }
    }
    const latestOrder = getStoredOrder(orderNo) ?? existing;
    return NextResponse.json(
      { ...session, order: toPublicOrder(latestOrder) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to query crypto order",
      },
      { status: 502 }
    );
  }
}
