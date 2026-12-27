import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { getRedeemCode } from "@/lib/redeem-store";

// 【功能】校验用户输入的卡密并返回对应的账号类型、套餐与地区信息
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { code?: string };
    const rawCode = body.code?.trim();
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
            code: record.code,
            status: record.status,
            orderNo: record.orderNo,
            usedAt: record.usedAt,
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
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify code" },
      { status: 500 }
    );
  }
}
