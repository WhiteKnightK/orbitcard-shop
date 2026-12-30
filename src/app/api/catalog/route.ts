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

const CATALOG_CACHE_TTL_MS = 60_000;

interface CachedUpstreamCatalog {
  enabled: boolean;
  tierName?: string;
  plans: Array<{
    type: string;
    name: string;
    category?: "subscription" | "credits";
    service_code?: ServiceCode;
    requires_seat_quantity?: boolean;
  }>;
  expiresAt: number;
}

let catalogCache: CachedUpstreamCatalog | null = null;
let catalogInFlight: Promise<CachedUpstreamCatalog | null> | null = null;

// 【功能】带 60 秒内存缓存与并发合并地拉取上游套餐目录（防止高频刷接口打满上游签名限流）
async function fetchCachedUpstreamCatalog(): Promise<CachedUpstreamCatalog | null> {
  const now = Date.now();
  if (catalogCache && now < catalogCache.expiresAt) {
    return catalogCache;
  }
  if (catalogInFlight) {
    return catalogInFlight;
  }
  catalogInFlight = (async () => {
    try {
      const res = await getSubscriptionPlans("all");
      if (res.httpStatus !== 200 || res.envelope.code !== 0) {
        return null;
      }
      const next: CachedUpstreamCatalog = {
        enabled: Boolean(res.envelope.data?.enabled),
        tierName: res.envelope.data?.tier_name,
        plans: res.envelope.data?.plans ?? [],
        expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
      };
      catalogCache = next;
      return next;
    } catch {
      return null;
    } finally {
      catalogInFlight = null;
    }
  })();
  return catalogInFlight;
}

// 【功能】获取已启用订阅套餐目录（自动合并上游 Orbitcard 套餐与本地实时售价配置）
export async function GET() {
  await connection();
  if (!isOrbitcardConfigured()) {
    return NextResponse.json({
      mode: "demo",
      enabled: true,
      plans: getEffectiveCatalogPlans(),
    });
  }

  const upstream = await fetchCachedUpstreamCatalog();
  if (!upstream) {
    return NextResponse.json({
      mode: "fallback",
      enabled: true,
      warning: "Upstream catalog temporarily unavailable",
      plans: getEffectiveCatalogPlans(),
    });
  }

  const upstreamPlans = upstream.plans;
  if (upstreamPlans.length === 0) {
    return NextResponse.json({
      mode: "live",
      enabled: upstream.enabled,
      plans: [],
    });
  }

  const upstreamByType = new Map(upstreamPlans.map((p) => [p.type, p]));
  const merged: PlanItem[] = [];
  for (const local of getEffectiveCatalogPlans()) {
    const up = upstreamByType.get(local.type);
    if (!up) {
      continue;
    }
    const serviceCode: ServiceCode =
      up.service_code ?? local.serviceCode ?? "chatgpt";
    merged.push({
      ...local,
      serviceCode,
      category: up.category ?? local.category,
      name: local.name || up.name,
      requiresSeatQuantity:
        up.requires_seat_quantity ?? local.requiresSeatQuantity,
    });
  }

  return NextResponse.json({
    mode: "live",
    enabled: upstream.enabled,
    tierName: upstream.tierName,
    plans: applyPriceOverridesToPlans(merged),
  });
}
