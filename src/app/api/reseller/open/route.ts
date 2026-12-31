import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  getVerifiedClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import {
  getResellerOrderByNo,
  getWholesaleCatalogForReseller,
  inspectResellerCardsStatus,
  purchaseWholesaleCards,
  verifySimpleResellerHeaders,
} from "@/lib/reseller-store";

// 【功能】提供给经典版独角数卡（PHP 二开）或脚本对接的极简 JSON 供货接口（支持查余额、查商品、幂等提卡与查单）
export async function POST(request: NextRequest) {
  const auth = verifySimpleResellerHeaders(
    request.headers,
    getVerifiedClientIp(request),
    getClientIp(request)
  );
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const rl = checkRateLimit("reseller_simple_open", auth.reseller.apiKey, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Rate limited, retry in ${rl.retryAfterSec}s` },
      { status: 429 }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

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

  return NextResponse.json(
    {
      ok: false,
      error:
        "Unsupported action (use balance | products | purchase | order | card_status)",
    },
    { status: 400 }
  );
}
