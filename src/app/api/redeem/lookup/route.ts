import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { lookupPublicRedeemCode } from "@/lib/redeem-service";

// 【功能】校验用户输入的卡密并返回无拿货价、无渠道痕迹的套餐与指引信息（含防爆破限流）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(
    "redeem_lookup",
    getClientIp(request),
    10,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `卡密校验过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }
    const rawCode =
      typeof body.code === "string" ? body.code.trim().slice(0, 64) : "";

    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    const result = lookupPublicRedeemCode({
      rawCode,
      visitorId,
      analyticsPath: "/",
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          ...(result.status ? { codeInfo: { status: result.status } } : {}),
        },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json({
      codeInfo: result.codeInfo,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to verify code" },
      { status: 500 }
    );
  }
}
