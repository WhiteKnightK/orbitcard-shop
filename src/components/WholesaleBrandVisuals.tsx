"use client";

import * as React from "react";
import { cx } from "@/components/console-ui";
import { ServiceCode } from "@/types/subscription";

export type WholesaleCategoryKey =
  | "chatgpt-sub"
  | "chatgpt-credits"
  | "grok-sub"
  | "google-sub";

export interface WholesaleCategoryMeta {
  key: WholesaleCategoryKey;
  shortLabel: string;
  title: string;
  vendor: string;
  subtitle: string;
  logoSrc: string;
  iconBgStyle: string;
  headerBgClass: string;
  borderAccentClass: string;
  badgeClass: string;
  priceTextClass: string;
}

export const WHOLESALE_CATEGORIES: WholesaleCategoryMeta[] = [
  {
    key: "chatgpt-sub",
    shortLabel: "ChatGPT 会员",
    title: "OpenAI ChatGPT 官方订阅会员",
    vendor: "OpenAI",
    subtitle: "涵盖 GO / Plus / Pro 100 / Pro 200 / Pro 500 全系月卡，官方独立卡段直充",
    logoSrc: "/brand/models/openai-white.svg",
    iconBgStyle: "linear-gradient(145deg, #10a37f 0%, #0b7a5e 100%)",
    headerBgClass:
      "bg-gradient-to-r from-emerald-50/90 via-teal-50/50 to-white border-emerald-200/80",
    borderAccentClass: "hover:border-emerald-300/90",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    priceTextClass: "text-emerald-700",
  },
  {
    key: "chatgpt-credits",
    shortLabel: "ChatGPT 点数包",
    title: "OpenAI ChatGPT 官方算力点数包",
    vendor: "OpenAI Credits",
    subtitle: "250 ~ 2500 官方一次性点数补充包，适配高频深度推理与 Codex 任务",
    logoSrc: "/brand/models/openai-white.svg",
    iconBgStyle: "linear-gradient(145deg, #6366f1 0%, #4338ca 100%)",
    headerBgClass:
      "bg-gradient-to-r from-indigo-50/90 via-violet-50/50 to-white border-indigo-200/80",
    borderAccentClass: "hover:border-indigo-300/90",
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
    priceTextClass: "text-indigo-700",
  },
  {
    key: "grok-sub",
    shortLabel: "xAI Grok 会员",
    title: "xAI Grok 官方订阅会员",
    vendor: "xAI",
    subtitle: "Plus / Premium / SuperGrok / Ultra 全档位官方直充，30 秒自动开通",
    logoSrc: "/brand/models/grok-white.svg",
    iconBgStyle: "linear-gradient(145deg, #1e293b 0%, #0f172a 100%)",
    headerBgClass:
      "bg-gradient-to-r from-slate-100/95 via-blue-50/40 to-white border-slate-200/90",
    borderAccentClass: "hover:border-slate-400/80",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
    priceTextClass: "text-slate-900",
  },
  {
    key: "google-sub",
    shortLabel: "Gemini / Google",
    title: "Google Gemini & Google One AI 会员",
    vendor: "Google",
    subtitle: "Gemini AI Plus / Pro / Ultra 5x / Ultra 20x 官方云端与旗舰模型订阅",
    logoSrc: "/brand/models/gemini-color.svg",
    iconBgStyle: "linear-gradient(145deg, #ffffff 0%, #eff6ff 100%)",
    headerBgClass:
      "bg-gradient-to-r from-sky-50/95 via-blue-50/50 to-white border-sky-200/85",
    borderAccentClass: "hover:border-sky-300/90",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
    priceTextClass: "text-blue-700",
  },
];

const REGION_META_MAP: Record<string, { flag: string; cnName: string }> = {
  PH: { flag: "🇵🇭", cnName: "菲律宾特惠" },
  EG: { flag: "🇪🇬", cnName: "埃及特惠" },
  CL: { flag: "🇨🇱", cnName: "智利特惠" },
  ID: { flag: "🇮🇩", cnName: "印尼特惠" },
  JP: { flag: "🇯🇵", cnName: "日本区" },
  US: { flag: "🇺🇸", cnName: "美国区" },
  FR: { flag: "🇫🇷", cnName: "法国区" },
  SE: { flag: "🇸🇪", cnName: "瑞典区" },
  MX: { flag: "🇲🇽", cnName: "墨西哥区" },
  CN: { flag: "🇨🇳", cnName: "中国区" },
};

// 【功能】根据服务编码与套餐类型判定商品所属的四大视觉分类块
export function resolveWholesaleCategoryKey(
  serviceCode: ServiceCode,
  planType?: string
): WholesaleCategoryKey {
  const pt = (planType || "").toLowerCase();
  if (serviceCode === "chatgpt") {
    if (pt.startsWith("gpt-credits-")) {
      return "chatgpt-credits";
    }
    return "chatgpt-sub";
  }
  if (serviceCode === "grok") {
    return "grok-sub";
  }
  return "google-sub";
}

// 【功能】获取指定分类块的视觉配置元数据
export function getWholesaleCategoryMeta(
  key: WholesaleCategoryKey
): WholesaleCategoryMeta {
  return (
    WHOLESALE_CATEGORIES.find((c) => c.key === key) ?? WHOLESALE_CATEGORIES[0]
  );
}

