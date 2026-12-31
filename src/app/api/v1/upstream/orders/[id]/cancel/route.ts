import { NextRequest, NextResponse } from "next/server";
import {
  getResellerOrderById,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】处理 Dujiao-Next 取消采购单请求（即时发卡订单已交付后按协议返回 cancel_not_allowed）
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const rawBody = await request.text();
  const auth = verifyDujiaoUpstreamHeaders({
    headers: request.headers,
    method: "POST",
    pathname: request.nextUrl.pathname,
    rawBody,
    request,
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error_code: auth.code, error_message: auth.message },
      { status: auth.status }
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

  return NextResponse.json(
    {
      ok: false,
      error_code: "cancel_not_allowed",
      error_message: "Instant card order has already been delivered and cannot be canceled",
    },
    { status: 409 }
  );
}
