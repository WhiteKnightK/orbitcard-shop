import { NextRequest, NextResponse } from "next/server";
import { getServerActivationGuide } from "@/lib/activation-guide";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { getRedeemCode } from "@/lib/redeem-store";

// 【功能】校验用户输入的卡密并返回对应的账号类型、套餐与地区信息（含防爆破限流）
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
    if (!rawCode) {
      return NextResponse.json(
        { error: "Redeem code is required" },
        { status: 400 }
      );
    }

    const record = getRedeemCode(rawCode);
    if (!record) {
      return NextResponse.json(
        { error: "卡密不存在，请核对后重试" },
        { status: 404 }
      );
    }

    const visitorId = request.cookies.get("orbit_vid")?.value || "anonymous";
    recordAnalyticsEvent({
      visitorId,
      eventType: "redeem_lookup",
      serviceCode: record.serviceCode,
      planType: record.planType,
      planName: record.planName,
      paymentRegion: record.paymentRegion,
      amountCny: record.priceCny,
      paymentMethod: "redeem_code",
      path: "/",
    });

    if (record.status === "used") {
      return NextResponse.json(
        {
          error: "该卡密已被核销使用",
          codeInfo: {
            status: record.status,
          },
        },
        { status: 409 }
      );
    }

    if (record.status === "disabled") {
      return NextResponse.json(
        { error: "该卡密已被管理员作废，请联系客服" },
        { status: 410 }
      );
    }

    return NextResponse.json({
      codeInfo: {
        code: record.code,
        serviceCode: record.serviceCode,
        planType: record.planType,
        planName: record.planName,
        paymentRegion: record.paymentRegion,
        seatQuantity: record.seatQuantity,
        priceCny: record.priceCny,
        status: record.status,
        activationGuide: getServerActivationGuide(record.serviceCode),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to verify code" },
      { status: 500 }
    );
  }
}