// 【功能】返回地区代码对应的国旗符号与中文区服名称
export function getRegionDisplayMeta(regionCode: string): {
  flag: string;
  cnName: string;
  code: string;
} {
  const code = (regionCode || "US").trim().toUpperCase();
  const hit = REGION_META_MAP[code];
  return {
    code,
    flag: hit?.flag ?? "🌐",
    cnName: hit?.cnName ?? `${code} 区`,
  };
}

// 【功能】渲染官方模型与平台品牌圆角图标（自动区分 OpenAI 普通版、Pro 尊享金标、点数包、Grok 与 Gemini 彩标）
export function WholesaleBrandLogo({
  serviceCode,
  planType,
  size = "md",
  className,
}: {
  serviceCode: ServiceCode;
  planType?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const pt = (planType || "").toLowerCase();
  const isPro = pt.startsWith("gpt-pro-");
  const isCredits = pt.startsWith("gpt-credits-");

  const boxClass =
    size === "xs"
      ? "h-6 w-6 rounded-md"
      : size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
      ? "h-12 w-12 rounded-2xl"
      : "h-10 w-10 rounded-xl";

  const imgClass =
    size === "xs"
      ? "h-3.5 w-3.5"
      : size === "sm"
      ? "h-4.5 w-4.5"
      : size === "lg"
      ? "h-6.5 w-6.5"
      : "h-5.5 w-5.5";

  if (serviceCode === "chatgpt") {
    const bg = isPro
      ? "linear-gradient(145deg, #1e293b 0%, #0f172a 100%)"
      : isCredits
      ? "linear-gradient(145deg, #6366f1 0%, #4338ca 100%)"
      : "linear-gradient(145deg, #10a37f 0%, #0b7a5e 100%)";
    return (
      <div
        style={{ background: bg }}
        className={cx(
          "inline-flex shrink-0 items-center justify-center shadow-xs",
          isPro
            ? "ring-1 ring-amber-400/50"
            : "ring-1 ring-black/8",
          boxClass,
          className
        )}
      >
        <img
          src={
            isPro
              ? "/brand/models/openai-gold.svg"
              : "/brand/models/openai-white.svg"
          }
          alt="OpenAI"
          className={cx("select-none", imgClass)}
          draggable={false}
        />
      </div>
    );
  }

  if (serviceCode === "grok") {
    return (
      <div
        style={{
          background: "linear-gradient(145deg, #273449 0%, #0f172a 100%)",
        }}
        className={cx(
          "inline-flex shrink-0 items-center justify-center shadow-xs ring-1 ring-slate-700/40",
          boxClass,
          className
        )}
      >
        <img
          src="/brand/models/grok-white.svg"
          alt="xAI Grok"
          className={cx("select-none", imgClass)}
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div
      className={cx(
        "inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-white to-sky-50 shadow-xs ring-1 ring-sky-200/90",
        boxClass,
        className
      )}
    >
      <img
        src="/brand/models/gemini-color.svg"
        alt="Google Gemini"
        className={cx("select-none", imgClass)}
        draggable={false}
      />
    </div>
  );
}

export interface ProductGroupBucket<TSku> {
  productId: number;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  billingCycle: string;
  minWholesaleCny: number;
  minRetailCny: number;
  skus: TSku[];
}

export interface CategoryBlockBucket<TSku> {
  meta: WholesaleCategoryMeta;
  products: Array<ProductGroupBucket<TSku>>;
  totalSkus: number;
}

// 【功能】将扁平的地区 SKU 列表按“四大品牌分类块 -> 商品型号卡片 -> 地区规格”三级结构聚合
export function groupSkusIntoCategoryBlocks<
  TSku extends {
    skuId: number;
    productId: number;
    serviceCode: ServiceCode;
    planType: string;
    planName: string;
    billingCycle: string;
    wholesalePriceCny: number;
    retailPriceCny: number;
  }
>(skus: TSku[]): Array<CategoryBlockBucket<TSku>> {
  const byCat = new Map<WholesaleCategoryKey, Map<number, ProductGroupBucket<TSku>>>();

  for (const cat of WHOLESALE_CATEGORIES) {
    byCat.set(cat.key, new Map());
  }

  for (const sku of skus) {
    const catKey = resolveWholesaleCategoryKey(sku.serviceCode, sku.planType);
    const prodMap = byCat.get(catKey)!;
    let prod = prodMap.get(sku.productId);
    if (!prod) {
      prod = {
        productId: sku.productId,
        serviceCode: sku.serviceCode,
        planType: sku.planType,
        planName: sku.planName,
        billingCycle: sku.billingCycle,
        minWholesaleCny: sku.wholesalePriceCny,
        minRetailCny: sku.retailPriceCny,
        skus: [],
      };
      prodMap.set(sku.productId, prod);
    }
    prod.skus.push(sku);
    if (sku.wholesalePriceCny < prod.minWholesaleCny) {
      prod.minWholesaleCny = sku.wholesalePriceCny;
    }
    if (sku.retailPriceCny < prod.minRetailCny) {
      prod.minRetailCny = sku.retailPriceCny;
    }
  }

  const blocks: Array<CategoryBlockBucket<TSku>> = [];
  for (const cat of WHOLESALE_CATEGORIES) {
    const prodMap = byCat.get(cat.key)!;
    const products = Array.from(prodMap.values()).map((p) => ({
      ...p,
      skus: [...p.skus].sort((a, b) => a.wholesalePriceCny - b.wholesalePriceCny),
    }));
    if (products.length > 0) {
      const totalSkus = products.reduce((sum, p) => sum + p.skus.length, 0);
      blocks.push({
        meta: cat,
        products,
        totalSkus,
      });
    }
  }

  return blocks;
}
