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
  // ChatGPT 订阅套餐
  {
    type: "gpt-go",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "GO",
    basePriceCny: 36,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 36, refUsd: 4.19 },
      { code: "EG", label: "EG", priceCny: 32, refUsd: 3.58 },
      { code: "ID", label: "ID", priceCny: 35, refUsd: 4.1 },
      { code: "FR", label: "FR", priceCny: 59, refUsd: 7.2 },
    ],
  },
  {
    type: "gpt-plus",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus",
    basePriceCny: 138,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 138, refUsd: 16.99 },
      { code: "JP", label: "JP", priceCny: 148, refUsd: 18.9 },
      { code: "US", label: "US", priceCny: 158, refUsd: 20.0 },
      { code: "EG", label: "EG", priceCny: 142, refUsd: 17.5 },
    ],
  },
  {
    type: "chatgptplusplan-50pct-off",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus 半价",
    badge: "限时",
    basePriceCny: 79,
    regions: [
      { code: "US", label: "US", default: true, priceCny: 79, refUsd: 10.0 },
      { code: "PH", label: "PH", priceCny: 75, refUsd: 8.5 },
    ],
  },
  {
    type: "gpt-pro-100",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 100",
    basePriceCny: 699,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 699, refUsd: 86.0 },
      { code: "US", label: "US", priceCny: 769, refUsd: 100.0 },
    ],
  },
  {
    type: "gpt-pro-200",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 200",
    basePriceCny: 1088,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 1088, refUsd: 139.33 },
      { code: "JP", label: "JP", priceCny: 1299, refUsd: 168.78 },
      { code: "US", label: "US", priceCny: 1520, refUsd: 200.0 },
      { code: "CL", label: "CL", priceCny: 1340, refUsd: 174.02 },
      { code: "EG", label: "EG", priceCny: 1260, refUsd: 163.65 },
      { code: "FR", label: "FR", priceCny: 1560 },
      { code: "SE", label: "SE", priceCny: 1550 },
      { code: "MX", label: "MX", priceCny: 1420 },
    ],
  },
  {
    type: "gpt-pro-500",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 500",
    basePriceCny: 2680,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 2680, refUsd: 348.0 },
      { code: "US", label: "US", priceCny: 3680, refUsd: 500.0 },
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
    basePriceCny: 218,
    regions: [
      { code: "US", label: "US", default: true, priceCny: 218, refUsd: 30.0 },
      { code: "PH", label: "PH", priceCny: 198, refUsd: 26.5 },
    ],
  },
  {
    type: "chatgptteamplan-year",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Team 年付",
    billingCycle: "年付",
    subBadge: "自选 1-200 席",
    requiresSeatQuantity: true,
    minSeats: 1,
    maxSeats: 200,
    basePriceCny: 2180,
    regions: [
      { code: "US", label: "US", default: true, priceCny: 2180, refUsd: 300.0 },
      { code: "PH", label: "PH", priceCny: 1980, refUsd: 268.0 },
    ],
  },

  // ChatGPT 额度购买
  {
    type: "gpt-credits-250",
    serviceCode: "chatgpt",
    category: "credits",
    name: "250 点数包",
    billingCycle: "一次性",
    basePriceCny: 78,
    regions: [{ code: "US", label: "US", default: true, priceCny: 78, refUsd: 10.0 }],
  },
  {
    type: "gpt-credits-500",
    serviceCode: "chatgpt",
    category: "credits",
    name: "500 点数包",
    billingCycle: "一次性",
    basePriceCny: 148,
    regions: [{ code: "US", label: "US", default: true, priceCny: 148, refUsd: 20.0 }],
  },
  {
    type: "gpt-credits-1000",
    serviceCode: "chatgpt",
    category: "credits",
    name: "1000 点数包",
    billingCycle: "一次性",
    basePriceCny: 288,
    regions: [{ code: "US", label: "US", default: true, priceCny: 288, refUsd: 40.0 }],
  },
  {
    type: "gpt-credits-2500",
    serviceCode: "chatgpt",
    category: "credits",
    name: "2500 点数包",
    billingCycle: "一次性",
    basePriceCny: 698,
    regions: [{ code: "US", label: "US", default: true, priceCny: 698, refUsd: 95.0 }],
  },

  // Grok 套餐
  {
    type: "grok-plus-yearly",
    serviceCode: "grok",
    category: "subscription",
    name: "Plus 年付",
    billingCycle: "年付",
    basePriceCny: 598,
    regions: [{ code: "US", label: "US", default: true, priceCny: 598 }],
  },
  {
    type: "grok-plus-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Plus 月付",
    billingCycle: "月付",
    basePriceCny: 68,
    regions: [{ code: "US", label: "US", default: true, priceCny: 68 }],
  },
  {
    type: "grok-premium-yearly",
    serviceCode: "grok",
    category: "subscription",
    name: "Premium 年付",
    billingCycle: "年付",
    basePriceCny: 1280,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1280 }],
  },
  {
    type: "grok-premium-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Premium 月付",
    billingCycle: "月付",
    basePriceCny: 128,
    regions: [{ code: "US", label: "US", default: true, priceCny: 128 }],
  },
  {
    type: "grok-super-yearly",
    serviceCode: "grok",
    category: "subscription",
    name: "Super 年付",
    billingCycle: "年付",
    basePriceCny: 2280,
    regions: [{ code: "US", label: "US", default: true, priceCny: 2280 }],
  },
  {
    type: "grok-super-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Super 月付",
    billingCycle: "月付",
    basePriceCny: 228,
    regions: [{ code: "US", label: "US", default: true, priceCny: 228 }],
  },
  {
    type: "grok-ultra-yearly",
    serviceCode: "grok",
    category: "subscription",
    name: "Ultra 年付",
    billingCycle: "年付",
    basePriceCny: 18800,
    regions: [{ code: "US", label: "US", default: true, priceCny: 18800 }],
  },
  {
    type: "grok-ultra-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Ultra 月付",
    billingCycle: "月付",
    basePriceCny: 1880,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1880 }],
  },

  // Google One / Gemini 套餐
  {
    type: "google-one-plus-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Plus 月付",
    billingCycle: "月付",
    basePriceCny: 68,
    regions: [{ code: "US", label: "US", default: true, priceCny: 68 }],
  },
  {
    type: "google-one-plus-yearly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Plus 年付",
    billingCycle: "年付",
    basePriceCny: 680,
    regions: [{ code: "US", label: "US", default: true, priceCny: 680 }],
  },
  {
    type: "google-one-ai-pro-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Pro 月付",
    billingCycle: "月付",
    basePriceCny: 158,
    regions: [{ code: "US", label: "US", default: true, priceCny: 158 }],
  },
  {
    type: "google-one-ai-pro-yearly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Pro 年付",
    billingCycle: "年付",
    basePriceCny: 1580,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1580 }],
  },
  {
    type: "google-one-ultra-20tb-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 20TB 月付",
    billingCycle: "月付",
    basePriceCny: 1680,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1680 }],
  },
  {
    type: "google-one-ultra-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 月付",
    billingCycle: "月付",
    basePriceCny: 1880,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1880 }],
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
