import { CATALOG_PLANS } from "@/lib/catalog";
import { formatLocalTime, getDb } from "@/lib/db";
import {
  getSubscriptionPaymentRegions,
  getSubscriptionPlans,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";
import { PlanItem } from "@/types/subscription";

const KEY_PRICE_OVERRIDES = "catalog_price_overrides";
const KEY_FX_RATE = "accounting_fx_rate";
const UPSTREAM_REF_CACHE_TTL_MS = 5 * 60_000;

let upstreamRefCache: {
  fetchedAt: number;
  byKey: Record<string, number>;
} | null = null;

export type PriceOverridesMap = Record<string, number>;

// 【功能】构造套餐与地区的价格覆写唯一键
export function makePriceKey(planType: string, regionCode: string): string {
  return `${planType}:${regionCode.toUpperCase()}`;
}

// 【功能】读取后台保存的套餐地区售价覆写表
export function getPriceOverrides(): PriceOverridesMap {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_PRICE_OVERRIDES) as { value: string } | undefined;
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value) as Record<string, unknown>;
    const out: PriceOverridesMap = Object.create(null);
    for (const [k, v] of Object.entries(parsed)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") {
        continue;
      }
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        out[k] = Number(n.toFixed(2));
      }
    }
    return out;
  } catch {
    return {};
  }
}

// 【功能】保存或合并后台修改的套餐地区售价覆写
export function savePriceOverrides(
  patch: Record<string, number | null>
): PriceOverridesMap {
  const current = getPriceOverrides();
  for (const [key, val] of Object.entries(patch)) {
    if (
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype" ||
      !/^[a-zA-Z0-9_.:-]{2,80}$/.test(key)
    ) {
      continue;
    }
    if (val === null) {
      delete current[key];
    } else if (Number.isFinite(val) && val >= 0) {
      current[key] = Number(val.toFixed(2));
    }
  }

  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_PRICE_OVERRIDES, JSON.stringify(current), now);

  return current;
}

// 【功能】将后台自定义售价合并到商品目录中
export function applyPriceOverridesToPlans(plans: PlanItem[]): PlanItem[] {
  const overrides = getPriceOverrides();
  if (Object.keys(overrides).length === 0) return plans;

  return plans.map((plan) => {
    const nextRegions = plan.regions.map((region) => {
      const key = makePriceKey(plan.type, region.code);
      const custom = overrides[key];
      return custom !== undefined ? { ...region, priceCny: custom } : region;
    });
    const defRegion = nextRegions.find((r) => r.default) ?? nextRegions[0];
    return {
      ...plan,
      basePriceCny: defRegion ? defRegion.priceCny : plan.basePriceCny,
      regions: nextRegions,
    };
  });
}

// 【功能】获取合并后台改价后的完整本地商品目录
export function getEffectiveCatalogPlans(): PlanItem[] {
  return applyPriceOverridesToPlans(CATALOG_PLANS);
}

// 【功能】读取后台可动态调整的记账汇率（优先 SQLite，回退环境变量）
export function getEffectiveFxRate(): number {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_FX_RATE) as { value: string } | undefined;
  if (row?.value) {
    const n = Number(row.value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const envRate = Number(process.env.USD_TO_CNY_RATE || "6.63");
  return Number.isFinite(envRate) && envRate > 0 ? envRate : 6.63;
}

// 【功能】保存后台修改的记账汇率
export function saveEffectiveFxRate(rate: number): number {
  const safe = Number(Math.max(1, Math.min(20, rate)).toFixed(4));
  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_FX_RATE, String(safe), now);
  return safe;
}

// 【功能】拉取并缓存 Orbitcard 上游各套餐地区实时参考美元价（5 分钟内存缓存）
export async function enrichPlansWithUpstreamRefPrices(
  plans: PlanItem[]
): Promise<PlanItem[]> {
  if (!isOrbitcardConfigured()) return plans;

  const now = Date.now();
  let refByKey =
    upstreamRefCache && now - upstreamRefCache.fetchedAt < UPSTREAM_REF_CACHE_TTL_MS
      ? upstreamRefCache.byKey
      : null;

  if (!refByKey) {
    const nextMap: Record<string, number> = {};
    const targetPlans = plans.filter((p) => p.serviceCode === "chatgpt" && p.category === "subscription");
    await Promise.all(
      targetPlans.map(async (p) => {
        try {
          const res = await getSubscriptionPaymentRegions(p.type);
          if (res.httpStatus === 200 && res.envelope.code === 0) {
            for (const region of res.envelope.data?.payment_regions ?? []) {
              const usd = Number(region.reference_price?.amount ?? "");
              if (Number.isFinite(usd) && usd > 0) {
                nextMap[makePriceKey(p.type, region.code)] = Number(usd.toFixed(2));
              }
            }
          }
        } catch {
          // Ignore transient upstream errors and keep local refUsd fallback
        }
      })
    );
    upstreamRefCache = { fetchedAt: now, byKey: nextMap };
    refByKey = nextMap;
  }

  return plans.map((plan) => ({
    ...plan,
    regions: plan.regions.map((region) => {
      const liveUsd = refByKey?.[makePriceKey(plan.type, region.code)];
      return liveUsd !== undefined ? { ...region, refUsd: liveUsd } : region;
    }),
  }));
}

