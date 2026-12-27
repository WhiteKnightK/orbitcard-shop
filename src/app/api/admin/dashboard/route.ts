import { NextRequest, NextResponse } from "next/server";
import {
  getAdminPasswordConfig,
  isAdminRequest,
  unauthorizedAdminResponse,
} from "@/lib/admin-auth";
import { getDashboardMetrics } from "@/lib/analytics-store";
import {
  getAccountBalance,
  getCardList,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";
import { getEffectiveFxRate } from "@/lib/pricing-store";

// 【功能】获取管理后台统计看板数据与 Orbitcard 上游余额概览
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const days = Number(searchParams.get("days") || "7");
  const metrics = getDashboardMetrics(Number.isFinite(days) ? days : 7);
  const { isDefaultPassword } = getAdminPasswordConfig();

  let upstream: {
    configured: boolean;
    connected: boolean;
    availableBalance?: string;
    totalBalance?: string;
    activeCardCount?: number;
    error?: string;
  } = {
    configured: isOrbitcardConfigured(),
    connected: false,
  };

  if (upstream.configured) {
    try {
      const [balRes, cardRes] = await Promise.all([
        getAccountBalance(),
        getCardList({ page: 1, page_size: 50, status: "ACTIVE" }),
      ]);
      const connected = balRes.httpStatus === 200 && balRes.envelope.code === 0;
      upstream = {
        configured: true,
        connected,
        availableBalance: balRes.envelope.data?.available_balance,
        totalBalance: balRes.envelope.data?.total_balance,
        activeCardCount: cardRes.envelope.data?.list?.length ?? 0,
        error: connected ? undefined : balRes.envelope.msg || "Upstream unavailable",
      };
    } catch (err) {
      upstream = {
        configured: true,
        connected: false,
        error: err instanceof Error ? err.message : "Failed to query upstream",
      };
    }
  }

  return NextResponse.json(
    {
      ...metrics,
      fxRate: getEffectiveFxRate(),
      isDefaultPassword,
      upstream,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
