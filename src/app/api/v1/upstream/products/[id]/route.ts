import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  formatDujiaoUpstreamProduct,
  getWholesaleCatalogForReseller,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】按 Dujiao-Next 上游协议返回单个商品及所属全部地区 SKU 详情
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
  const productId = Number(id);
  const catalog = getWholesaleCatalogForReseller(auth.reseller.discountPercent);
  const skus = Number.isInteger(productId)
    ? catalog.byProductId.get(productId)
    : undefined;

  if (!skus || skus.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error_code: "product_not_found",
        error_message: "Product not found",
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    product: formatDujiaoUpstreamProduct(productId, skus, request.nextUrl.origin),
  });
}
