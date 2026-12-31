import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyDujiaoUpstreamHeaders } from "@/lib/reseller-store";
import { getSiteBrandingConfig } from "@/lib/site-config-store";

// 【功能】处理 Dujiao-Next 上游协议连通性检查并返回分销商实时钱包余额
export async function POST(request: NextRequest) {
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

  const rl = checkRateLimit("dujiao_upstream", auth.reseller.apiKey, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error_code: "rate_limited", error_message: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const branding = getSiteBrandingConfig();
  return NextResponse.json({
    ok: true,
    site_name: branding.brandName || "OrbitPay Supply",
    protocol_version: "1.0",
    user_id: auth.reseller.id,
    balance: auth.reseller.balanceCny,
    currency: "CNY",
    member_level: {
      id: 1,
      name: {
        "zh-CN": `批发代理 (${auth.reseller.discountPercent}% 折扣)`,
        "en-US": `Wholesale Partner (${auth.reseller.discountPercent}%)`,
      },
      slug: "reseller",
    },
  });
}
