import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { listStoredOrders, toAdminOrder } from "@/lib/order-store";
import { OrderStatus, PaymentMethod } from "@/types/subscription";

// 【功能】管理后台查询全量订单流水（含售价、成本、毛利与上游追踪信息）
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const status = (searchParams.get("status") || "all") as OrderStatus | "all";
  const paymentMethod = (searchParams.get("paymentMethod") || "all") as
    | PaymentMethod
    | "all";
  const query = searchParams.get("q") || undefined;
  const limit = Number(searchParams.get("limit") || "200");

  const orders = listStoredOrders({
    status,
    paymentMethod,
    query,
    limit: Number.isFinite(limit) ? limit : 200,
  }).map(toAdminOrder);

  return NextResponse.json(
    { orders },
    { headers: { "Cache-Control": "no-store" } }
  );
}
