import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import {
  CryptoCheckoutSession,
  confirmCryptoOrderSettlement,
  createOrFetchCryptoCheckout,
  isCryptoPaymentReady,
  submitCryptoOrderTransaction,
} from "@/lib/crypto-pay";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  getStoredOrder,
  toPublicOrder,
  updateStoredOrder,
} from "@/lib/order-store";
import { notifyPaymentReceived } from "@/lib/pushplus";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// 【功能】在加密网关订单达到已支付状态时持久化实收/多付金额并原子推进商店订单与微信推送
async function finalizeCryptoPaidOrderIfNeeded(
  orderNo: string,
  session: CryptoCheckoutSession,
  visitorSource: string
): Promise<void> {
  if (session.status !== "paid") {
    return;
  }
  const existing = getStoredOrder(orderNo);
  if (!existing) {
    return;
  }
  const paidUsd = session.paidAmountUsd || session.confirmedTotalUsd || undefined;
  const overpaidUsd = session.overpaidUsd || "0.00";
  if (
    paidUsd &&
    (existing.cryptoPaidUsd !== paidUsd ||
      existing.cryptoOverpaidUsd !== overpaidUsd)
  ) {
    updateStoredOrder(orderNo, {
      cryptoPaidUsd: paidUsd,
      cryptoOverpaidUsd: overpaidUsd,
    });
  }

  if (existing.status !== "pending_payment") {
    return;
  }

  const claimed = claimOrderPaymentTransition(orderNo);
  const fulfilled = await fulfillPaidOrder(orderNo);
  if (claimed) {
    recordAnalyticsEvent({
      visitorId: visitorSource,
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
      cryptoPaidUsd: latest.cryptoPaidUsd || paidUsd,
      cryptoOverpaidUsd: latest.cryptoOverpaidUsd || overpaidUsd,
    });
  }
}

// 【功能】创建加密会话、接收钱包连接器 txHash 或执行点击「确认结算」时的多链归集充足性校验
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit("crypto_session_action", ip, 40, 5 * 60_000);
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
      action?: string;
      chainId?: number;
      txHash?: string;
    };

    if (body.action === "confirm") {
      const confirmedSession = await confirmCryptoOrderSettlement(orderNo);
      await finalizeCryptoPaidOrderIfNeeded(
        orderNo,
        confirmedSession,
        "crypto_confirm_settle"
      );
      const latestOrder = getStoredOrder(orderNo) ?? existing;
      return NextResponse.json(
        { ...confirmedSession, order: toPublicOrder(latestOrder) },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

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
      await finalizeCryptoPaidOrderIfNeeded(
        orderNo,
        verifiedSession,
        "crypto_wallet_tx"
      );
      const latestOrder = getStoredOrder(orderNo) ?? existing;
      return NextResponse.json(
        { ...verifiedSession, order: toPublicOrder(latestOrder) },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (existing.status !== "pending_payment") {
      const snap = await createOrFetchCryptoCheckout(
        toPublicOrder(existing),
        "GET",
        "none"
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
      "POST",
      "none"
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

// 【功能】实时轮询单笔订单的多链余额探测结果与区块确认进度（支持 ?scan=1 与 ?scan=force）
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const rl = checkRateLimit(
    "crypto_session_poll",
    getClientIp(request),
    45,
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

    const rawScan = (request.nextUrl.searchParams.get("scan") || "")
      .trim()
      .toLowerCase();
    const scanMode: "none" | "auto" | "force" =
      rawScan === "force"
        ? "force"
        : rawScan === "1" || rawScan === "auto"
        ? "auto"
        : "none";

    const session = await createOrFetchCryptoCheckout(
      toPublicOrder(existing),
      "GET",
      scanMode
    );
    await finalizeCryptoPaidOrderIfNeeded(
      orderNo,
      session,
      "crypto_wallet_poll"
    );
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
