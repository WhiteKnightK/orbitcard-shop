import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  getStoredOrder,
} from "@/lib/order-store";
import {
  verifyEpayCallbackParams,
  verifyPaymentWebhookRequest,
} from "@/lib/payment-hook";
import { notifyPaymentReceived } from "@/lib/pushplus";
import { parseJsonObject } from "@/lib/rate-limit";

// 【功能】校验易支付回调金额、幂等触发履约与推送，并返回纯文本 success
async function handleEpayParams(params: Record<string, string>) {
  const verified = verifyEpayCallbackParams(params);
  if (!verified.ok || !verified.orderNo) {
    return new NextResponse(verified.error || "fail", { status: 400 });
  }

  const existing = getStoredOrder(verified.orderNo);
  if (!existing) {
    return new NextResponse("order_not_found", { status: 404 });
  }

  if (
    typeof verified.money !== "number" ||
    !Number.isFinite(verified.money) ||
    verified.money + 0.001 < existing.amountCny
  ) {
    return new NextResponse("amount_mismatch", { status: 400 });
  }

  const claimedFirstPay = claimOrderPaymentTransition(verified.orderNo);
  const result = await fulfillPaidOrder(verified.orderNo);

  if (claimedFirstPay) {
    recordAnalyticsEvent({
      visitorId: "epay_webhook",
      eventType: "order_paid",
      serviceCode: result.order.serviceCode,
      planType: result.order.planType,
      planName: result.order.planName,
      paymentRegion: result.order.paymentRegion,
      amountCny: result.order.amountCny,
      paymentMethod: result.order.paymentMethod,
      path: "/api/payment/webhook",
    });
    const latest = getStoredOrder(verified.orderNo) ?? existing;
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

  return new NextResponse("success", {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// 【功能】接收码支付 / 嘟噜支付 / 彩虹易支付标准 GET 异步回调通知
export async function GET(request: NextRequest) {
  try {
    const params: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      params[key] = value;
    });
    return await handleEpayParams(params);
  } catch {
    return new NextResponse("fail", { status: 500 });
  }
}

// 【功能】接收 POST 表单回调（易支付）或自定义 JSON Webhook 回调
export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const form = await request.formData();
      const params: Record<string, string> = {};
      form.forEach((value, key) => {
        if (typeof value === "string") params[key] = value;
      });
      return await handleEpayParams(params);
    }

    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Invalid JSON webhook payload" },
        { status: 400 }
      );
    }
    if (typeof body.sign === "string" && typeof body.trade_status === "string") {
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(body)) {
        if (v !== undefined && v !== null) params[k] = String(v);
      }
      return await handleEpayParams(params);
    }

    const verified = verifyPaymentWebhookRequest(request.headers, body);
    if (!verified.ok || !verified.orderNo) {
      return NextResponse.json(
        { error: verified.error || "Invalid payment webhook" },
        { status: verified.error === "Invalid webhook signature" ? 401 : 400 }
      );
    }

    const existing = getStoredOrder(verified.orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    const claimedFirstPay = claimOrderPaymentTransition(verified.orderNo);
    const result = await fulfillPaidOrder(verified.orderNo);

    if (claimedFirstPay) {
      recordAnalyticsEvent({
        visitorId: "payment_webhook",
        eventType: "order_paid",
        serviceCode: result.order.serviceCode,
        planType: result.order.planType,
        planName: result.order.planName,
        paymentRegion: result.order.paymentRegion,
        amountCny: result.order.amountCny,
        paymentMethod: result.order.paymentMethod,
        path: "/api/payment/webhook",
      });
      const latest = getStoredOrder(verified.orderNo) ?? existing;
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

    return NextResponse.json({ ok: true, order: result.order });
  } catch {
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
