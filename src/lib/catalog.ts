import {
  PlanItem,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

export const GOOGLE_EXTENSION_DOWNLOAD_URL =
  "https://file.orbitcard.cc/extensions/google-cookie.zip";

export const SERVICE_META: Record<
  ServiceCode,
  {
    label: string;
    credentialTitle: string;
    credentialBarLabel: string;
    credentialPlaceholder: string;
    guideTitle: string;
    guideSteps: string[];
    supportsJsonFormat: boolean;
    showExtensionDownload?: boolean;
    quickLinkUrl?: string;
    quickLinkLabel?: string;
  }
> = {
  chatgpt: {
    label: "ChatGPT",
    credentialTitle: "目标账号 Session JSON",
    credentialBarLabel: "Session JSON",
    credentialPlaceholder: "粘贴目标账号授权资料 JSON（包含 user / accessToken 等字段）",
    guideTitle: "如何获取 Session JSON？",
    guideSteps: [
      "在浏览器登录目标 ChatGPT 账号（chatgpt.com）。",
      "在当前浏览器新标签页访问 https://chatgpt.com/api/auth/session。",
      "全选并复制页面返回的完整 JSON 文本，粘贴到上方输入框即可。",
    ],
    supportsJsonFormat: true,
    quickLinkUrl: "https://chatgpt.com/api/auth/session",
    quickLinkLabel: "一键跳转获取",
  },
  grok: {
    label: "Grok",
    credentialTitle: "目标账号凭据",
    credentialBarLabel: "Session JSON",
    credentialPlaceholder: "粘贴 Grok sso / sso-rw Cookie 或凭据 JSON",
    guideTitle: "如何获取 Grok 凭据？",
    guideSteps: [
      "在浏览器登录目标 Grok 账号（grok.com）。",
      "打开开发者工具（F12）→ Application → Cookies → grok.com。",
      "复制 sso / sso-rw 字段值，或使用导出工具导出凭据 JSON 粘贴到上方。",
    ],
    supportsJsonFormat: false,
    quickLinkUrl: "https://grok.com",
    quickLinkLabel: "打开 Grok",
  },
  "google-one": {
    label: "Google One",
    credentialTitle: "目标账号 Google Cookie JSON",
    credentialBarLabel: "Google Cookie JSON",
    credentialPlaceholder: "粘贴浏览器扩展导出的完整 Google Cookie JSON（含 email 与 cookies）",
    guideTitle: "如何获取 Google Cookie JSON？",
    guideSteps: [
      "点击上方「下载扩展程序」获取官方导出插件（google-cookie.zip）并解压安装。",
      "在浏览器登录需要开通会员的 Google 账号。",
      "点击扩展图标一键导出完整 JSON（含 email 与 6 项核心 Cookie），粘贴到上方。",
    ],
    supportsJsonFormat: true,
    showExtensionDownload: true,
  },
};

export const CATALOG_PLANS: PlanItem[] = [
  // ChatGPT 订阅套餐（按上游实时美元价 + $0.15 服务费 × 6.63 汇率，统一约 10% 净利定价）
  {
    type: "gpt-go",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "GO",
    basePriceCny: 35,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 35, refUsd: 4.2 },
      { code: "EG", label: "EG", priceCny: 31, refUsd: 3.59 },
      { code: "ID", label: "ID", priceCny: 35, refUsd: 4.1 },
      { code: "FR", label: "FR", priceCny: 55, refUsd: 7.2 },
    ],
  },
  {
    type: "gpt-plus",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus",
    basePriceCny: 114,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 114, refUsd: 15.35 },
      { code: "EG", label: "EG", priceCny: 122, refUsd: 16.3 },
      { code: "CL", label: "CL", priceCny: 124, refUsd: 16.63 },
      { code: "JP", label: "JP", priceCny: 126, refUsd: 16.87 },
      { code: "US", label: "US", priceCny: 149, refUsd: 20.0 },
      { code: "FR", label: "FR", priceCny: 153, refUsd: 20.59 },
    ],
  },
  {
    type: "chatgptplusplan-50pct-off",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus 半价",
    badge: "限时",
    basePriceCny: 58,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 58, refUsd: 7.68 },
    ],
  },
  {
    type: "gpt-pro-5x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 100",
    basePriceCny: 668,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 668, refUsd: 90.56 },
      { code: "CL", label: "CL", priceCny: 631, refUsd: 85.5 },
      { code: "SE", label: "SE", priceCny: 632, refUsd: 85.65 },
      { code: "MX", label: "MX", priceCny: 633, refUsd: 85.82 },
      { code: "EG", label: "EG", priceCny: 649, refUsd: 88.0 },
      { code: "JP", label: "JP", priceCny: 697, refUsd: 94.56 },
      { code: "US", label: "US", priceCny: 738, refUsd: 100.0 },
    ],
  },
  {
    type: "gpt-pro-20x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 200",
    basePriceCny: 1027,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 1027, refUsd: 139.4 },
      { code: "EG", label: "EG", priceCny: 1206, refUsd: 163.65 },
      { code: "JP", label: "JP", priceCny: 1244, refUsd: 168.86 },
      { code: "CL", label: "CL", priceCny: 1282, refUsd: 174.02 },
      { code: "US", label: "US", priceCny: 1473, refUsd: 200.0 },
    ],
  },
  {
    type: "gpt-pro-25x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 500",
    basePriceCny: 3340,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 3340, refUsd: 453.59 },
      { code: "CL", label: "CL", priceCny: 3124, refUsd: 424.24 },
      { code: "SE", label: "SE", priceCny: 3144, refUsd: 426.98 },
      { code: "MX", label: "MX", priceCny: 3146, refUsd: 427.27 },
      { code: "EG", label: "EG", priceCny: 3268, refUsd: 443.91 },
      { code: "US", label: "US", priceCny: 3681, refUsd: 500.0 },
    ],
  },
  {
    type: "chatgptteamplan-month",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Team 月付",
    billingCycle: "月付",
    subBadge: "自选 1-200 席",
    requiresSeatQuantity: true,
    minSeats: 1,
    maxSeats: 200,
    basePriceCny: 197,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 197, refUsd: 26.5 },
      { code: "US", label: "US", priceCny: 222, refUsd: 30.0 },
    ],
  },

  // ChatGPT 额度购买
  {
    type: "gpt-credits-250",
    serviceCode: "chatgpt",
    category: "credits",
    name: "250 点数包",
    billingCycle: "一次性",
    basePriceCny: 75,
    regions: [{ code: "US", label: "US", default: true, priceCny: 75, refUsd: 10.0 }],
  },
  {
    type: "gpt-credits-500",
    serviceCode: "chatgpt",
    category: "credits",
    name: "500 点数包",
    billingCycle: "一次性",
    basePriceCny: 149,
    regions: [{ code: "US", label: "US", default: true, priceCny: 149, refUsd: 20.0 }],
  },
  {
    type: "gpt-credits-1000",
    serviceCode: "chatgpt",
    category: "credits",
    name: "1000 点数包",
    billingCycle: "一次性",
    basePriceCny: 296,
    regions: [{ code: "US", label: "US", default: true, priceCny: 296, refUsd: 40.0 }],
  },
  {
    type: "gpt-credits-2500",
    serviceCode: "chatgpt",
    category: "credits",
    name: "2500 点数包",
    billingCycle: "一次性",
    basePriceCny: 701,
    regions: [{ code: "US", label: "US", default: true, priceCny: 701, refUsd: 95.0 }],
  },

  // Grok 套餐
  {
    type: "grok-plus-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Plus 月付",
    billingCycle: "月付",
    basePriceCny: 60,
    regions: [{ code: "US", label: "US", default: true, priceCny: 60, refUsd: 8.0 }],
  },
  {
    type: "grok-premium-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Premium 月付",
    billingCycle: "月付",
    basePriceCny: 118,
    regions: [{ code: "US", label: "US", default: true, priceCny: 118, refUsd: 16.0 }],
  },
  {
    type: "grok-super-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Super 月付",
    billingCycle: "月付",
    basePriceCny: 221,
    regions: [{ code: "US", label: "US", default: true, priceCny: 221, refUsd: 30.0 }],
  },
  {
    type: "grok-ultra-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Ultra 月付",
    billingCycle: "月付",
    basePriceCny: 1840,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1840, refUsd: 250.0 }],
  },

  // Google One / Gemini 套餐（与 Orbitcard 上游 plan_type 精确对齐）
  {
    type: "google-one-ai-plus-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Plus 月付",
    billingCycle: "月付",
    basePriceCny: 59,
    regions: [{ code: "US", label: "US", default: true, priceCny: 59, refUsd: 7.99 }],
  },
  {
    type: "google-one-ai-pro-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Pro 月付",
    billingCycle: "月付",
    basePriceCny: 148,
    regions: [{ code: "US", label: "US", default: true, priceCny: 148, refUsd: 19.99 }],
  },
  {
    type: "google-one-ai-ultra-20tb-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 5x 月付",
    billingCycle: "月付",
    basePriceCny: 1620,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1620, refUsd: 220.0 }],
  },
  {
    type: "google-one-ai-ultra-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 20x 月付",
    billingCycle: "月付",
    basePriceCny: 1840,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1840, refUsd: 249.99 }],
  },
];

export const INITIAL_ORDERS: SubscriptionOrder[] = [
  {
    orderNo: "OP-20261221-8841",
    serviceCode: "chatgpt",
    planType: "gpt-plus",
    planName: "ChatGPT Plus",
    paymentRegion: "PH",
    amountCny: 138,
    paymentMethod: "direct",
    status: "succeeded",
    subscriptionSucceeded: true,
    subscriptionCancelled: true,
    targetEmail: "alex.chen@example.com",
    createdAt: "2026-12-21 21:14:08",
    updatedAt: "2026-12-21 21:14:52",
  },
  {
    orderNo: "OP-20261221-8792",
    serviceCode: "google-one",
    planType: "google-one-ai-pro-monthly",
    planName: "Google One Pro 月付",
    paymentRegion: "US",
    amountCny: 158,
    paymentMethod: "direct",
    status: "failed",
    subscriptionSucceeded: false,
    subscriptionCancelled: null,
    targetEmail: "demo.user@gmail.com",
    failureMessage: "Google Cookie 核心字段已过期，请联系客服退款或重新提交凭证",
    createdAt: "2026-12-21 18:02:19",
    updatedAt: "2026-12-21 18:03:01",
  },
];
