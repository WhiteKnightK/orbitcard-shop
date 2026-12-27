import { CATALOG_PLANS } from "@/lib/catalog";
import { formatLocalTime, getDb } from "@/lib/db";
import { PlanItem } from "@/types/subscription";

const KEY_PRICE_OVERRIDES = "catalog_price_overrides";
const KEY_FX_RATE = "accounting_fx_rate";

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
    const out: PriceOverridesMap = {};
    for (const [k, v] of Object.entries(parsed)) {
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
  const envRate = Number(process.env.USD_TO_CNY_RATE || "7.25");
  return Number.isFinite(envRate) && envRate > 0 ? envRate : 7.25;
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
