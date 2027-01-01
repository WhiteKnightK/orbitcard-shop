import { NextRequest, NextResponse } from "next/server";
import { getStoredOrder, toPublicOrder } from "@/lib/order-store";
import {
  createEpayQrOrder,
  EpayChannelType,
  EpayQrOrderResult,
} from "@/lib/payment-hook";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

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
    if (existing.paymentMethod !== "direct") {
      return NextResponse.json(
        { error: "Redeem code orders do not use direct payment checkout" },
        { status: 400 }
      );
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

    const clientIp = getClientIp(request);
    const rl = checkRateLimit("epay_qr", clientIp, 20, 10 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `获取收款码过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }
    const rlGlobal = checkRateLimit("epay_qr_global", "all", 60, 60_000);
    if (!rlGlobal.allowed) {
      return NextResponse.json(
        { error: "当前收银台排队人数较多，请几秒后重试" },
        { status: 429 }
      );
    }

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
    if (cache.size > 500) {
      const now = Date.now();
      for (const [k, v] of cache.entries()) {
        if (now >= v.expiresAt) cache.delete(k);
      }
    }

    return NextResponse.json(qr, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : "Failed to create payment QR";
    const safeMsg = rawMsg.startsWith("Unexpected EPay")
      ? "Payment gateway temporarily unavailable, please retry shortly"
      : rawMsg;
    return NextResponse.json({ error: safeMsg }, { status: 400 });
  }
}
