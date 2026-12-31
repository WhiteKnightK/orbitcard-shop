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
      "在浏览器登录目标 Grok 账号（grok.com），并确保停留在 grok.com 标签页内。",
      "Windows 按 F12，Mac 在页面空白处双指点右键 → 选择「检查」（或按 ⌥+⌘+I），顶部点击 Application（应用）→ 左侧 Cookies → https://grok.com。",
      "在右侧列表找到名称为 sso 的那一行，双击复制其 Value（值）粘贴到输入框即可。",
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
  {
    type: "gpt-plus",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus",
    badge: "热门",
    billingCycle: "月付",
    basePriceCny: 108,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 108, refUsd: 15.32 },
      { code: "EG", label: "EG", priceCny: 119, refUsd: 16.45 },
      { code: "CL", label: "CL", priceCny: 120, refUsd: 16.55 },
      { code: "JP", label: "JP", priceCny: 122, refUsd: 16.84 },
      { code: "US", label: "US", priceCny: 145, refUsd: 20.0 },
      { code: "FR", label: "FR", priceCny: 149, refUsd: 20.59 },
    ],
  },
  {
    type: "gpt-go",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "GO",
    billingCycle: "月付",
    basePriceCny: 34,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 34, refUsd: 4.19 },
      { code: "EG", label: "EG", priceCny: 30, refUsd: 3.62 },
      { code: "ID", label: "ID", priceCny: 34, refUsd: 4.1 },
      { code: "FR", label: "FR", priceCny: 56, refUsd: 7.2 },
    ],
  },
  {
    type: "chatgptplusplan-50pct-off",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Plus 半价",
    badge: "需资格",
    billingCycle: "月付",
    basePriceCny: 59,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 59, refUsd: 7.66 },
    ],
  },
  {
    type: "gpt-pro-5x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 100",
    billingCycle: "月付",
    basePriceCny: 652,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 652, refUsd: 90.3 },
      { code: "CL", label: "CL", priceCny: 612, refUsd: 84.59 },
      { code: "SE", label: "SE", priceCny: 618, refUsd: 85.47 },
      { code: "MX", label: "MX", priceCny: 620, refUsd: 85.82 },
      { code: "EG", label: "EG", priceCny: 645, refUsd: 89.16 },
      { code: "JP", label: "JP", priceCny: 682, refUsd: 94.4 },
      { code: "US", label: "US", priceCny: 725, refUsd: 100.0 },
    ],
  },
  {
    type: "gpt-pro-20x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 200",
    billingCycle: "月付",
    basePriceCny: 1008,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 1008, refUsd: 139.0 },
      { code: "EG", label: "EG", priceCny: 1185, refUsd: 163.65 },
      { code: "CL", label: "CL", priceCny: 1205, refUsd: 166.36 },
      { code: "JP", label: "JP", priceCny: 1220, refUsd: 168.58 },
      { code: "US", label: "US", priceCny: 1445, refUsd: 200.0 },
    ],
  },
  {
    type: "gpt-pro-25x",
    serviceCode: "chatgpt",
    category: "subscription",
    name: "Pro 500",
    billingCycle: "月付",
    basePriceCny: 3278,
    regions: [
      { code: "PH", label: "PH", default: true, priceCny: 3278, refUsd: 453.33 },
      { code: "CL", label: "CL", priceCny: 3035, refUsd: 419.72 },
      { code: "SE", label: "SE", priceCny: 3088, refUsd: 426.98 },
      { code: "MX", label: "MX", priceCny: 3090, refUsd: 427.27 },
      { code: "EG", label: "EG", priceCny: 3210, refUsd: 443.91 },
      { code: "US", label: "US", priceCny: 3615, refUsd: 500.0 },
    ],
  },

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
    basePriceCny: 145,
    regions: [{ code: "US", label: "US", default: true, priceCny: 145, refUsd: 20.0 }],
  },
  {
    type: "gpt-credits-1000",
    serviceCode: "chatgpt",
    category: "credits",
    name: "1000 点数包",
    billingCycle: "一次性",
    basePriceCny: 289,
    regions: [{ code: "US", label: "US", default: true, priceCny: 289, refUsd: 40.0 }],
  },
  {
    type: "gpt-credits-2500",
    serviceCode: "chatgpt",
    category: "credits",
    name: "2500 点数包",
    billingCycle: "一次性",
    basePriceCny: 688,
    regions: [{ code: "US", label: "US", default: true, priceCny: 688, refUsd: 95.0 }],
  },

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
    basePriceCny: 117,
    regions: [{ code: "US", label: "US", default: true, priceCny: 117, refUsd: 16.0 }],
  },
  {
    type: "grok-super-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Super 月付",
    billingCycle: "月付",
    basePriceCny: 218,
    regions: [{ code: "US", label: "US", default: true, priceCny: 218, refUsd: 30.0 }],
  },
  {
    type: "grok-ultra-monthly",
    serviceCode: "grok",
    category: "subscription",
    name: "Ultra 月付",
    billingCycle: "月付",
    basePriceCny: 1810,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1810, refUsd: 250.0 }],
  },

  {
    type: "google-one-ai-plus-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Plus 月付",
    billingCycle: "月付",
    basePriceCny: 60,
    regions: [{ code: "US", label: "US", default: true, priceCny: 60, refUsd: 7.99 }],
  },
  {
    type: "google-one-ai-pro-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Pro 月付",
    billingCycle: "月付",
    basePriceCny: 145,
    regions: [{ code: "US", label: "US", default: true, priceCny: 145, refUsd: 19.99 }],
  },
  {
    type: "google-one-ai-ultra-20tb-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 5x 月付",
    billingCycle: "月付",
    basePriceCny: 1595,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1595, refUsd: 220.0 }],
  },
  {
    type: "google-one-ai-ultra-monthly",
    serviceCode: "google-one",
    category: "subscription",
    name: "Ultra 20x 月付",
    billingCycle: "月付",
    basePriceCny: 1810,
    regions: [{ code: "US", label: "US", default: true, priceCny: 1810, refUsd: 249.99 }],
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
