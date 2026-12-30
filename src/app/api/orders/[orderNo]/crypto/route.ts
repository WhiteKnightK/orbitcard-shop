import { NextRequest, NextResponse } from "next/server";
import {
  createOrFetchCryptoCheckout,
  isCryptoPaymentReady,
} from "@/lib/crypto-pay";
import { getStoredOrder, toPublicOrder } from "@/lib/order-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

// 【功能】为待支付订单创建或幂等获取多链 USDT/USDC 收款地址与二维码
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit("crypto_qr_create", ip, 10, 5 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    if (!(await isCryptoPaymentReady())) {
      return NextResponse.json(
        { error: "加密货币收款通道暂未启用" },
        { status: 503 }
      );
    }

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

    const session = await createOrFetchCryptoCheckout(
      toPublicOrder(existing),
      "POST"
    );
    return NextResponse.json(session, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "获取加密货币收款码失败，请稍后重试",
      },
      { status: 502 }
    );
  }
}

// 【功能】实时轮询单笔订单的链上转账检测状态与区块确认进度
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNo: string }> }
) {
  const rl = checkRateLimit(
    "crypto_qr_poll",
    getClientIp(request),
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Polling too fast, please wait" },
      { status: 429 }
    );
  }

  try {
    const { orderNo } = await context.params;
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const session = await createOrFetchCryptoCheckout(
      toPublicOrder(existing),
      "GET"
    );
    return NextResponse.json(session, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to query crypto order",
      },
      { status: 502 }
    );
  }
}
