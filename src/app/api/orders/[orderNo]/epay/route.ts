import { NextRequest, NextResponse } from "next/server";
import { getStoredOrder, toPublicOrder } from "@/lib/order-store";
import {
  createEpayQrOrder,
  EpayChannelType,
  EpayQrOrderResult,
} from "@/lib/payment-hook";

const globalQrCache = globalThis as unknown as {
  __orbitEpayQrCache?: Map<string, { result: EpayQrOrderResult; expiresAt: number }>;
};

function getQrCache() {
  if (!globalQrCache.__orbitEpayQrCache) {
    globalQrCache.__orbitEpayQrCache = new Map();
  }
  return globalQrCache.__orbitEpayQrCache;
}

// 【功能】为待支付订单实时向易支付/码支付申请收款二维码（带 5 分钟缓存防重复建单）
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  try {
    const { orderNo } = await context.params;
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (existing.status !== "pending_payment") {
      return NextResponse.json(
        {
          error: "Order is no longer awaiting payment",
          order: toPublicOrder(existing),
        },
        { status: 409 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      type?: EpayChannelType;
    };
    const type: EpayChannelType = body.type === "wxpay" ? "wxpay" : "alipay";

    const cacheKey = `${orderNo}:${type}`;
    const cache = getQrCache();
    const cached = cache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return NextResponse.json(cached.result, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const forwardedFor = request.headers.get("x-forwarded-for");
    const clientIp =
      forwardedFor?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() ||
      "1.1.1.1";

    const qr = await createEpayQrOrder(
      toPublicOrder(existing),
      type,
      request.nextUrl.origin,
      clientIp
    );

    cache.set(cacheKey, {
      result: qr,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return NextResponse.json(qr, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create payment QR",
      },
      { status: 400 }
    );
  }
}
