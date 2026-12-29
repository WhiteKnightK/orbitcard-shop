import { NextRequest, NextResponse } from "next/server";
import {
  getSubscriptionPaymentRegions,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";
import { getEffectiveCatalogPlans } from "@/lib/pricing-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { RegionOption } from "@/types/subscription";

const REGIONS_CACHE_TTL_MS = 60_000;
interface CachedUpstreamRegion {
  code: string;
  default?: boolean;
  liveRefUsd?: number;
}
const regionsCache = new Map<
  string,
  { items: CachedUpstreamRegion[]; expiresAt: number }
>();
const regionsInFlight = new Map<
  string,
  Promise<CachedUpstreamRegion[] | null>
>();

// 【功能】按套餐带 60 秒缓存拉取上游可用地区及实时参考美元成本
async function fetchCachedUpstreamRegions(
  planType: string
): Promise<CachedUpstreamRegion[] | null> {
  const now = Date.now();
  const cached = regionsCache.get(planType);
  if (cached && now < cached.expiresAt) {
    return cached.items;
  }
  const existing = regionsInFlight.get(planType);
  if (existing) {
    return existing;
  }
  const p = (async () => {
    try {
      const res = await getSubscriptionPaymentRegions(planType);
      if (res.httpStatus !== 200 || res.envelope.code !== 0) {
        return null;
      }
      const items: CachedUpstreamRegion[] = (
        res.envelope.data?.payment_regions ?? []
      ).map((r) => {
        const amt = Number(r.reference_price?.amount ?? "");
        const cur = String(r.reference_price?.currency || "USD").toUpperCase();
        return {
          code: r.code,
          default: r.default,
          liveRefUsd:
            cur === "USD" && Number.isFinite(amt) && amt > 0
              ? Number(amt.toFixed(2))
              : undefined,
        };
      });
      regionsCache.set(planType, {
        items,
        expiresAt: Date.now() + REGIONS_CACHE_TTL_MS,
      });
      return items;
    } catch {
      return null;
    } finally {
      regionsInFlight.delete(planType);
    }
  })();
  regionsInFlight.set(planType, p);
  return p;
}

// 【功能】按已启用套餐查询可用付款地区并合并本地实时人民币售价（含白名单校验与缓存限流）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(
    "catalog_regions",
    getClientIp(request),
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many region queries, please retry shortly" },
      { status: 429 }
    );
  }

  try {
    const body = await parseJsonObject(request);
    const planType =
      typeof body?.plan_type === "string" ? body.plan_type.trim() : "";
    if (!planType) {
      return NextResponse.json(
        { error: "plan_type is required" },
        { status: 400 }
      );
    }

    const localPlan = getEffectiveCatalogPlans().find((p) => p.type === planType);
    if (!localPlan) {
      return NextResponse.json(
        { error: "Unknown plan_type" },
        { status: 400 }
      );
    }

    if (!isOrbitcardConfigured()) {
      return NextResponse.json({
        mode: "demo",
        plan_type: planType,
        regions: localPlan.regions,
      });
    }

    const upstreamRegions = await fetchCachedUpstreamRegions(planType);
    if (!upstreamRegions) {
      return NextResponse.json({
        mode: "fallback",
        plan_type: planType,
        regions: localPlan.regions,
      });
    }

    const localRegionMap = new Map(
      localPlan.regions.map((r) => [r.code.toUpperCase(), r])
    );

    const regions: RegionOption[] = [];
    for (const r of upstreamRegions) {
      const code = r.code.toUpperCase();
      const matched = localRegionMap.get(code);
      if (!matched) {
        continue;
      }
      regions.push({
        code,
        label: matched.label || code,
        default: Boolean(r.default),
        priceCny: matched.priceCny,
        refUsd: r.liveRefUsd ?? matched.refUsd,
      });
    }
    if (regions.length > 0 && !regions.some((r) => r.default)) {
      regions[0].default = true;
    }

    return NextResponse.json({
      mode: "live",
      plan_type: planType,
      regions: regions.length > 0 ? regions : localPlan.regions,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to query payment regions" },
      { status: 500 }
    );
  }
}
