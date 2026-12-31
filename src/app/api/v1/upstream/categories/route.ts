import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getWholesaleCatalogForReseller,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】按 Dujiao-Next 上游协议返回已上架的商品分类列表
export async function GET(request: NextRequest) {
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

  const catalog = getWholesaleCatalogForReseller(auth.reseller.discountPercent);
  return NextResponse.json({
    ok: true,
    supported: true,
    categories: catalog.categories,
    product_category_filter: true,
  });
}
