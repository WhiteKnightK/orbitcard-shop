import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  getStoredOrder,
  setOrderCredential,
  updateStoredOrder,
} from "@/lib/order-store";

// 【功能】已支付订单提交账号凭证并立即触发自动开通（先付后激活）
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  try {
    const { orderNo } = await context.params;
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const isFailedRetry =
      existing.status === "failed" &&
      existing.paymentMethod === "direct" &&
      existing.subscriptionSucceeded !== true;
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

    const body = (await request.json()) as {
      sessionJson?: string | Record<string, unknown>;
    };

    if (
      body.sessionJson === undefined ||
      body.sessionJson === null ||
      (typeof body.sessionJson === "string" && !body.sessionJson.trim())
    ) {
      return NextResponse.json(
        { error: "Account credential is required" },
        { status: 400 }
      );
    }

    let parsedCredential: string | Record<string, unknown> = body.sessionJson;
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
            { error: "Invalid JSON credential format" },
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
            rechargeIdempotencyKey: `rcg_${orderNo}${retrySuffix}`,
            subscriptionIdempotencyKey: `sub_${orderNo}${retrySuffix}`,
          }
        : {}),
    });

    const result = await fulfillPaidOrder(orderNo);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to activate paid order",
      },
      { status: 500 }
    );
  }
}
