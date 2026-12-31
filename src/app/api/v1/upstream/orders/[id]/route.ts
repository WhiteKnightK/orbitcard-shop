import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getResellerOrderById,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】按 Dujiao-Next 上游协议查询指定采购单状态与已交付卡密内容
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = verifyDujiaoUpstreamHeaders({
    headers: request.headers,
    method: "GET",
    pathname: request.nextUrl.pathname,
    rawBody: "",
    request,
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error_code: auth.code, error_message: auth.message },
      { status: auth.status }
    );
  }

  const rl = checkRateLimit("dujiao_upstream", auth.reseller.apiKey, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error_code: "rate_limited", error_message: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  const orderId = Number(id);
  const ord = Number.isInteger(orderId)
    ? getResellerOrderById(auth.reseller.id, orderId)
    : null;

  if (!ord) {
    return NextResponse.json(
      { ok: false, error_code: "order_not_found", error_message: "Order not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    order_id: ord.id,
    order_no: ord.orderNo,
    status: "completed",
    amount: ord.totalPriceCny,
    refunded_amount: "0.00",
    currency: "CNY",
    refund_records: [],
    fulfillment: {
      type: "auto",
      status: "delivered",
      payload: ord.payloadText,
      delivery_data: {
        requested_quantity: ord.quantity,
        delivered_quantity: ord.cards.length,
        missing_quantity: 0,
      },
      delivered_at: ord.deliveredAt,
    },
    items: [
      {
        product_id: ord.productId,
        sku_id: ord.skuId,
        title: {
          "zh-CN": `${ord.planName} (${ord.paymentRegion})`,
          "en-US": `${ord.planName} (${ord.paymentRegion})`,
        },
        quantity: ord.quantity,
        original_unit_price: ord.unitPriceCny,
        unit_price: ord.unitPriceCny,
        original_total_price: ord.totalPriceCny,
        total_price: ord.totalPriceCny,
        fulfillment_type: "auto",
      },
    ],
  });
}
