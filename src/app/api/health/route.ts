import { connection, NextResponse } from "next/server";
import { getAccountBalance, isOrbitcardConfigured } from "@/lib/orbitcard";
import { isMockPaymentAllowed } from "@/lib/payment-hook";

const HEALTH_CACHE_TTL_MS = 30_000;
let healthCache: { upstreamConnected: boolean; expiresAt: number } | null = null;
let healthInFlight: Promise<boolean> | null = null;

// 【功能】带 30 秒内存缓存与并发合并地探测上游连通状态（防恶意高频刷健康检查耗尽上游配额）
async function probeUpstreamConnected(): Promise<boolean> {
  const now = Date.now();
  if (healthCache && now < healthCache.expiresAt) {
    return healthCache.upstreamConnected;
  }
  if (healthInFlight) {
    return healthInFlight;
  }
  healthInFlight = (async () => {
    try {
      const balRes = await getAccountBalance();
      const ok = balRes.httpStatus === 200 && balRes.envelope.code === 0;
      healthCache = {
        upstreamConnected: ok,
        expiresAt: Date.now() + HEALTH_CACHE_TTL_MS,
      };
      return ok;
    } catch {
      healthCache = {
        upstreamConnected: false,
        expiresAt: Date.now() + 10_000,
      };
      return false;
    } finally {
      healthInFlight = null;
    }
  })();
  return healthInFlight;
}

// 【功能】检查 Orbitcard 通道连接状态（隐藏内部卡池数量与原始报错细节）
export async function GET() {
  await connection();
  const configured = isOrbitcardConfigured();
  if (!configured) {
    return NextResponse.json({
      configured: false,
      mode: "demo",
      allowMockPayment: isMockPaymentAllowed(),
    });
  }

  const upstreamConnected = await probeUpstreamConnected();
  return NextResponse.json(
    {
      configured: true,
      mode: "live",
      allowMockPayment: isMockPaymentAllowed(),
      upstreamConnected,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
