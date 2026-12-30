"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Wallet,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import {
  GOOGLE_EXTENSION_DOWNLOAD_URL,
  SERVICE_META,
} from "@/lib/catalog";
import {
  PlanItem,
  RegionOption,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

interface PaymentSessionInfo {
  provider: string;
  mode: "hook_placeholder" | "epay_redirect";
  orderNo: string;
  amountCny: number;
  enabledChannels?: Array<"alipay" | "wxpay">;
  alipayUrl?: string;
  wxpayUrl?: string;
  allowMockPayment: boolean;
  webhookEndpoint: string;
  note: string;
}

interface VerifiedRedeemInfo {
  code: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  priceCny: number;
}

interface SubscribeWorkbenchProps {
  plans: PlanItem[];
  apiMode: "live" | "demo" | "fallback";
  redeemModalTrigger?: number;
  epayConfigured?: boolean;
  epayChannels?: Array<"alipay" | "wxpay">;
  cryptoConfigured?: boolean;
  siteAllowMockPayment?: boolean;
  onGoOrders: () => void;
  onCreateOrder: (payload: {
    plan: PlanItem;
    region: RegionOption;
    totalPriceCny: number;
    seatQuantity?: number;
    seatConfiguration?: string;
    credentialRaw?: string;
  }) => Promise<SubscriptionOrder | null>;
  onActivateOrder: (
    orderNo: string,
    credentialRaw: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRedeemCode: (payload: {
    code: string;
    credentialRaw: string;
    paymentRegion?: string;
  }) => Promise<SubscriptionOrder | null>;
  onTrackPlanView?: (plan: PlanItem, regionCode?: string) => void;
  activeOrder: SubscriptionOrder | null;
  paymentSession?: PaymentSessionInfo | null;
  submittingOrder: boolean;
  payingOrder: boolean;
  onDismissActiveOrder: () => void;
  onCancelOrder?: (orderNo: string) => Promise<void>;
  cancellingOrderNo?: string | null;
  onConfirmPayment: (orderNo: string) => Promise<void>;
  onCompleteCaptcha: (orderNo: string, url: string) => Promise<void>;
}

type ShopCategoryId =
  | "all"
  | "chatgpt-sub"
  | "grok-sub"
  | "google-sub"
  | "chatgpt-credits";

interface CategorySectionMeta {
  id: Exclude<ShopCategoryId, "all">;
  tabLabel: string;
  title: string;
  brand: string;
  subtitle: string;
  match: (plan: PlanItem) => boolean;
}

const SHOP_CATEGORIES: CategorySectionMeta[] = [
  {
    id: "chatgpt-sub",
    tabLabel: "ChatGPT 会员",
    title: "ChatGPT 官方会员直充",
    brand: "OpenAI",
    subtitle: "独立正规卡段直付官网 · 不限账号原注册地 · 免密码 30 秒自动开通",
    match: (p) =>
      p.serviceCode === "chatgpt" &&
      p.category === "subscription" &&
      !p.type.includes("team"),
  },
  {
    id: "grok-sub",
    tabLabel: "Grok 会员",
    title: "xAI Grok 官方会员直充",
    brand: "xAI",
    subtitle: "Grok 高级推理与 DeepSearch 实时联网权益 · 自动发卡直充",
    match: (p) => p.serviceCode === "grok",
  },
  {
    id: "google-sub",
    tabLabel: "Gemini / Google",
    title: "Gemini / Google One 官方会员",
    brand: "Google",
    subtitle: "Gemini Advanced Pro / Ultra 旗舰模型 + Google One 云端空间",
    match: (p) => p.serviceCode === "google-one",
  },
  {
    id: "chatgpt-credits",
    tabLabel: "ChatGPT 点数包",
    title: "ChatGPT 官方额度点数包",
    brand: "OpenAI Credits",
    subtitle: "一次性补充官方账号点数额度 · 即充即到账",
    match: (p) => p.serviceCode === "chatgpt" && p.category === "credits",
  },
];

const REGION_CN_LABELS: Record<string, string> = {
  PH: "菲律宾特惠区",
  EG: "埃及特惠区",
  ID: "印尼特惠区",
  CL: "智利特惠区",
  SE: "瑞典区",
  MX: "墨西哥区",
  JP: "日本区",
  US: "美国原价区",
  FR: "法国区",
};

const PLAN_CARD_COPY: Record<
  string,
  {
    displayTitle: string;
    summary: string;
    tag?: string;
    officialUsd?: string;
  }
> = {
  "gpt-plus": {
    displayTitle: "ChatGPT Plus 会员月卡",
    summary: "GPT-5 / o3 全系旗舰模型畅享 · 全球任意账号免密码直充",
    tag: "主推爆款",
    officialUsd: "$20/月",
  },
  "gpt-go": {
    displayTitle: "ChatGPT GO 轻量月卡",
    summary: "官方轻量订阅入门首选 · 日常对话高性价比秒开",
    tag: "低价入门",
    officialUsd: "$5/月",
  },
  "chatgptplusplan-50pct-off": {
    displayTitle: "ChatGPT Plus 半价特惠月卡",
    summary: "限登录官网已弹出 50% Off 半价横幅的目标账号专享",
    tag: "需有半价资格",
    officialUsd: "$10/月",
  },
  "gpt-pro-5x": {
    displayTitle: "ChatGPT Pro 100 会员月卡",
    summary: "5 倍 Pro 算力配额 · 独立新卡一卡一付零关联风控",
    tag: "一卡一付",
    officialUsd: "$100/月",
  },
  "gpt-pro-20x": {
    displayTitle: "ChatGPT Pro 200 会员月卡",
    summary: "20 倍满血 Pro 深度研究算力 · 独立新卡一卡一付",
    tag: "一卡一付",
    officialUsd: "$200/月",
  },
  "gpt-pro-25x": {
    displayTitle: "ChatGPT Pro 500 尊享月卡",
    summary: "25 倍顶配科研级算力上限 · 独立新卡一卡一付专属保障",
    tag: "一卡一付",
    officialUsd: "$500/月",
  },
  "gpt-credits-250": {
    displayTitle: "ChatGPT 250 官方点数包",
    summary: "一次性补充 250 官方账号点数 · 自动直充秒到",
    officialUsd: "$10",
  },
  "gpt-credits-500": {
    displayTitle: "ChatGPT 500 官方点数包",
    summary: "一次性补充 500 官方账号点数 · 自动直充秒到",
    officialUsd: "$20",
  },
  "gpt-credits-1000": {
    displayTitle: "ChatGPT 1000 官方点数包",
    summary: "一次性补充 1000 官方账号点数 · 自动直充秒到",
    officialUsd: "$40",
  },
  "gpt-credits-2500": {
    displayTitle: "ChatGPT 2500 官方点数包",
    summary: "一次性补充 2500 官方账号点数 · 自动直充秒到",
    officialUsd: "$95",
  },
  "grok-plus-monthly": {
    displayTitle: "Grok Plus 会员月卡",
    summary: "xAI Grok 高级模型与实时联网搜索权益 · 自动直充",
    officialUsd: "$8/月",
  },
  "grok-premium-monthly": {
    displayTitle: "Grok Premium 会员月卡",
    summary: "更高频对话配额与多模态生成权益 · 自动直充",
    officialUsd: "$16/月",
  },
  "grok-super-monthly": {
    displayTitle: "Grok SuperGrok 会员月卡",
    summary: "SuperGrok 深度思考推理与高优算力通道 · 自动直充",
    tag: "热门",
    officialUsd: "$30/月",
  },
  "grok-ultra-monthly": {
    displayTitle: "Grok Ultra 旗舰月卡",
    summary: "xAI 最高规格旗舰订阅套餐 · 自动直充",
    officialUsd: "$250/月",
  },
  "google-one-ai-plus-monthly": {
    displayTitle: "Google One AI Plus 月卡",
    summary: "Gemini 进阶 AI 模型与 Google 云端存储 · 自动直充",
    officialUsd: "$7.99/月",
  },
  "google-one-ai-pro-monthly": {
    displayTitle: "Google One AI Pro 月卡",
    summary: "Gemini Advanced Pro 旗舰模型 + 2TB 云盘空间",
    tag: "热门",
    officialUsd: "$19.99/月",
  },
  "google-one-ai-ultra-20tb-monthly": {
    displayTitle: "Google AI Ultra 5x 月卡",
    summary: "Google 顶配 AI Ultra 5x 算力与 20TB 云空间",
    officialUsd: "$220/月",
  },
  "google-one-ai-ultra-monthly": {
    displayTitle: "Google AI Ultra 20x 月卡",
    summary: "Google 满血 AI Ultra 20x 旗舰算力与 30TB 云空间",
    officialUsd: "$249.99/月",
  },
};

// 【功能】计算单个商品的最低售价、默认地区与是否存在多档地区差价
function getPlanPriceSummary(plan: PlanItem): {
  minPrice: number;
  hasMultiplePrices: boolean;
  cheapestRegion: RegionOption;
} {
  const regions = plan.regions.length > 0 ? plan.regions : [
    { code: "US", label: "US", default: true, priceCny: plan.basePriceCny },
  ];
  let cheapest = regions[0];
  const distinct = new Set<number>();
  for (const r of regions) {
    distinct.add(r.priceCny);
    if (r.priceCny < cheapest.priceCny) {
      cheapest = r;
    }
  }
  return {
    minPrice: cheapest.priceCny,
    hasMultiplePrices: distinct.size > 1,
    cheapestRegion: cheapest,
  };
}

// 【功能】渲染 Versine 风格分类卡网商品大厅、选规格下单弹窗、卡密核销弹窗与实时履约进度弹窗
export function SubscribeWorkbench({
  plans,
  apiMode,
  redeemModalTrigger = 0,
  epayConfigured = false,
  epayChannels = ["alipay"],
  cryptoConfigured = false,
  siteAllowMockPayment = false,
  onGoOrders,
  onCreateOrder,
  onRedeemCode,
  onTrackPlanView,
  activeOrder,
  paymentSession,
  submittingOrder,
  payingOrder,
  onDismissActiveOrder,
  onCancelOrder,
  cancellingOrderNo,
  onConfirmPayment,
  onCompleteCaptcha,
  onActivateOrder,
}: SubscribeWorkbenchProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<ShopCategoryId>("all");
  const [searchKeyword, setSearchKeyword] = useState<string>("");

  const [buyingPlan, setBuyingPlan] = useState<PlanItem | null>(null);
  const [dynamicRegions, setDynamicRegions] = useState<RegionOption[] | null>(
    null
  );
  const [loadingRegions, setLoadingRegions] = useState<boolean>(false);
  const [selectedRegionCode, setSelectedRegionCode] = useState<string>("PH");

  const [redeemModalOpen, setRedeemModalOpen] = useState<boolean>(false);
  const [redeemInput, setRedeemInput] = useState<string>("");
  const [checkingCode, setCheckingCode] = useState<boolean>(false);
  const [verifiedCode, setVerifiedCode] = useState<VerifiedRedeemInfo | null>(
    null
  );
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: "error" | "ok";
    text: string;
  } | null>(null);
  const [credentialInput, setCredentialInput] = useState<string>("");
  const [feedback, setFeedback] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  const [copiedQuickLink, setCopiedQuickLink] = useState<boolean>(false);
  const [copiedOrderNo, setCopiedOrderNo] = useState<boolean>(false);
  const [copiedMoney, setCopiedMoney] = useState<boolean>(false);
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(false);
  const [epayChannel, setEpayChannel] = useState<
    "alipay" | "wxpay" | "crypto"
  >("alipay");

  const [cryptoSessionCache, setCryptoSessionCache] = useState<
    Record<
      string,
      {
        mode: string;
        depositAddress: string;
        baseAmountUsd: string;
        payAmountUsd: string;
        status: string;
        confirmations: number;
        requiredConfirmations: number;
        detectedNetwork?: string;
        detectedToken?: string;
        txHash?: string;
        explorerUrl?: string;
        qrcodeDataUrl?: string;
        networks: Array<{
          chain_id: number;
          id: string;
          name: string;
        }>;
      }
    >
  >({});
  const [epayQrCache, setEpayQrCache] = useState<
    Record<
      string,
      {
        type: "alipay" | "wxpay";
        money: string;
        qrcodeDataUrl?: string;
        urlscheme?: string;
        mobileWakeupUrl?: string;
        payUrl?: string;
        fixedAmountMatched?: boolean;
      }
    >
  >({});
  const [loadingEpayQr, setLoadingEpayQr] = useState<boolean>(false);
  const [epayQrError, setEpayQrError] = useState<string | null>(null);
  const [epayRetryTick, setEpayRetryTick] = useState<number>(0);

  const [activateCredential, setActivateCredential] = useState<string>("");
  const [activateFeedback, setActivateFeedback] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (redeemModalTrigger > 0) {
      setBuyingPlan(null);
      setRedeemModalOpen(true);
    }
  }, [redeemModalTrigger]);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsMobileDevice(
        /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent)
      );
    }
  }, []);

  const cleanPlans = useMemo(
    () => plans.filter((p) => !p.type.includes("team")),
    [plans]
  );

  const isEpayActive =
    paymentSession?.mode === "epay_redirect" || epayConfigured;

  const availableChannels = useMemo<Array<"alipay" | "wxpay" | "crypto">>(() => {
    const out: Array<"alipay" | "wxpay" | "crypto"> = [];
    if (isEpayActive) {
      const raw =
        paymentSession?.enabledChannels &&
        paymentSession.enabledChannels.length > 0
          ? paymentSession.enabledChannels
          : epayChannels;
      for (const ch of raw) {
        if (!out.includes(ch)) out.push(ch);
      }
    }
    if (cryptoConfigured && !out.includes("crypto")) {
      out.push("crypto");
    }
    return out.length > 0 ? out : ["alipay"];
  }, [
    isEpayActive,
    paymentSession?.enabledChannels,
    epayChannels,
    cryptoConfigured,
  ]);

  const hasAnyPaymentGateway = isEpayActive || cryptoConfigured;

  useEffect(() => {
    if (!availableChannels.includes(epayChannel)) {
      setEpayChannel(availableChannels[0] ?? "alipay");
    }
  }, [availableChannels, epayChannel]);

  useEffect(() => {
    if (!buyingPlan) {
      setDynamicRegions(null);
      return;
    }
    let cancelled = false;
    const fallbackRegions = buyingPlan.regions;
    const initialSummary = getPlanPriceSummary(buyingPlan);
    setDynamicRegions(fallbackRegions);
    setSelectedRegionCode(initialSummary.cheapestRegion.code);
    setLoadingRegions(true);

    fetch("/api/catalog/regions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_type: buyingPlan.type }),
    })
      .then((r) => r.json())
      .then((data: { regions?: RegionOption[] }) => {
        if (cancelled) return;
        const list =
          Array.isArray(data.regions) && data.regions.length > 0
            ? data.regions
            : fallbackRegions;
        setDynamicRegions(list);
        let cheapest = list[0];
        for (const r of list) {
          if (r.priceCny < cheapest.priceCny) cheapest = r;
        }
        if (cheapest) {
          setSelectedRegionCode(cheapest.code);
        }
      })
      .catch(() => {
        if (!cancelled) setDynamicRegions(fallbackRegions);
      })
      .finally(() => {
        if (!cancelled) setLoadingRegions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buyingPlan]);

  const modalRegions = useMemo(() => {
    const list = dynamicRegions ?? buyingPlan?.regions ?? [];
    return [...list].sort((a, b) => a.priceCny - b.priceCny);
  }, [dynamicRegions, buyingPlan]);

  const selectedModalRegion = useMemo(() => {
    return (
      modalRegions.find((r) => r.code === selectedRegionCode) ??
      modalRegions[0] ??
      null
    );
  }, [modalRegions, selectedRegionCode]);

  const currentEpayQrKey = activeOrder
    ? `${activeOrder.orderNo}:${epayChannel}`
    : "";
  const epayQr = currentEpayQrKey ? epayQrCache[currentEpayQrKey] ?? null : null;

  useEffect(() => {
    if (
      !activeOrder ||
      activeOrder.status !== "pending_payment" ||
      !isEpayActive ||
      epayChannel === "crypto"
    ) {
      setEpayQrError(null);
      return;
    }

    const cacheKey = `${activeOrder.orderNo}:${epayChannel}`;
    if (epayQrCache[cacheKey]) {
      setEpayQrError(null);
      setLoadingEpayQr(false);
      return;
    }

    let cancelled = false;
    setLoadingEpayQr(true);
    setEpayQrError(null);

    fetch(`/api/orders/${encodeURIComponent(activeOrder.orderNo)}/epay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: epayChannel }),
    })
      .then(async (r) => {
        const data = (await r.json()) as {
          type?: "alipay" | "wxpay";
          money?: string;
          qrcodeDataUrl?: string;
          urlscheme?: string;
          mobileWakeupUrl?: string;
          payUrl?: string;
          fixedAmountMatched?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (!r.ok || data.error) {
          setEpayQrError(data.error || "当前支付通道暂不可用，请稍后重试");
          return;
        }
        const entry = {
          type: (data.type || epayChannel) as "alipay" | "wxpay",
          money: data.money || activeOrder.amountCny.toFixed(2),
          qrcodeDataUrl: data.qrcodeDataUrl,
          urlscheme: data.urlscheme,
          mobileWakeupUrl: data.mobileWakeupUrl,
          payUrl: data.payUrl,
          fixedAmountMatched: data.fixedAmountMatched,
        };
        setEpayQrCache((prev) => ({ ...prev, [cacheKey]: entry }));
      })
      .catch(() => {
        if (!cancelled) {
          setEpayQrError("网络异常，未能获取收款二维码");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingEpayQr(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeOrder?.orderNo,
    activeOrder?.status,
    isEpayActive,
    epayChannel,
    epayQrCache,
    epayRetryTick,
  ]);

  const currentCryptoSession = activeOrder
    ? cryptoSessionCache[activeOrder.orderNo] ?? null
    : null;
  const hasCurrentCryptoCache = Boolean(
    activeOrder && cryptoSessionCache[activeOrder.orderNo]
  );

  useEffect(() => {
    if (
      !activeOrder ||
      activeOrder.status !== "pending_payment" ||
      !cryptoConfigured ||
      epayChannel !== "crypto"
    ) {
      return;
    }

    let cancelled = false;
    const orderNo = activeOrder.orderNo;

    const loadCrypto = async (isInitial: boolean) => {
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderNo)}/crypto`,
          {
            method: isInitial ? "POST" : "GET",
            headers: isInitial
              ? { "Content-Type": "application/json" }
              : undefined,
            body: isInitial ? JSON.stringify({}) : undefined,
            cache: "no-store",
          }
        );
        const data = (await res.json()) as {
          mode?: string;
          depositAddress?: string;
          baseAmountUsd?: string;
          payAmountUsd?: string;
          status?: string;
          confirmations?: number;
          requiredConfirmations?: number;
          detectedNetwork?: string;
          detectedToken?: string;
          txHash?: string;
          explorerUrl?: string;
          qrcodeDataUrl?: string;
          networks?: Array<{ chain_id: number; id: string; name: string }>;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || data.error || !data.depositAddress) {
          return;
        }
        setCryptoSessionCache((prev) => ({
          ...prev,
          [orderNo]: {
            mode: data.mode || "hd_xpub",
            depositAddress: data.depositAddress!,
            baseAmountUsd: data.baseAmountUsd || "0.00",
            payAmountUsd: data.payAmountUsd || "0.00",
            status: data.status || "pending",
            confirmations: Number(data.confirmations || 0),
            requiredConfirmations: Number(data.requiredConfirmations || 2),
            detectedNetwork: data.detectedNetwork,
            detectedToken: data.detectedToken,
            txHash: data.txHash,
            explorerUrl: data.explorerUrl,
            qrcodeDataUrl: data.qrcodeDataUrl,
            networks: Array.isArray(data.networks) ? data.networks : [],
          },
        }));
      } catch {
      }
    };

    void loadCrypto(!hasCurrentCryptoCache);
    const timer = setInterval(() => {
      void loadCrypto(false);
    }, 6_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    activeOrder?.orderNo,
    activeOrder?.status,
    cryptoConfigured,
    epayChannel,
    hasCurrentCryptoCache,
  ]);

  const sectionsWithPlans = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return SHOP_CATEGORIES.map((cat) => {
      const items = cleanPlans.filter((p) => {
        if (!cat.match(p)) return false;
        if (!q) return true;
        const copy = PLAN_CARD_COPY[p.type];
        return (
          p.name.toLowerCase().includes(q) ||
          p.type.toLowerCase().includes(q) ||
          (copy?.displayTitle.toLowerCase().includes(q) ?? false) ||
          (copy?.summary.toLowerCase().includes(q) ?? false) ||
          cat.title.toLowerCase().includes(q)
        );
      });
      return { ...cat, items };
    });
  }, [cleanPlans, searchKeyword]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ShopCategoryId, number> = {
      all: cleanPlans.length,
      "chatgpt-sub": 0,
      "grok-sub": 0,
      "google-sub": 0,
      "chatgpt-credits": 0,
    };
    for (const cat of SHOP_CATEGORIES) {
      counts[cat.id] = cleanPlans.filter(cat.match).length;
    }
    return counts;
  }, [cleanPlans]);

  const visibleSections = useMemo(() => {
    return sectionsWithPlans.filter((sec) => {
      if (selectedCategory !== "all" && sec.id !== selectedCategory) {
        return false;
      }
      return sec.items.length > 0;
    });
  }, [sectionsWithPlans, selectedCategory]);

  const handleOpenBuyModal = (plan: PlanItem) => {
    const summary = getPlanPriceSummary(plan);
    onTrackPlanView?.(plan, summary.cheapestRegion.code);
    setBuyingPlan(plan);
  };

  const handleSubmitDirectOrder = async () => {
    if (!buyingPlan || !selectedModalRegion) return;
    const created = await onCreateOrder({
      plan: buyingPlan,
      region: selectedModalRegion,
      totalPriceCny: selectedModalRegion.priceCny,
    });
    if (created) {
      setBuyingPlan(null);
    }
  };

  const handleVerifyRedeemCode = async (
    rawOverride?: string
  ): Promise<VerifiedRedeemInfo | null> => {
    const code = (rawOverride ?? redeemInput).trim();
    if (!code) {
      setRedeemFeedback({ type: "error", text: "请先输入兑换卡密" });
      return null;
    }
    setCheckingCode(true);
    setRedeemFeedback(null);
    try {
      const res = await fetch("/api/redeem/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as {
        codeInfo?: VerifiedRedeemInfo;
        error?: string;
      };
      if (!res.ok || !data.codeInfo) {
        setVerifiedCode(null);
        setRedeemFeedback({
          type: "error",
          text: data.error || "卡密无效或已被核销",
        });
        return null;
      }
      setVerifiedCode(data.codeInfo);
      setRedeemFeedback({
        type: "ok",
        text: `卡密有效：对应 ${data.codeInfo.planName}（${data.codeInfo.paymentRegion} 区）`,
      });
      return data.codeInfo;
    } catch {
      setRedeemFeedback({ type: "error", text: "网络异常，卡密校验失败" });
      return null;
    } finally {
      setCheckingCode(false);
    }
  };

  const handleSubmitRedeem = async () => {
    const trimmedCode = redeemInput.trim();
    if (!trimmedCode) {
      setRedeemFeedback({ type: "error", text: "请先输入或粘贴兑换卡密" });
      return;
    }
    let info = verifiedCode;
    if (!info || info.code !== trimmedCode.toUpperCase()) {
      info = await handleVerifyRedeemCode(trimmedCode);
      if (!info) return;
    }
    const rawCred = credentialInput.trim();
    const meta = SERVICE_META[info.serviceCode];
    if (!rawCred) {
      setFeedback({
        type: "error",
        text: `请先粘贴 ${meta.credentialTitle}`,
      });
      return;
    }
    if (
      info.serviceCode === "chatgpt" ||
      info.serviceCode === "google-one"
    ) {
      try {
        JSON.parse(rawCred);
      } catch {
        setFeedback({
          type: "error",
          text: "凭证不是完整的 JSON 格式（应以 { 开头、} 结尾），请全选复制后重试",
        });
        return;
      }
    }
    setFeedback(null);
    const redeemed = await onRedeemCode({
      code: info.code,
      credentialRaw: rawCred,
    });
    if (redeemed) {
      setCredentialInput("");
      setRedeemInput("");
      setVerifiedCode(null);
      setRedeemFeedback(null);
      setRedeemModalOpen(false);
    }
  };

  const handleActivateSubmit = async () => {
    if (!activeOrder) return;
    const raw = activateCredential.trim();
    const orderMeta = SERVICE_META[activeOrder.serviceCode];
    if (!raw) {
      setActivateFeedback({
        type: "error",
        text: `请先粘贴${orderMeta.credentialTitle}后再点击激活。`,
      });
      return;
    }
    if (
      activeOrder.serviceCode === "chatgpt" ||
      activeOrder.serviceCode === "google-one"
    ) {
      try {
        JSON.parse(raw);
      } catch {
        setActivateFeedback({
          type: "error",
          text: "格式不对：请确认已全选复制页面返回的完整 JSON（以 { 开头、以 } 结尾）。",
        });
        return;
      }
    }
    setActivateFeedback(null);
    const res = await onActivateOrder(activeOrder.orderNo, raw);
    if (!res.ok) {
      setActivateFeedback({
        type: "error",
        text: res.error || "提交失败，请重试",
      });
    } else {
      setActivateCredential("");
      setActivateFeedback(null);
    }
  };

  const handleCopyQuickLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedQuickLink(true);
      setTimeout(() => setCopiedQuickLink(false), 1800);
    } catch {
    }
  };

  const handleCopyOrderNo = async (orderNo: string) => {
    try {
      await navigator.clipboard.writeText(orderNo);
      setCopiedOrderNo(true);
      setTimeout(() => setCopiedOrderNo(false), 1800);
    } catch {
    }
  };

  const redeemMeta = SERVICE_META[verifiedCode?.serviceCode ?? "chatgpt"];

  return (
    <div className="space-y-7">
      {/* Versine-style Compact Editorial Hero + 4 Minimal Trust Cards */}
      <section className="pt-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider uppercase text-[var(--v-fg-faint)]">
              24/7 Official Auto-Recharge Storefront
            </p>
            <h1 className="font-editorial mt-1 text-2xl font-normal tracking-tight text-[var(--v-fg)] sm:text-3xl">
              AI 官方会员自助直充商城
            </h1>
          </div>
          <p className="text-xs text-[var(--v-fg-muted)]">
            选商品直接扫码付款 → 付完按引导粘贴一次性凭证 → 30 秒全自动到账
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            {
              icon: Lock,
              title: "免给账号密码",
              desc: "仅用一次性充值凭证，充完内存即焚不落盘",
            },
            {
              icon: CreditCard,
              title: "正规官方独立卡段",
              desc: "正规卡直付官网，Pro 系列一卡一付零关联",
            },
            {
              icon: Zap,
              title: "支付宝 / USDT 秒到",
              desc: "支付宝官方当面付锁额码 & 8 链稳定币直收",
            },
            {
              icon: ShieldCheck,
              title: "失败 100% 全额包退",
              desc: "30 秒全自动履约，任何原因未开通秒退原路",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="v-card flex flex-col justify-between rounded-2xl p-3.5 sm:p-4"
              >
                <Icon className="h-4 w-4 text-[var(--v-fg-muted)]" />
                <div className="mt-3">
                  <div className="text-xs font-semibold text-[var(--v-fg)] sm:text-[13px]">
                    {item.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--v-fg-muted)]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 卡网 Category Filter Bar + Search */}
      <section className="v-card rounded-2xl p-3 sm:p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all" as const, label: "全部商品" },
                ...SHOP_CATEGORIES.map((c) => ({
                  id: c.id,
                  label: c.tabLabel,
                })),
              ] as Array<{ id: ShopCategoryId; label: string }>
            ).map((tab) => {
              const active = selectedCategory === tab.id;
              const count = categoryCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedCategory(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "v-pill-primary font-semibold shadow-2xs"
                      : "v-surface-muted text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      active
                        ? "bg-black/15 text-current"
                        : "bg-black/5 text-[var(--v-fg-faint)]"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--v-fg-faint)]" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="搜索套餐（如 Plus / Go / Grok）"
              className="v-surface-subtle w-full rounded-full py-1.5 pr-7 pl-8.5 text-xs text-[var(--v-fg)] placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--v-fg-faint)] hover:text-[var(--v-fg)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Categorized Card-Shop Product Sections */}
      {visibleSections.length === 0 ? (
        <div className="v-card rounded-3xl py-16 text-center text-sm text-[var(--v-fg-muted)]">
          未找到匹配「{searchKeyword}」的商品，请清空搜索词或切换全部分类
        </div>
      ) : (
        <div className="space-y-8">
          {visibleSections.map((section) => (
            <section key={section.id} className="space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--v-border)] pb-2.5">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2 className="font-editorial text-lg font-normal tracking-tight text-[var(--v-fg)] sm:text-xl">
                    {section.title}
                  </h2>
                  <span className="text-xs text-[var(--v-fg-muted)]">
                    {section.subtitle}
                  </span>
                </div>
                <span className="text-xs tabular-nums text-[var(--v-fg-faint)]">
                  共 {section.items.length} 款可购
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {section.items.map((plan) => {
                  const copy = PLAN_CARD_COPY[plan.type];
                  const { minPrice, hasMultiplePrices } =
                    getPlanPriceSummary(plan);
                  const isHeroPlus = plan.type === "gpt-plus";

                  return (
                    <div
                      key={plan.type}
                      onClick={() => handleOpenBuyModal(plan)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOpenBuyModal(plan);
                        }
                      }}
                      className={`v-card v-card-hover group flex cursor-pointer flex-col justify-between rounded-2xl p-4 sm:p-5 ${
                        isHeroPlus
                          ? "ring-1 ring-[var(--v-sage-border)]"
                          : ""
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="v-surface-muted rounded-md px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--v-fg-muted)]">
                              {section.brand}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              <span>自动直充 · 有货</span>
                            </span>
                          </div>

                          {(copy?.tag || plan.badge) && (
                            <span className="v-badge-sage rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                              {copy?.tag || plan.badge}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-[15px] font-semibold tracking-tight text-[var(--v-fg)] sm:text-base">
                          {copy?.displayTitle || `${SERVICE_META[plan.serviceCode].label} ${plan.name}`}
                        </h3>

                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--v-fg-muted)]">
                          {copy?.summary ||
                            "官方正规虚拟卡自动代充 · 免给密码 30 秒自助到账"}
                        </p>
                      </div>

                      <div className="mt-4 flex items-end justify-between border-t border-[var(--v-border)] pt-3.5">
                        <div>
                          <div className="flex items-baseline gap-1">
                            <span className="text-xs font-semibold text-[var(--v-fg)]">
                              ¥
                            </span>
                            <span className="font-editorial text-2xl font-semibold tabular-nums text-[var(--v-fg)]">
                              {minPrice}
                            </span>
                            {hasMultiplePrices && (
                              <span className="text-[11px] text-[var(--v-fg-muted)]">
                                起
                              </span>
                            )}
                            {plan.billingCycle && (
                              <span className="text-[11px] text-[var(--v-fg-faint)]">
                                / {plan.billingCycle}
                              </span>
                            )}
                          </div>
                          {copy?.officialUsd && (
                            <div className="mt-0.5 text-[11px] text-[var(--v-fg-faint)]">
                              官网原价 {copy.officialUsd}
                            </div>
                          )}
                        </div>

                        <span className="v-pill-primary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold">
                          <span>立即购买</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal A: 卡网选规格与支付方式下单弹窗 */}
      {buyingPlan && !activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="v-card w-full max-w-md rounded-3xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="v-badge-sage rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                    免账号密码 · 30秒自动发卡直充
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-semibold text-[var(--v-fg)]">
                  {PLAN_CARD_COPY[buyingPlan.type]?.displayTitle ||
                    `${SERVICE_META[buyingPlan.serviceCode].label} ${buyingPlan.name}`}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                  先扫码付款锁单，付款后页面自动引导粘贴一次性凭证秒充，失败 100% 全额退款
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuyingPlan(null)}
                className="v-surface-muted rounded-full p-1.5 text-[var(--v-fg-muted)] transition hover:text-[var(--v-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {buyingPlan.type === "chatgptplusplan-50pct-off" && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-500">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  购买提醒：仅限目标 ChatGPT 账号登录官网后已弹出「50% Off 半价活动横幅」的用户购买；普通账号无半价资格请返回选常规 Plus（¥108）。
                </span>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-[var(--v-fg)]">
                    <span>选择充值地区</span>
                    {loadingRegions && (
                      <Loader2 className="h-3 w-3 animate-spin text-[var(--v-fg-muted)]" />
                    )}
                  </span>
                  <span className="text-[11px] text-[var(--v-fg-muted)]">
                    不限账号原注册地，直接选最低价即可
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {modalRegions.map((reg, idx) => {
                    const active = selectedModalRegion?.code === reg.code;
                    const cnName = REGION_CN_LABELS[reg.code] || `${reg.code} 区`;
                    const isCheapest = idx === 0 && modalRegions.length > 1;
                    return (
                      <button
                        key={reg.code}
                        type="button"
                        onClick={() => setSelectedRegionCode(reg.code)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                          active
                            ? "v-badge-sage font-semibold"
                            : "v-surface-subtle text-[var(--v-fg-muted)] hover:border-[var(--v-border-strong)] hover:text-[var(--v-fg)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate font-semibold">
                              {reg.code}
                            </span>
                            {isCheapest && (
                              <span className="rounded bg-emerald-500/15 px-1 py-0.2 text-[9px] font-semibold text-emerald-500">
                                最低
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] opacity-75">
                            {cnName}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 text-sm font-bold tabular-nums">
                          ¥{reg.priceCny}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {availableChannels.length > 1 && (
                <div>
                  <div className="mb-2 text-xs font-medium text-[var(--v-fg)]">
                    选择付款方式
                  </div>
                  <div
                    className={`grid gap-2 ${
                      availableChannels.length === 3
                        ? "grid-cols-3"
                        : "grid-cols-2"
                    }`}
                  >
                    {availableChannels.includes("alipay") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("alipay")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                          epayChannel === "alipay"
                            ? "v-badge-sage font-semibold"
                            : "v-surface-subtle text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>支付宝扫码</span>
                      </button>
                    )}
                    {availableChannels.includes("wxpay") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("wxpay")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                          epayChannel === "wxpay"
                            ? "v-badge-sage font-semibold"
                            : "v-surface-subtle text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>微信扫码</span>
                      </button>
                    )}
                    {availableChannels.includes("crypto") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("crypto")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                          epayChannel === "crypto"
                            ? "v-badge-sage font-semibold"
                            : "v-surface-subtle text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                        }`}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>USDT / USDC</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="v-surface-subtle flex items-center justify-between rounded-2xl px-4 py-3">
                <span className="text-xs text-[var(--v-fg-muted)]">
                  实付总计（无任何隐藏手续费）
                </span>
                <span className="font-editorial text-2xl font-bold tabular-nums text-[var(--v-fg)]">
                  ¥{(selectedModalRegion?.priceCny ?? buyingPlan.basePriceCny).toFixed(2)}
                </span>
              </div>

              <button
                type="button"
                disabled={submittingOrder || !selectedModalRegion}
                onClick={() => void handleSubmitDirectOrder()}
                className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-semibold shadow-sm disabled:opacity-50"
              >
                {submittingOrder ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                <span>
                  {submittingOrder
                    ? "正在创建订单…"
                    : `立即下单支付 ¥${(
                        selectedModalRegion?.priceCny ?? buyingPlan.basePriceCny
                      ).toFixed(2)}`}
                </span>
              </button>

              <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--v-fg-faint)]">
                <span>已有兑换卡密？</span>
                <button
                  type="button"
                  onClick={() => {
                    setBuyingPlan(null);
                    setRedeemModalOpen(true);
                  }}
                  className="font-medium text-[var(--v-fg-muted)] underline underline-offset-4 hover:text-[var(--v-fg)]"
                >
                  切换卡密直接核销 →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal B: 独立卡密兑换核销弹窗 */}
      {redeemModalOpen && !activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="v-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                  <Ticket className="h-3 w-3" />
                  <span>卡密自助核销通道</span>
                </span>
                <h3 className="mt-2 text-lg font-semibold text-[var(--v-fg)]">
                  使用兑换卡密立即开通
                </h3>
                <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                  输入卡密自动匹配套餐与地区，粘贴目标账号一次性凭证即可 30 秒开通
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRedeemModalOpen(false)}
                className="v-surface-muted rounded-full p-1.5 text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--v-fg)]">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>第 1 步 · 输入兑换卡密</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={redeemInput}
                    onChange={(e) => {
                      setRedeemInput(e.target.value);
                      if (verifiedCode) setVerifiedCode(null);
                      if (redeemFeedback) setRedeemFeedback(null);
                    }}
                    onBlur={() => {
                      if (redeemInput.trim() && !verifiedCode) {
                        void handleVerifyRedeemCode();
                      }
                    }}
                    placeholder="OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"
                    className="v-surface-subtle min-w-0 flex-1 rounded-xl px-3.5 py-2.5 font-mono text-xs text-[var(--v-fg)] placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={checkingCode || !redeemInput.trim()}
                    onClick={() => void handleVerifyRedeemCode()}
                    className="v-surface-muted shrink-0 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[var(--v-fg)] transition hover:opacity-85 disabled:opacity-50"
                  >
                    {checkingCode ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "校验卡密"
                    )}
                  </button>
                </div>
                {redeemFeedback && (
                  <div
                    className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                      redeemFeedback.type === "ok"
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                        : "border border-red-500/30 bg-red-500/10 text-red-500"
                    }`}
                  >
                    {redeemFeedback.type === "ok" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{redeemFeedback.text}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--v-fg)]">
                    第 2 步 · 粘贴 {redeemMeta.credentialTitle}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {redeemMeta.quickLinkUrl && (
                      <a
                        href={redeemMeta.quickLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="v-badge-sage inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{redeemMeta.quickLinkLabel || "一键跳转获取"}</span>
                      </a>
                    )}
                    {redeemMeta.showExtensionDownload && (
                      <a
                        href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="v-badge-sage inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <Download className="h-3 w-3" />
                        <span>下载扩展</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const text = await navigator.clipboard.readText();
                          if (text) {
                            setCredentialInput(text);
                            setFeedback(null);
                          }
                        } catch {
                          setFeedback({
                            type: "info",
                            text: "请直接在输入框内按 Ctrl+V 粘贴",
                          });
                        }
                      }}
                      className="v-surface-muted inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--v-fg)]"
                    >
                      <ClipboardPaste className="h-3 w-3" />
                      <span>粘贴</span>
                    </button>
                    {redeemMeta.supportsJsonFormat && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!credentialInput.trim()) return;
                          try {
                            setCredentialInput(
                              JSON.stringify(JSON.parse(credentialInput), null, 2)
                            );
                            setFeedback(null);
                          } catch {
                            setFeedback({
                              type: "error",
                              text: "JSON 格式不完整，请全选复制页面完整返回内容",
                            });
                          }
                        }}
                        className="v-surface-muted inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--v-fg)]"
                      >
                        <Code2 className="h-3 w-3" />
                        <span>格式化</span>
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  rows={4}
                  value={credentialInput}
                  onChange={(e) => {
                    setCredentialInput(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder={redeemMeta.credentialPlaceholder}
                  className="v-surface-subtle w-full resize-y rounded-xl p-3 font-mono text-xs leading-relaxed text-[var(--v-fg)] placeholder:font-sans placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none"
                />

                <ol className="mt-2 space-y-1 text-[11px] text-[var(--v-fg-muted)]">
                  {redeemMeta.guideSteps.map((step, idx) => (
                    <li key={idx}>
                      {idx + 1}. {step}
                    </li>
                  ))}
                </ol>

                {feedback && (
                  <div
                    className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                      feedback.type === "error"
                        ? "border border-red-500/30 bg-red-500/10 text-red-500"
                        : "v-surface-muted text-[var(--v-fg)]"
                    }`}
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{feedback.text}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={submittingOrder || !redeemInput.trim()}
                onClick={() => void handleSubmitRedeem()}
                className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-semibold disabled:opacity-50"
              >
                {submittingOrder ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {submittingOrder ? "正在核销开通…" : "核销卡密并立即自动开通"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal C: 扫码收银台、粘贴凭证激活与实时开通进度弹窗 */}
      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="v-card max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-medium tracking-wider uppercase text-[var(--v-fg-faint)]">
                  {activeOrder.status === "pending_payment"
                    ? "第 1 步 · 扫码支付本单"
                    : activeOrder.status === "awaiting_credential"
                    ? "第 2 步 · 粘贴凭证立即激活"
                    : "订单实时进度"}
                </span>
                <h3 className="mt-0.5 text-lg font-semibold text-[var(--v-fg)]">
                  {activeOrder.planName} ({activeOrder.paymentRegion})
                </h3>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[var(--v-fg-muted)]">
                    {activeOrder.orderNo}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyOrderNo(activeOrder.orderNo)}
                    className="v-surface-muted inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    <span>{copiedOrderNo ? "已复制" : "复制"}</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissActiveOrder}
                className="v-surface-muted rounded-full p-1.5 text-[var(--v-fg-muted)] transition hover:text-[var(--v-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeOrder.status === "pending_payment" && (
              <div className="mt-5 space-y-4">
                <div className="v-surface-subtle rounded-2xl p-5 text-center">
                  {epayChannel === "crypto" ? (
                    (() => {
                      const payUsd = currentCryptoSession?.payAmountUsd || "--";
                      const [uInt, uDec = "00"] = payUsd.split(".");
                      const hasMicroTail = uDec.length > 2;
                      return (
                        <div>
                          <div className="text-xs font-medium text-[var(--v-fg-muted)]">
                            {hasMicroTail
                              ? "本单精确应付 USDT / USDC（含防撞单尾数）"
                              : "订单应付 USDT / USDC（8 链通用自动识别）"}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="font-editorial text-3xl font-bold tabular-nums text-[var(--v-fg)]">
                              {payUsd === "--" ? (
                                `¥${activeOrder.amountCny.toFixed(2)}`
                              ) : (
                                <>
                                  {uInt}.{uDec}{" "}
                                  <span className="font-sans text-sm font-semibold text-emerald-500">
                                    USDT
                                  </span>
                                </>
                              )}
                            </div>
                            {payUsd !== "--" && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(payUsd);
                                    setCopiedMoney(true);
                                    setTimeout(() => setCopiedMoney(false), 1800);
                                  } catch {
                                  }
                                }}
                                className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              >
                                {copiedMoney ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedMoney ? "已复制" : "复制数量"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    (() => {
                      const displayMoney =
                        epayQr?.money || activeOrder.amountCny.toFixed(2);
                      const [intPart, decPart = "00"] = displayMoney.split(".");
                      const hasFloatCents = decPart !== "00";
                      const isLockedQr = Boolean(epayQr?.fixedAmountMatched);
                      return (
                        <div>
                          <div className="text-xs font-medium text-[var(--v-fg-muted)]">
                            {!isLockedQr && hasFloatCents
                              ? "应付金额（含尾数，请勿少输）"
                              : "应付金额"}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="font-editorial text-3xl font-bold tabular-nums text-[var(--v-fg)]">
                              ¥{intPart}
                              <span
                                className={
                                  !isLockedQr && hasFloatCents
                                    ? "text-red-500 underline decoration-2 underline-offset-4"
                                    : ""
                                }
                              >
                                .{decPart}
                              </span>
                            </div>
                            {!isLockedQr && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(
                                      displayMoney
                                    );
                                    setCopiedMoney(true);
                                    setTimeout(() => setCopiedMoney(false), 1800);
                                  } catch {
                                  }
                                }}
                                className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              >
                                {copiedMoney ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedMoney ? "已复制" : "复制金额"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  )}

                  {hasAnyPaymentGateway ? (
                    <div className="mt-4 space-y-3">
                      {availableChannels.length > 1 && (
                        <div
                          className={`grid gap-2 ${
                            availableChannels.length === 3
                              ? "grid-cols-3"
                              : "grid-cols-2"
                          }`}
                        >
                          {availableChannels.includes("alipay") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("alipay")}
                              className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "alipay"
                                  ? "v-pill-primary"
                                  : "v-surface-muted text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                              }`}
                            >
                              支付宝扫码
                            </button>
                          )}
                          {availableChannels.includes("wxpay") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("wxpay")}
                              className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "wxpay"
                                  ? "v-pill-primary"
                                  : "v-surface-muted text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                              }`}
                            >
                              微信扫码
                            </button>
                          )}
                          {availableChannels.includes("crypto") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("crypto")}
                              className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "crypto"
                                  ? "v-pill-primary"
                                  : "v-surface-muted text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                              }`}
                            >
                              USDT / USDC
                            </button>
                          )}
                        </div>
                      )}

                      {epayChannel === "crypto" ? (
                        <div className="space-y-3 pt-1">
                          <div className="v-card rounded-2xl p-4 text-left">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <span className="flex items-center -space-x-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/payout/usdc.svg"
                                    width={22}
                                    height={22}
                                    alt="USDC"
                                    className="size-5.5 rounded-full"
                                  />
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/payout/usdt.svg"
                                    width={22}
                                    height={22}
                                    alt="USDT"
                                    className="size-5.5 rounded-full"
                                  />
                                </span>
                                <div>
                                  <div className="text-xs font-semibold text-[var(--v-fg)]">
                                    专属地址扫码 / 复制转账（免连接钱包）
                                  </div>
                                  <div className="text-[11px] text-[var(--v-fg-muted)]">
                                    支持 Base / Arbitrum / BSC / Polygon / ETH 等 8 链
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <a
                            href={`/pay/crypto?orderNo=${encodeURIComponent(
                              activeOrder.orderNo
                            )}`}
                            className="v-pill-primary flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold"
                          >
                            <span>前往加密收银台扫码付款</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>

                          <p className="text-center text-[11px] text-[var(--v-fg-muted)]">
                            直接用交易所或任意钱包扫码/复制专属地址转入，支持多链分笔累计。
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="relative mx-auto flex min-h-[212px] w-56 flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#dfddd4] bg-white p-3 text-[#141413]">
                            {loadingEpayQr ? (
                              <div className="flex flex-col items-center gap-2 text-xs text-neutral-500">
                                <Loader2 className="h-6 w-6 animate-spin text-neutral-800" />
                                <span>正在生成收款码…</span>
                              </div>
                            ) : epayQr?.qrcodeDataUrl ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={epayQr.qrcodeDataUrl}
                                  alt="扫码支付二维码"
                                  className="h-44 w-44 rounded-lg"
                                />
                                {!epayQr.fixedAmountMatched && (
                                  <div className="mt-1.5 text-[11px] font-semibold text-red-600">
                                    付款请准确输入：{epayQr.money} 元
                                  </div>
                                )}
                              </>
                            ) : epayQrError ? (
                              <div className="flex flex-col items-center gap-2 px-2 text-center text-[11px] text-neutral-600">
                                <span>{epayQrError}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEpayQrError(null);
                                    setEpayRetryTick((n) => n + 1);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-neutral-800"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>重新获取收款码</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-neutral-500">
                                正在获取支付二维码…
                              </span>
                            )}
                          </div>

                          {isMobileDevice &&
                          (epayQr?.mobileWakeupUrl ||
                            epayQr?.payUrl ||
                            epayQr?.urlscheme) ? (
                            <div className="space-y-1.5">
                              <a
                                href={
                                  epayQr.mobileWakeupUrl ||
                                  epayQr.payUrl ||
                                  epayQr.urlscheme
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1677ff] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#0958d9]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>
                                  {epayChannel === "alipay"
                                    ? `一键唤起支付宝支付 ¥${epayQr.money}`
                                    : `一键打开支付页面（¥${epayQr.money}）`}
                                </span>
                              </a>
                            </div>
                          ) : (
                            <p className="text-[11px] text-[var(--v-fg-muted)]">
                              打开手机{epayChannel === "wxpay" ? "微信" : "支付宝"}「扫一扫」付款后，页面 3 秒自动跳转下一步。
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mx-auto mt-4 flex h-40 w-48 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--v-border-strong)] p-3 text-[var(--v-fg-muted)]">
                      <QrCode className="h-12 w-12 stroke-[1.4]" />
                      <span className="mt-2 text-[11px] leading-snug">
                        本地预览环境未配置真实收款网关
                      </span>
                    </div>
                  )}
                </div>

                {(paymentSession?.allowMockPayment ?? siteAllowMockPayment) && (
                  <button
                    type="button"
                    disabled={payingOrder}
                    onClick={() => void onConfirmPayment(activeOrder.orderNo)}
                    className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold disabled:opacity-60"
                  >
                    {payingOrder ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>
                      {payingOrder
                        ? "正在提交…"
                        : apiMode === "live"
                        ? "确认已支付（立即自动开通）"
                        : "模拟支付成功（本地演示下一步）"}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {onCancelOrder ? (
                    <button
                      type="button"
                      disabled={cancellingOrderNo === activeOrder.orderNo}
                      onClick={() => void onCancelOrder(activeOrder.orderNo)}
                      className="v-surface-subtle inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[var(--v-fg-muted)] transition hover:border-red-500/50 hover:text-red-500 disabled:opacity-50"
                    >
                      {cancellingOrderNo === activeOrder.orderNo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {cancellingOrderNo === activeOrder.orderNo
                          ? "取消中…"
                          : "取消此订单"}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={onDismissActiveOrder}
                    className="v-surface-muted rounded-full px-3.5 py-2 text-xs font-medium text-[var(--v-fg)] transition hover:opacity-85"
                  >
                    暂不支付，换个商品
                  </button>
                </div>
              </div>
            )}

            {(activeOrder.status === "awaiting_credential" ||
              (activeOrder.status === "failed" &&
                activeOrder.paymentMethod === "direct" &&
                activeOrder.subscriptionSucceeded !== true)) &&
              (() => {
                const orderMeta = SERVICE_META[activeOrder.serviceCode];
                const isRetry = activeOrder.status === "failed";
                return (
                  <div className="mt-5 space-y-3.5">
                    {isRetry ? (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-400">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            上次激活未成功（本单已付款，无需重复支付）
                          </div>
                          <p className="mt-0.5 text-[11px] opacity-90">
                            原因：{activeOrder.failureMessage || "账号凭证无效或已过期"}
                            。请重新复制完整 {orderMeta.credentialBarLabel} 粘贴重试。
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-400">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            付款成功！您的订单已永久保存
                          </div>
                          <p className="mt-0.5 text-[11px] opacity-90">
                            按下方 2 步获取并粘贴 {orderMeta.credentialBarLabel}，点击激活即刻 30 秒自动开通。
                          </p>
                          {Number(activeOrder.cryptoOverpaidUsd || "0") >
                            0.01 && (
                            <p className="mt-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-400">
                              多付退差提醒：链上实收 ${activeOrder.cryptoPaidUsd} USD（多付 +$
                              {Number(activeOrder.cryptoOverpaidUsd).toFixed(2)}{" "}
                              USD），可凭订单号联系客服退回差额。
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="v-surface-subtle rounded-2xl p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--v-fg)]">
                          ① 获取 {orderMeta.credentialBarLabel}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {orderMeta.quickLinkUrl && (
                            <>
                              <a
                                href={orderMeta.quickLinkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>
                                  {orderMeta.quickLinkLabel || "一键跳转获取"}
                                </span>
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyQuickLink(
                                    orderMeta.quickLinkUrl!
                                  )
                                }
                                className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--v-fg)]"
                              >
                                <Copy className="h-3 w-3" />
                                <span>
                                  {copiedQuickLink ? "已复制" : "复制链接"}
                                </span>
                              </button>
                            </>
                          )}
                          {orderMeta.showExtensionDownload && (
                            <a
                              href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <Download className="h-3 w-3" />
                              <span>下载扩展程序</span>
                            </a>
                          )}
                        </div>
                      </div>
                      <ol className="mt-2 space-y-1 text-[11px] text-[var(--v-fg-muted)]">
                        {orderMeta.guideSteps.map((step, idx) => (
                          <li key={idx} className="flex gap-1.5">
                            <span className="font-semibold">{idx + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-xs font-semibold text-[var(--v-fg)]">
                          ② 粘贴 {orderMeta.credentialTitle}
                        </label>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const txt = await navigator.clipboard.readText();
                              if (txt) {
                                setActivateCredential(txt);
                                setActivateFeedback(null);
                              }
                            } catch {
                              setActivateFeedback({
                                type: "info",
                                text: "请直接在下方框内按 Ctrl+V / 长按粘贴",
                              });
                            }
                          }}
                          className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--v-fg)]"
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          <span>一键粘贴</span>
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={activateCredential}
                        onChange={(e) => {
                          setActivateCredential(e.target.value);
                          if (activateFeedback) setActivateFeedback(null);
                        }}
                        placeholder={orderMeta.credentialPlaceholder}
                        className="v-surface-subtle w-full resize-y rounded-xl p-3 font-mono text-xs leading-relaxed text-[var(--v-fg)] placeholder:font-sans placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none"
                      />
                      {activateFeedback && (
                        <div
                          className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                            activateFeedback.type === "error"
                              ? "border border-red-500/30 bg-red-500/10 text-red-400"
                              : "v-surface-muted text-[var(--v-fg)]"
                          }`}
                        >
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{activateFeedback.text}</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={payingOrder}
                      onClick={() => void handleActivateSubmit()}
                      className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold disabled:opacity-60"
                    >
                      {payingOrder ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>
                        {payingOrder
                          ? "正在提交激活…"
                          : isRetry
                          ? "重新提交凭证，免费再次激活"
                          : "提交凭证，立即自动开通"}
                      </span>
                    </button>
                  </div>
                );
              })()}

            {activeOrder.status !== "pending_payment" &&
              activeOrder.status !== "awaiting_credential" &&
              !(
                activeOrder.status === "failed" &&
                activeOrder.paymentMethod === "direct" &&
                activeOrder.subscriptionSucceeded !== true
              ) && (
                <>
                  <div className="v-surface-subtle mt-5 rounded-2xl p-4">
                    {(activeOrder.status === "processing" ||
                      activeOrder.status === "queued") && (
                      <div className="flex items-center gap-3">
                        <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
                        <div>
                          <div className="text-sm font-semibold text-[var(--v-fg)]">
                            支付已确认，正在自动为您开通订阅…
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                            系统每 5 秒自动同步进度，请勿重复下单。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "awaiting_captcha" &&
                      activeOrder.captcha && (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                            <div>
                              <div className="text-sm font-semibold text-[var(--v-fg)]">
                                需要完成人机验证
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                                请点击下方按钮在新窗口完成验证，完成后系统自动继续开通。
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void onCompleteCaptcha(
                                activeOrder.orderNo,
                                activeOrder.captcha!.url
                              )
                            }
                            className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>完成人机验证（新窗口打开）</span>
                          </button>
                        </div>
                      )}

                    {activeOrder.status === "captcha_submitted" && (
                      <div className="flex items-center gap-3">
                        <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
                        <div>
                          <div className="text-sm font-semibold text-[var(--v-fg)]">
                            验证已提交，正在确认最终开通结果…
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                            预计 5–15 秒内返回最终结果。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "succeeded" && (
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                        <div>
                          <div className="text-sm font-semibold text-emerald-500">
                            订阅开通成功！
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                            本单金额 ¥{activeOrder.amountCny.toFixed(2)}，已自动处理完毕。请刷新目标账号查看会员状态。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "failed" && (
                      <div className="flex items-start gap-3">
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
                        <div>
                          <div className="text-sm font-semibold text-red-500">
                            订阅开通失败
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
                            {activeOrder.failureMessage ||
                              "未能完成开通，请联系客服全额退款或协助重试。"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDismissActiveOrder();
                        onGoOrders();
                      }}
                      className="v-surface-muted rounded-full px-4 py-2 text-xs font-medium text-[var(--v-fg)]"
                    >
                      前往查单列表
                    </button>
                    <button
                      type="button"
                      onClick={onDismissActiveOrder}
                      className="v-pill-primary rounded-full px-4 py-2 text-xs font-semibold"
                    >
                      知道了
                    </button>
                  </div>
                </>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
