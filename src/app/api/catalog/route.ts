import { connection, NextResponse } from "next/server";
import {
  getSubscriptionPlans,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";
import {
  applyPriceOverridesToPlans,
  getEffectiveCatalogPlans,
} from "@/lib/pricing-store";
import { PlanItem, ServiceCode } from "@/types/subscription";

// 【功能】获取已启用订阅套餐目录（自动合并上游 Orbitcard 套餐与本地售价配置）
export async function GET() {
  await connection();
  if (!isOrbitcardConfigured()) {
    return NextResponse.json({
      mode: "demo",
      enabled: true,
      plans: getEffectiveCatalogPlans(),
    });
  }

  try {
    const res = await getSubscriptionPlans("all");
    if (res.httpStatus !== 200 || res.envelope.code !== 0) {
      return NextResponse.json({
        mode: "fallback",
        enabled: true,
        warning: res.envelope.msg || "Upstream catalog temporarily unavailable",
        plans: getEffectiveCatalogPlans(),
      });
    }

    const upstreamPlans = res.envelope.data?.plans ?? [];
    if (upstreamPlans.length === 0) {
      return NextResponse.json({
        mode: "live",
        enabled: Boolean(res.envelope.data?.enabled),
        plans: [],
      });
    }

    const localByType = new Map(getEffectiveCatalogPlans().map((p) => [p.type, p]));
    const merged: PlanItem[] = upstreamPlans.map((up) => {
      const local = localByType.get(up.type);
      const serviceCode: ServiceCode = up.service_code ?? local?.serviceCode ?? "chatgpt";
      if (local) {
        return {
          ...local,
          serviceCode,
          category: up.category ?? local.category,
          name: up.name || local.name,
          requiresSeatQuantity:
            up.requires_seat_quantity ?? local.requiresSeatQuantity,
        };
      }

      // Dynamic plan added on Orbitcard console that isn't in local pricing table yet
      return {
        type: up.type,
        serviceCode,
        category: up.category ?? "subscription",
        name: up.name || up.type,
        requiresSeatQuantity: Boolean(up.requires_seat_quantity),
        minSeats: up.requires_seat_quantity ? 1 : undefined,
        maxSeats: up.requires_seat_quantity ? 200 : undefined,
        basePriceCny: 158,
        regions: [{ code: "US", label: "US", default: true, priceCny: 158, refUsd: 20 }],
      };
    });

    return NextResponse.json({
      mode: "live",
      enabled: Boolean(res.envelope.data?.enabled),
      tierName: res.envelope.data?.tier_name,
      plans: applyPriceOverridesToPlans(merged),
    });
  } catch (err) {
    return NextResponse.json({
      mode: "fallback",
      enabled: true,
      warning: err instanceof Error ? err.message : "Failed to load upstream catalog",
      plans: getEffectiveCatalogPlans(),
    });
  }
}
