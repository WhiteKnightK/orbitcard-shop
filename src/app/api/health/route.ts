import { connection, NextResponse } from "next/server";
import {
  getAccountBalance,
  getCardList,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";

// 【功能】检查 Orbitcard 通道连接状态与可用支付卡概览
export async function GET() {
  await connection();
  const configured = isOrbitcardConfigured();
  if (!configured) {
    return NextResponse.json({
      configured: false,
      mode: "demo",
      allowMockPayment: process.env.ALLOW_MOCK_PAYMENT !== "false",
    });
  }

  try {
    const [balRes, cardRes] = await Promise.all([
      getAccountBalance(),
      getCardList({ page: 1, page_size: 20, status: "ACTIVE" }),
    ]);

    return NextResponse.json(
      {
        configured: true,
        mode: "live",
        allowMockPayment: process.env.ALLOW_MOCK_PAYMENT !== "false",
        upstreamConnected: balRes.httpStatus === 200 && balRes.envelope.code === 0,
        activeCardCount: cardRes.envelope.data?.list?.length ?? 0,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json({
      configured: true,
      mode: "live",
      upstreamConnected: false,
      error: err instanceof Error ? err.message : "Upstream check failed",
    });
  }
}
