import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getVerifiedClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import {
  lookupPublicRedeemCode,
  pollResellerRedeemOrder,
  submitRedeemCodeAndFulfill,
} from "@/lib/redeem-service";
import {
  getResellerOrderByNo,
  getWholesaleCatalogForReseller,
  inspectResellerCardsStatus,
  purchaseWholesaleCards,
  verifySimpleResellerHeaders,
} from "@/lib/reseller-store";

// 【功能】提供给独角数卡、自研网站或脚本对接的统一 JSON 供货与自有域名直传核销接口
export async function POST(request: NextRequest) {
  const auth = verifySimpleResellerHeaders(
    request.headers,
    getVerifiedClientIp(request),
    getClientIp(request)
  );
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  const rlConfig =
    action === "redeem_lookup"
      ? { bucket: "reseller_redeem_lookup", max: 120 }
      : action === "redeem_submit"
      ? { bucket: "reseller_redeem_submit", max: 60 }
      : action === "redeem_poll"
      ? { bucket: "reseller_redeem_poll", max: 240 }
      : { bucket: "reseller_simple_open", max: 120 };

  const rl = checkRateLimit(rlConfig.bucket, auth.reseller.apiKey, rlConfig.max, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limited, retry in ${rl.retryAfterSec}s` },
      { status: 429 }
    );
  }

  if (action === "balance") {
    return NextResponse.json({
      ok: true,
      username: auth.reseller.username,
      balance: auth.reseller.balanceCny,
      currency: "CNY",
      discount_percent: auth.reseller.discountPercent,
    });
  }

  if (action === "products") {
    const catalog = getWholesaleCatalogForReseller(auth.reseller.discountPercent);
    return NextResponse.json({
      ok: true,
      currency: "CNY",
      skus: catalog.skus,
    });
  }

  if (action === "purchase") {
    const deliveryMode: "code_only" | "whitelabel_link" =
      body.delivery_mode === "code_only" ? "code_only" : "whitelabel_link";

    const res = await purchaseWholesaleCards({
      resellerId: auth.reseller.id,
      skuId: Number(body.sku_id),
      quantity: Number(body.quantity ?? 1),
      downstreamOrderNo:
        typeof body.out_trade_no === "string"
          ? body.out_trade_no
          : typeof body.downstream_order_no === "string"
          ? body.downstream_order_no
          : undefined,
      originHint: request.nextUrl.origin,
      deliveryMode,
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error_code: res.errorCode, error: res.errorMessage },
        { status: res.httpStatus }
      );
    }

    return NextResponse.json({
      ok: true,
      order_id: res.order.id,
      order_no: res.order.orderNo,
      downstream_order_no: res.order.downstreamOrderNo,
      amount: res.order.totalPriceCny,
      currency: "CNY",
      cards: res.order.cards,
      payload: res.order.payloadText,
      delivered_at: res.order.deliveredAt,
    });
  }

  if (action === "order") {
    const ref =
      typeof body.order_no === "string"
        ? body.order_no
        : typeof body.out_trade_no === "string"
        ? body.out_trade_no
        : "";
    const ord = getResellerOrderByNo(auth.reseller.id, ref);
    if (!ord) {
      return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      order_id: ord.id,
      order_no: ord.orderNo,
      downstream_order_no: ord.downstreamOrderNo,
      status: ord.status,
      amount: ord.totalPriceCny,
      cards: ord.cards,
      payload: ord.payloadText,
      delivered_at: ord.deliveredAt,
    });
  }

  if (action === "card_status") {
    const rawCodes =
      typeof body.codes === "string"
        ? body.codes.slice(0, 16_000)
        : Array.isArray(body.codes)
        ? body.codes
            .filter((x): x is string => typeof x === "string")
            .slice(0, 50)
        : typeof body.code === "string"
        ? body.code.slice(0, 128)
        : "";
    const items = inspectResellerCardsStatus(auth.reseller.id, rawCodes);
    return NextResponse.json({
      ok: true,
      items,
    });
  }

  if (action === "redeem_lookup") {
    const rawCode =
      typeof body.code === "string" ? body.code.trim().slice(0, 64) : "";
    const res = lookupPublicRedeemCode({
      rawCode,
      resellerId: auth.reseller.id,
      visitorId: `reseller:${auth.reseller.id}`,
      analyticsPath: "/api/reseller/open",
    });
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: res.error,
          ...(res.status ? { codeInfo: { status: res.status } } : {}),
        },
        { status: res.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        codeInfo: res.codeInfo,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (action === "redeem_submit") {
    const rawCode =
      typeof body.code === "string" ? body.code.trim().slice(0, 64) : "";
    const sessionJson =
      body.session_json !== undefined ? body.session_json : body.sessionJson;
    const paymentRegion =
      typeof body.payment_region === "string"
        ? body.payment_region
        : typeof body.paymentRegion === "string"
        ? body.paymentRegion
        : undefined;

    const outcome = await submitRedeemCodeAndFulfill({
      rawCode,
      rawSessionJson: sessionJson,
      paymentRegion,
      resellerId: auth.reseller.id,
      visitorId: `reseller:${auth.reseller.id}`,
      analyticsPath: "/api/reseller/open",
    });
    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, error: outcome.error },
        { status: outcome.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        order: outcome.whiteLabelOrder,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (action === "redeem_poll") {
    const orderNo =
      typeof body.order_no === "string"
        ? body.order_no
        : typeof body.orderNo === "string"
        ? body.orderNo
        : undefined;
    const code = typeof body.code === "string" ? body.code : undefined;
    const force = Boolean(body.force);

    const polled = await pollResellerRedeemOrder(auth.reseller.id, {
      orderNo,
      code,
      force,
    });
    if (!polled.ok) {
      return NextResponse.json(
        { ok: false, error: polled.error },
        { status: polled.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        order: polled.order,
        cardStage: polled.cardStage,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      error:
        "Unsupported action (use balance | products | purchase | order | card_status | redeem_lookup | redeem_submit | redeem_poll)",
    },
    { status: 400 }
  );
}
