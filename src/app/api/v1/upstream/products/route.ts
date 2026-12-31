import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  formatDujiaoUpstreamProduct,
  getWholesaleCatalogForReseller,
  verifyDujiaoUpstreamHeaders,
} from "@/lib/reseller-store";

// 【功能】按 Dujiao-Next 上游协议分页返回全部商品与地区 SKU 批发报价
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

  const sp = request.nextUrl.searchParams;
  const page = Math.max(1, Math.floor(Number(sp.get("page") || "1") || 1));
  const pageSize = Math.min(
    100,
    Math.max(1, Math.floor(Number(sp.get("page_size") || "50") || 50))
  );
  const categoryId = Number(sp.get("category_id") || "0") || 0;
  const includeInactive = sp.get("include_inactive") === "true";

  const catalog = getWholesaleCatalogForReseller(auth.reseller.discountPercent);
  const allProducts = Array.from(catalog.byProductId.entries())
    .map(([pid, skus]) =>
      formatDujiaoUpstreamProduct(pid, skus, request.nextUrl.origin)
    )
    .filter((p) => (categoryId > 0 ? p.category_id === categoryId : true));

  const start = (page - 1) * pageSize;
  const items = allProducts.slice(start, start + pageSize);

  return NextResponse.json({
    ok: true,
    page,
    page_size: pageSize,
    total: allProducts.length,
    includes_inactive: includeInactive,
    ...(categoryId > 0 ? { category_id: categoryId } : {}),
    items,
  });
}
