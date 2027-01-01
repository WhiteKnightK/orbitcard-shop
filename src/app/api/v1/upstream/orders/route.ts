import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  purchaseWholesaleCards,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】处理 Dujiao-Next 下游站点自动采购下单请求（原子扣减钱包余额、幂等防重扣并实时返回卡密与无痕核销地址）
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (rawBody.length > 65_536) {
    return NextResponse.json(
      { ok: false, error_code: "bad_request", error_message: "Payload too large" },
      { status: 400 }
    );
  }

  const auth = verifyDujiaoUpstreamHeaders({
    headers: request.headers,
    method: "POST",
    pathname: request.nextUrl.pathname,
    rawBody,
    request,
    enforceReplayGuard: true,
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error_code: auth.code, error_message: auth.message },
      { status: auth.status }
    );
  }

  const rl = checkRateLimit("dujiao_upstream_order", auth.reseller.apiKey, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error_code: "rate_limited", error_message: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error_code: "bad_request", error_message: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const deliveryMode: "code_only" | "whitelabel_link" =
    payload.delivery_mode === "code_only" ? "code_only" : "whitelabel_link";

  const result = await purchaseWholesaleCards({
    resellerId: auth.reseller.id,
    skuId: Number(payload.sku_id),
    quantity: Number(payload.quantity ?? 1),
    downstreamOrderNo:
      typeof payload.downstream_order_no === "string"
        ? payload.downstream_order_no
        : undefined,
    callbackUrl:
      typeof payload.callback_url === "string" ? payload.callback_url : undefined,
    traceId: typeof payload.trace_id === "string" ? payload.trace_id : undefined,
    originHint: request.nextUrl.origin,
    deliveryMode,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error_code: result.errorCode,
        error_message: result.errorMessage,
      },
      { status: result.httpStatus }
    );
  }

  const ord = result.order;
  return NextResponse.json({
    ok: true,
    order_id: ord.id,
    order_no: ord.orderNo,
    status: "completed",
    amount: ord.totalPriceCny,
    currency: "CNY",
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
  });
}
