import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { CATALOG_PLANS } from "@/lib/catalog";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import { createStoredOrder } from "@/lib/order-store";
import { notifyPaymentReceived } from "@/lib/pushplus";
import {
  claimRedeemCode,
  getRedeemCode,
  normalizeRedeemCode,
  releaseRedeemCodeForOrder,
} from "@/lib/redeem-store";

// 【功能】凭卡密原子核销并直接触发 Orbitcard 自动订阅履约
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      code?: string;
      sessionJson?: string | Record<string, unknown>;
      paymentRegion?: string;
      authorized?: boolean;
    };

    if (!body.authorized) {
      return NextResponse.json(
        { error: "Authorization confirmation is required" },
        { status: 400 }
      );
    }

    const normalizedCode = normalizeRedeemCode(body.code || "");
    if (!normalizedCode) {
      return NextResponse.json(
        { error: "请输入有效的兑换卡密" },
        { status: 400 }
      );
    }

    if (!body.sessionJson) {
      return NextResponse.json(
        { error: "请先粘贴目标账号凭证" },
        { status: 400 }
      );
    }

    const record = getRedeemCode(normalizedCode);
    if (!record) {
      return NextResponse.json(
        { error: "卡密不存在，请检查是否输入有误" },
        { status: 404 }
      );
    }
    if (record.status === "used") {
      return NextResponse.json(
        { error: "该卡密已被使用，无法重复兑换" },
        { status: 409 }
      );
    }
    if (record.status === "disabled") {
      return NextResponse.json(
        { error: "该卡密已作废，请联系客服处理" },
        { status: 410 }
      );
    }

    let parsedCredential: string | Record<string, unknown> = body.sessionJson;
    let targetEmail: string | undefined;

    if (
      record.serviceCode === "chatgpt" ||
      record.serviceCode === "google-one"
    ) {
      if (typeof body.sessionJson === "string") {
        try {
          parsedCredential = JSON.parse(body.sessionJson) as Record<
            string,
            unknown
          >;
        } catch {
          return NextResponse.json(
            { error: "账号凭证 JSON 格式不正确，请完整复制后重试" },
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

    const resolvedRegion =
      record.paymentRegion === "ANY"
        ? (body.paymentRegion || "US").trim().toUpperCase()
        : record.paymentRegion.toUpperCase();

    const localPlan = CATALOG_PLANS.find((p) => p.type === record.planType);
    const localRegion = localPlan?.regions.find(
      (r) => r.code.toUpperCase() === resolvedRegion
    );

    const seats = record.seatQuantity;
    const unitUsd =
      localRegion?.refUsd ?? Number((record.priceCny / 7.25).toFixed(2));
    const estimatedUsd = seats
      ? Number((unitUsd * seats).toFixed(2))
      : Number(unitUsd.toFixed(2));

    const order = createStoredOrder(
      {
        serviceCode: record.serviceCode,
        planType: record.planType,
        planName: record.planName,
        paymentRegion: resolvedRegion,
        seatQuantity: seats,
        amountCny: record.priceCny,
        estimatedUsd,
        paymentMethod: "redeem_code",
        redeemCode: record.code,
        targetEmail,
      },
      parsedCredential
    );

    const claimed = claimRedeemCode(record.code, order.orderNo);
    if (!claimed) {
      return NextResponse.json(
        { error: "卡密刚刚已被其他请求核销，请勿重复提交" },
        { status: 409 }
      );
    }

    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    recordAnalyticsEvent({
      visitorId,
      eventType: "order_paid",
      serviceCode: order.serviceCode,
      planType: order.planType,
      planName: order.planName,
      paymentRegion: order.paymentRegion,
      amountCny: order.amountCny,
      paymentMethod: "redeem_code",
      path: "/",
    });
    notifyPaymentReceived({
      orderNo: order.orderNo,
      planName: order.planName,
      paymentRegion: order.paymentRegion,
      amountCny: order.amountCny,
      paymentMethod: "redeem_code",
      redeemCode: order.redeemCode,
      targetEmail: order.targetEmail,
    });

    try {
      const result = await fulfillPaidOrder(order.orderNo);
      return NextResponse.json(result, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (err) {
      releaseRedeemCodeForOrder(record.code, order.orderNo);
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Redeem fulfillment failed",
        },
        { status: 500 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Redeem failed" },
      { status: 500 }
    );
  }
}
