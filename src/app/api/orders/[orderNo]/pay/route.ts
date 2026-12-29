import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import { isOrbitcardConfigured } from "@/lib/orbitcard";
import { getStoredOrder, toPublicOrder, updateStoredOrder } from "@/lib/order-store";
import { isMockPaymentAllowed } from "@/lib/payment-hook";

import { notifyPaymentReceived } from "@/lib/pushplus";

// 【功能】确认支付（仅限未接入真实上游的本地演示环境）并触发演示流程
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const { orderNo } = await context.params;
  const allowMock = isMockPaymentAllowed();

  let action: string | undefined;
  try {
    const body = (await request.json()) as { action?: string };
    action = body.action;
  } catch {
    // Empty body is valid for pay confirmation
  }

  // Handle demo-mode captcha completion when API key is not configured
  if (action === "complete_demo_captcha" && !isOrbitcardConfigured()) {
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    const submitted = updateStoredOrder(orderNo, {
      status: "captcha_submitted",
      captcha: existing.captcha
        ? { ...existing.captcha, status: "submitted" }
        : undefined,
    })!;

    setTimeout(() => {
      updateStoredOrder(orderNo, {
        status: "succeeded",
        subscriptionSucceeded: true,
        subscriptionCancelled: true,
        captcha: undefined,
      });
    }, 1500);

    return NextResponse.json({ order: toPublicOrder(submitted), mode: "demo" });
  }

  if (!allowMock) {
    return NextResponse.json(
      { error: "Direct mock payment is disabled; wait for payment webhook" },
      { status: 403 }
    );
  }

  try {
    const result = await fulfillPaidOrder(orderNo);
    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    recordAnalyticsEvent({
      visitorId,
      eventType: "order_paid",
      serviceCode: result.order.serviceCode,
      planType: result.order.planType,
      planName: result.order.planName,
      paymentRegion: result.order.paymentRegion,
      amountCny: result.order.amountCny,
      paymentMethod: result.order.paymentMethod,
      path: "/api/orders/pay",
    });
    notifyPaymentReceived({
      orderNo: result.order.orderNo,
      planName: result.order.planName,
      paymentRegion: result.order.paymentRegion,
      amountCny: result.order.amountCny,
      paymentMethod: result.order.paymentMethod,
      redeemCode: result.order.redeemCode,
      targetEmail: result.order.targetEmail,
    });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Payment fulfillment failed",
      },
      { status: 400 }
    );
  }
}
