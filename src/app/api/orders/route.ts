import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import {
  appendOrderClaimCookieValue,
  createStoredOrder,
  listStoredOrders,
  ORDER_CLAIM_COOKIE,
  signOrderClaimToken,
  toPublicOrder,
} from "@/lib/order-store";
import { createDirectPaymentSession } from "@/lib/payment-hook";
import {
  getEffectiveCatalogPlans,
  verifyPriceCoversUpstreamCost,
} from "@/lib/pricing-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { ServiceCode } from "@/types/subscription";

// 【功能】查询订单列表（仅允许精确订单号查询，带频率限制，禁止全量枚举泄露他人订单）
export async function GET(request: NextRequest) {
  const rl = checkRateLimit(
    "orders_batch_query",
    getClientIp(request),
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many queries, please try again shortly" },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") ?? "").trim();
  const idsRaw = searchParams.get("orderNos") ?? "";
  const exactNos = idsRaw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^OP-[A-Z0-9-]{6,40}$/i.test(s))
    .slice(0, 20);

  if (rawQuery) {
    if (/^OP-[A-Z0-9-]{6,40}$/i.test(rawQuery)) {
      exactNos.push(rawQuery);
    } else {
      return NextResponse.json({ orders: [] });
    }
  }

  if (exactNos.length === 0) {
    return NextResponse.json({ orders: [] });
  }

  const list = listStoredOrders({
    orderNos: Array.from(new Set(exactNos)),
  }).map((o) => toPublicOrder(o));

  return NextResponse.json({ orders: list });
}

// 【功能】创建平台直付待支付订单（校验参数、服务端核价、单 IP 与全局建单防洪限流）
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit("create_order", ip, 15, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试，或在「订单查询」中取消不需要的待支付订单` },
      { status: 429 }
    );
  }
  const rlGlobal = checkRateLimit("create_order_global", "all", 60, 60_000);
  if (!rlGlobal.allowed) {
    return NextResponse.json(
      { error: "当前下单人数较多，请稍后几秒重试" },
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
      serviceCode?: ServiceCode;
      planType?: unknown;
      planName?: unknown;
      paymentRegion?: unknown;
      seatQuantity?: unknown;
      seatConfiguration?: unknown;
      sessionJson?: unknown;
      authorized?: unknown;
    };

    const rawService =
      typeof body.serviceCode === "string" ? body.serviceCode : "chatgpt";
    const serviceCode: ServiceCode =
      rawService === "grok" || rawService === "google-one"
        ? rawService
        : "chatgpt";
    const planType =
      typeof body.planType === "string" ? body.planType.trim() : "";
    const paymentRegion =
      typeof body.paymentRegion === "string" && body.paymentRegion.trim()
        ? body.paymentRegion.trim().toUpperCase()
        : "US";

    if (!planType) {
      return NextResponse.json(
        { error: "planType is required" },
        { status: 400 }
      );
    }

    let parsedCredential: string | Record<string, unknown> | undefined;
    let targetEmail: string | undefined;

    const hasCredential =
      body.sessionJson !== undefined &&
      body.sessionJson !== null &&
      ((typeof body.sessionJson === "string" &&
        body.sessionJson.trim() !== "") ||
        (typeof body.sessionJson === "object" &&
          !Array.isArray(body.sessionJson)));

    if (hasCredential) {
      if (
        typeof body.sessionJson === "string" &&
        body.sessionJson.length > 524_288
      ) {
        return NextResponse.json(
          { error: "Credential payload too large" },
          { status: 400 }
        );
      }
      parsedCredential = body.sessionJson as
        | string
        | Record<string, unknown>;
      if (serviceCode === "chatgpt" || serviceCode === "google-one") {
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
    }

    const localPlan = getEffectiveCatalogPlans().find((p) => p.type === planType);
    if (!localPlan) {
      return NextResponse.json(
        { error: "Unknown or disabled planType" },
        { status: 400 }
      );
    }

    const localRegion = localPlan.regions.find(
      (r) => r.code.toUpperCase() === paymentRegion
    );
    if (!localRegion) {
      return NextResponse.json(
        { error: "Unsupported paymentRegion for this plan" },
        { status: 400 }
      );
    }

    const rawSeatNum =
      typeof body.seatQuantity === "number"
        ? body.seatQuantity
        : Number(body.seatQuantity);
    const seats =
      localPlan.requiresSeatQuantity && Number.isFinite(rawSeatNum) && rawSeatNum > 0
        ? Math.max(1, Math.min(20, Math.floor(rawSeatNum)))
        : localPlan.requiresSeatQuantity
        ? 2
        : undefined;

    const unitPriceCny = localRegion.priceCny;
    if (!Number.isFinite(unitPriceCny) || unitPriceCny <= 0) {
      return NextResponse.json(
        { error: "Invalid plan price configuration" },
        { status: 400 }
      );
    }

    const costCheck = await verifyPriceCoversUpstreamCost({
      serviceCode,
      planType,
      paymentRegion,
      unitPriceCny,
      fallbackRefUsd: localRegion.refUsd,
    });
    if (!costCheck.ok) {
      return NextResponse.json(
        { error: costCheck.reason || "Plan price below upstream cost floor" },
        { status: 409 }
      );
    }

    const amountCny = seats
      ? Number((unitPriceCny * seats).toFixed(2))
      : Number(unitPriceCny.toFixed(2));

    const unitUsd =
      costCheck.liveRefUsd > 0
        ? costCheck.liveRefUsd
        : localRegion.refUsd ?? Number((unitPriceCny / 6.63).toFixed(2));
    const estimatedUsd = seats
      ? Number((unitUsd * seats).toFixed(2))
      : Number(unitUsd.toFixed(2));

    const servicePrefix =
      serviceCode === "chatgpt"
        ? "ChatGPT"
        : serviceCode === "grok"
        ? "Grok"
        : "Google One";

    const resolvedPlanName = `${servicePrefix} ${localPlan.name}`;
    const safeSeatConfig =
      seats && typeof body.seatConfiguration === "string"
        ? body.seatConfiguration.trim().slice(0, 64)
        : undefined;

    const order = createStoredOrder(
      {
        serviceCode,
        planType,
        planName: resolvedPlanName,
        paymentRegion,
        seatQuantity: seats,
        seatConfiguration: safeSeatConfig,
        amountCny,
        estimatedUsd,
        paymentMethod: "direct",
        targetEmail,
      },
      parsedCredential
    );

    const publicOrder = toPublicOrder(order);
    const paymentSession = await createDirectPaymentSession(
      publicOrder,
      request.nextUrl.origin
    );

    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    recordAnalyticsEvent({
      visitorId,
      eventType: "create_order",
      serviceCode,
      planType,
      planName: resolvedPlanName,
      paymentRegion,
      amountCny,
      paymentMethod: "direct",
      path: "/",
    });

    const claimToken = signOrderClaimToken(order.orderNo);
    const res = NextResponse.json(
      { order: publicOrder, paymentSession, claimToken },
      { status: 201 }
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
    return NextResponse.json(
      {
        error: "Failed to create order",
      },
      { status: 500 }
    );
  }
}
