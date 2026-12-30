import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  getEffectiveCatalogPlans,
  getEffectiveFxRate,
} from "@/lib/pricing-store";
import {
  appendOrderClaimCookieValue,
  createStoredOrder,
  ORDER_CLAIM_COOKIE,
  signOrderClaimToken,
} from "@/lib/order-store";
import { notifyPaymentReceived } from "@/lib/pushplus";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import {
  claimRedeemCode,
  getRedeemCode,
  normalizeRedeemCode,
  releaseRedeemCodeForOrder,
} from "@/lib/redeem-store";

// 【功能】凭卡密原子核销并直接触发 Orbitcard 自动订阅履约（含防爆破限流）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(
    "redeem_submit",
    getClientIp(request),
    6,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `卡密核销尝试过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const rawBody = await parseJsonObject(request);
    if (!rawBody) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }
    const body = rawBody as {
      code?: unknown;
      sessionJson?: unknown;
      paymentRegion?: unknown;
      authorized?: unknown;
    };

    if (!body.authorized) {
      return NextResponse.json(
        { error: "Authorization confirmation is required" },
        { status: 400 }
      );
    }

    const codeStr = typeof body.code === "string" ? body.code : "";
    const normalizedCode = normalizeRedeemCode(codeStr);
    if (!normalizedCode) {
      return NextResponse.json(
        { error: "请输入有效的兑换卡密" },
        { status: 400 }
      );
    }

    const validSession =
      (typeof body.sessionJson === "string" &&
        body.sessionJson.trim().length > 0 &&
        body.sessionJson.length <= 524_288) ||
      (typeof body.sessionJson === "object" &&
        body.sessionJson !== null &&
        !Array.isArray(body.sessionJson));
    if (!validSession) {
      return NextResponse.json(
        { error: "请先粘贴有效的目标账号凭证" },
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

    let parsedCredential: string | Record<string, unknown> =
      body.sessionJson as string | Record<string, unknown>;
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
        ? (typeof body.paymentRegion === "string" && body.paymentRegion.trim()
            ? body.paymentRegion
            : "US"
          )
            .trim()
            .toUpperCase()
        : record.paymentRegion.toUpperCase();

    const localPlan = getEffectiveCatalogPlans().find(
      (p) => p.type === record.planType
    );
    const localRegion = localPlan?.regions.find(
      (r) => r.code.toUpperCase() === resolvedRegion
    );

    const seats = record.seatQuantity;
    const fxRate = getEffectiveFxRate();
    const unitUsd =
      localRegion?.refUsd ?? Number((record.priceCny / fxRate).toFixed(2));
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
      const claimToken = signOrderClaimToken(order.orderNo);
      const res = NextResponse.json(
        { ...result, claimToken },
        {
          status: 201,
          headers: { "Cache-Control": "no-store" },
        }
      );
      res.cookies.set(
        ORDER_CLAIM_COOKIE,
        appendOrderClaimCookieValue(
          request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
          order.orderNo,
          claimToken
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
      releaseRedeemCodeForOrder(record.code, order.orderNo);
      return NextResponse.json(
        { error: "Redeem fulfillment failed" },
        { status: 500 }
      );
    }
  } catch {
    return NextResponse.json({ error: "Redeem failed" }, { status: 500 });
  }
}