let serviceFeeCache: {
  fetchedAt: number;
  byPlan: Record<string, number>;
} | null = null;

const singlePlanRegCache = new Map<
  string,
  { fetchedAt: number; supported: Set<string>; refUsdByRegion: Record<string, number> }
>();

// 【功能】校验单价是否覆盖上游实时美元成本 + 服务费（区分直客支付网关费率与分销预存钱包防亏本底线）
export async function verifyPriceCoversUpstreamCost(params: {
  serviceCode: string;
  planType: string;
  paymentRegion: string;
  unitPriceCny: number;
  fallbackRefUsd?: number;
  isWholesaleWallet?: boolean;
}): Promise<{
  ok: boolean;
  liveRefUsd: number;
  minSafePriceCny: number;
  reason?: string;
}> {
  const fxRate = getEffectiveFxRate();
  const regionUpper = params.paymentRegion.toUpperCase();
  let liveRefUsd = params.fallbackRefUsd ?? 0;
  let serviceFeeUsdt = params.serviceCode === "chatgpt" ? 0.15 : 0;

  if (isOrbitcardConfigured()) {
    const now = Date.now();
    if (!serviceFeeCache || now - serviceFeeCache.fetchedAt >= UPSTREAM_REF_CACHE_TTL_MS) {
      try {
        const planRes = await getSubscriptionPlans("all");
        if (planRes.httpStatus === 200 && planRes.envelope.code === 0) {
          const map: Record<string, number> = {};
          for (const p of planRes.envelope.data?.plans ?? []) {
            const fee = Number(p.service_fee ?? "0");
            if (Number.isFinite(fee) && fee >= 0) {
              map[p.type] = fee;
            }
          }
          serviceFeeCache = { fetchedAt: now, byPlan: map };
        }
      } catch {}
    }
    if (serviceFeeCache?.byPlan[params.planType] !== undefined) {
      serviceFeeUsdt = serviceFeeCache.byPlan[params.planType];
    }

    let regEntry = singlePlanRegCache.get(params.planType);
    if (!regEntry || now - regEntry.fetchedAt >= UPSTREAM_REF_CACHE_TTL_MS) {
      try {
        const regRes = await getSubscriptionPaymentRegions(params.planType);
        if (regRes.httpStatus === 200 && regRes.envelope.code === 0) {
          const supported = new Set<string>();
          const refUsdByRegion: Record<string, number> = {};
          for (const r of regRes.envelope.data?.payment_regions ?? []) {
            const code = r.code.toUpperCase();
            supported.add(code);
            const cur = String(r.reference_price?.currency || "USD").toUpperCase();
            const amt = Number(r.reference_price?.amount ?? "");
            if (cur === "USD" && Number.isFinite(amt) && amt > 0) {
              refUsdByRegion[code] = Number(amt.toFixed(2));
            }
          }
          regEntry = { fetchedAt: now, supported, refUsdByRegion };
          singlePlanRegCache.set(params.planType, regEntry);
        }
      } catch {}
    }

    if (regEntry) {
      if (regEntry.supported.size > 0 && !regEntry.supported.has(regionUpper)) {
        return {
          ok: false,
          liveRefUsd,
          minSafePriceCny: 0,
          reason: "该套餐当前地区暂未开放上游通道，请切换其他地区",
        };
      }
      if (regEntry.refUsdByRegion[regionUpper] !== undefined) {
        liveRefUsd = regEntry.refUsdByRegion[regionUpper];
      }
    }
  }

  const totalCostUsd = liveRefUsd + serviceFeeUsdt;
  const rawBaseCostCny = totalCostUsd * fxRate;
  const minSafePriceCny = params.isWholesaleWallet
    ? Number((rawBaseCostCny + 0.5).toFixed(2))
    : Number((rawBaseCostCny * 1.012).toFixed(2));

  if (totalCostUsd > 0 && params.unitPriceCny + 0.01 < minSafePriceCny) {
    return {
      ok: false,
      liveRefUsd,
      minSafePriceCny,
      reason: "该地区上游渠道成本临时波动，已触发防亏本保护，请切换其他地区或联系客服",
    };
  }

  return { ok: true, liveRefUsd, minSafePriceCny };
}
