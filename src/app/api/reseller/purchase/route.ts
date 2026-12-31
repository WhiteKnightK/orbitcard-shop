import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, parseJsonObject } from "@/lib/rate-limit";
import {
  getAuthenticatedResellerFromRequest,
  purchaseWholesaleCards,
} from "@/lib/reseller-store";

// 【功能】分销商在网页控制台使用钱包余额一键批量提取独角数卡标准“一行一卡”卡密
export async function POST(request: NextRequest) {
  const reseller = getAuthenticatedResellerFromRequest(request);
  if (!reseller) {
    return NextResponse.json({ error: "请先登录分销商账号" }, { status: 401 });
  }

  const rl = checkRateLimit("reseller_web_purchase", String(reseller.id), 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `提卡操作过快，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const result = await purchaseWholesaleCards({
    resellerId: reseller.id,
    skuId: Number(body.skuId),
    quantity: Number(body.quantity ?? 1),
    originHint: request.nextUrl.origin,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.errorMessage, errorCode: result.errorCode },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, order: result.order },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
