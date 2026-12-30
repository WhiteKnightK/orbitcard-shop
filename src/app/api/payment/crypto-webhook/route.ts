import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { verifyCryptoWebhookSignature } from "@/lib/crypto-pay";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  getStoredOrder,
  updateStoredOrder,
} from "@/lib/order-store";
import {
  notifyHotWalletLowGas,
  notifyPaymentReceived,
} from "@/lib/pushplus";

// 【功能】接收 evm-crypto-hook 链上确认到账 HMAC-SHA256 签名回调并原子触发订单履约
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    if (!rawBody || rawBody.length > 65_536) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const verified = verifyCryptoWebhookSignature(
      rawBody,
      request.headers.get("x-crypto-timestamp"),
      request.headers.get("x-crypto-signature")
    );
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error || "Invalid signature" },
        { status: 401 }
      );
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
    }

    if (payload.event === "hot_gas.low") {
      notifyHotWalletLowGas({
        hotWalletAddress: String(payload.hot_wallet_address || ""),
        targetNetwork: String(payload.target_network || ""),
        tokenSymbol: String(payload.token_symbol || "USDC"),
        amountUsd: String(payload.amount_usd || "0.00"),
        orderNo:
          typeof payload.merchant_order_no === "string"
            ? payload.merchant_order_no
            : undefined,
        hasBaseEth:
          typeof payload.has_base_eth === "string"
            ? payload.has_base_eth
            : undefined,
        neededBaseEth:
          typeof payload.needed_base_eth === "string"
            ? payload.needed_base_eth
            : undefined,
      });
      return NextResponse.json({ ok: true, alerted: true });
    }

    if (payload.event !== "order.paid" || payload.status !== "paid") {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const orderNo =
      typeof payload.merchant_order_no === "string"
        ? payload.merchant_order_no.trim()
        : "";
    if (!orderNo) {
      return NextResponse.json(
        { error: "Missing merchant_order_no" },
        { status: 400 }
      );
    }

    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const baseUsd = Number(payload.base_amount_usd ?? "0");
    const paidUsd = Number(payload.paid_amount_usd ?? "0");
    if (
      !Number.isFinite(baseUsd) ||
      !Number.isFinite(paidUsd) ||
      baseUsd <= 0 ||
      paidUsd + 0.01 < baseUsd
    ) {
      return NextResponse.json(
        { error: "Paid USD amount below order requirement" },
        { status: 400 }
      );
    }

    const paidUsdText =
      typeof payload.paid_amount_usd === "string"
        ? payload.paid_amount_usd.trim()
        : paidUsd.toFixed(2);
    const overpaidUsdText =
      typeof payload.overpaid_usd === "string"
        ? payload.overpaid_usd.trim()
        : Math.max(0, paidUsd - baseUsd).toFixed(2);

    updateStoredOrder(orderNo, {
      cryptoPaidUsd: paidUsdText,
      cryptoOverpaidUsd: overpaidUsdText,
    });

    const claimedFirstPay = claimOrderPaymentTransition(orderNo);
    const result = await fulfillPaidOrder(orderNo);

    if (claimedFirstPay) {
      recordAnalyticsEvent({
        visitorId: "crypto_webhook",
        eventType: "order_paid",
        serviceCode: result.order.serviceCode,
        planType: result.order.planType,
        planName: result.order.planName,
        paymentRegion: result.order.paymentRegion,
        amountCny: result.order.amountCny,
        paymentMethod: result.order.paymentMethod,
        path: "/api/payment/crypto-webhook",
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
        cryptoPaidUsd: latest.cryptoPaidUsd || paidUsdText,
        cryptoOverpaidUsd: latest.cryptoOverpaidUsd || overpaidUsdText,
      });
    }

    return NextResponse.json({ ok: true, order: result.order });
  } catch {
    return NextResponse.json(
      { error: "Crypto webhook processing failed" },
      { status: 500 }
    );
  }
}
