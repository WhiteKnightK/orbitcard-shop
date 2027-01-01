"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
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
import { SERVICE_META } from "@/lib/catalog";
import {
  ActivationGuideInfo,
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
  priceCny?: number;
  activationGuide?: ActivationGuideInfo;
}

interface SubscribeWorkbenchProps {
  plans: PlanItem[];
  apiMode: "live" | "demo" | "fallback";
  showMascot?: boolean;
  mascotUrl?: string;
  mascotGreeting?: string;
  brandName?: string;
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
  activeOrderClaimToken?: string;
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
    tabLabel: "ChatGPT",
    title: "ChatGPT 会员直充",
    brand: "OpenAI",
    subtitle: "GPT-6.3 Astra / GPT-6.2 Sol 旗舰直充 · 官方独立卡段 · 30 秒到账",
    match: (p) =>
      p.serviceCode === "chatgpt" &&
      p.category === "subscription" &&
      !p.type.includes("team"),
  },
  {
    id: "grok-sub",
    tabLabel: "Grok",
    title: "xAI Grok 会员直充",
    brand: "xAI",
    subtitle: "Grok 4.7 深度推理、Grok Build 与实时联网搜索 · 自动直充",
    match: (p) => p.serviceCode === "grok",
  },
  {
    id: "google-sub",
    tabLabel: "Gemini",
    title: "Gemini / Google One",
    brand: "Google",
    subtitle: "Gemini 4（Neon / Carbon / Helium）旗舰模型与 Google 云端存储空间",
    match: (p) => p.serviceCode === "google-one",
  },
  {
    id: "chatgpt-credits",
    tabLabel: "点数包",
    title: "ChatGPT 官方点数包",
    brand: "OpenAI Credits",
    subtitle: "一次性补充官方点数 · 畅用 GPT-6.3 Astra 与 Codex 高级算力",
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
    displayTitle: "ChatGPT Plus 月卡",
    summary: "GPT-6.3 Astra / GPT-6.2 Sol 全系新模型畅享，任意账号免密秒充",
    tag: "主推热销",
    officialUsd: "$20/月",
  },
  "gpt-go": {
    displayTitle: "ChatGPT Go 月卡",
    summary: "GPT-6 Luna 日常高速对话首选，官方轻量高性价比直充",
    tag: "特惠入门",
    officialUsd: "$5/月",
  },
  "chatgptplusplan-50pct-off": {
    displayTitle: "ChatGPT Plus 半价",
    summary: "GPT-6.3 Astra / Sol 全套 Plus 权益，限官网已弹 50% Off 账号",
    tag: "需半价资格",
    officialUsd: "$10/月",
  },
  "gpt-pro-5x": {
    displayTitle: "ChatGPT Pro $100",
    summary: "5 倍 GPT-6.3 Astra Pro 推理与 Codex 配额，独立新卡一卡一付",
    tag: "一卡一付",
    officialUsd: "$100/月",
  },
  "gpt-pro-20x": {
    displayTitle: "ChatGPT Pro $200",
    summary: "20 倍满血 GPT-6.3 Astra Pro 深度研究算力，独立新卡一卡一付",
    tag: "一卡一付",
    officialUsd: "$200/月",
  },
  "gpt-pro-25x": {
    displayTitle: "ChatGPT Pro $500",
    summary: "25 倍顶配 GPT-6.3 Astra Pro 科研级算力上限，独立新卡一卡一付",
    tag: "一卡一付",
    officialUsd: "$500/月",
  },
  "gpt-credits-250": {
    displayTitle: "250 官方点数充值包",
    summary: "补充 250 官方点数，用于 GPT-6.3 Astra / Codex 扩展额度",
    officialUsd: "$10",
  },
  "gpt-credits-500": {
    displayTitle: "500 官方点数充值包",
    summary: "补充 500 官方点数，用于 GPT-6.3 Astra / Codex 扩展额度",
    officialUsd: "$20",
  },
  "gpt-credits-1000": {
    displayTitle: "1000 官方点数充值包",
    summary: "补充 1000 官方点数，用于 GPT-6.3 Astra / Codex 扩展额度",
    officialUsd: "$40",
  },
  "gpt-credits-2500": {
    displayTitle: "2500 官方点数充值包",
    summary: "补充 2500 官方点数，用于 GPT-6.3 Astra / Codex 扩展额度",
    officialUsd: "$95",
  },
  "grok-plus-monthly": {
    displayTitle: "Grok Plus 月卡",
    summary: "Grok 4 系列高速推理模型与实时全网搜索基础订阅",
    officialUsd: "$8/月",
  },
  "grok-premium-monthly": {
    displayTitle: "Grok Premium 月卡",
    summary: "Grok 4.7 更高频对话配额、多模态生图与实时联网权益",
    officialUsd: "$16/月",
  },
  "grok-super-monthly": {
    displayTitle: "SuperGrok 会员月卡",
    summary: "Grok 4.7 Expert / Heavy 深度思考推理与高优先级算力通道",
    tag: "热门",
    officialUsd: "$30/月",
  },
  "grok-ultra-monthly": {
    displayTitle: "Grok Ultra 旗舰月卡",
    summary: "Grok 4.7 Heavy 顶配算力上限与 Grok Build 旗舰工作流",
    officialUsd: "$250/月",
  },
  "google-one-ai-plus-monthly": {
    displayTitle: "Google AI Plus 月卡",
    summary: "Gemini 4 Helium / Carbon 高效模型与 Google 云端存储空间",
    officialUsd: "$7.99/月",
  },
  "google-one-ai-pro-monthly": {
    displayTitle: "Google AI Pro 月卡",
    summary: "Gemini 4 Neon / Helium 旗舰推理模型 + 2TB Google 云盘空间",
    tag: "热门",
    officialUsd: "$19.99/月",
  },
  "google-one-ai-ultra-20tb-monthly": {
    displayTitle: "Google AI Ultra 5x",
    summary: "5 倍 Gemini 4 Neon / Hydrogen 顶配算力与 20TB 云空间",
    officialUsd: "$220/月",
  },
  "google-one-ai-ultra-monthly": {
    displayTitle: "Google AI Ultra 20x",
    summary: "20 倍满血 Gemini 4 Neon / Hydrogen 旗舰算力与 30TB 云空间",
    officialUsd: "$249.99/月",
  },
};

// 【功能】为每款商品渲染 iOS App Store 圆角图标容器与各模型官方原版矢量图标
function renderIosAppIcon(plan: PlanItem) {
  if (plan.serviceCode === "chatgpt" && plan.category === "credits") {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] bg-white shadow-xs ring-1 ring-black/8">
        <img
          src="/brand/models/openai-green.svg"
          alt="OpenAI"
          className="h-7 w-7 select-none"
          draggable={false}
        />
      </div>
    );
  }

  if (plan.serviceCode === "chatgpt") {
    const isPro = plan.type.startsWith("gpt-pro");
    const bg = isPro
      ? "linear-gradient(145deg, #262629 0%, #0f0f11 100%)"
      : "linear-gradient(145deg, #10a37f 0%, #0c8768 100%)";
    return (
      <div
        style={{ background: bg }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] shadow-xs ring-1 ring-black/8"
      >
        <img
          src={
            isPro
              ? "/brand/models/openai-gold.svg"
              : "/brand/models/openai-white.svg"
          }
          alt="OpenAI"
          className="h-6.5 w-6.5 select-none"
          draggable={false}
        />
      </div>
    );
  }

  if (plan.serviceCode === "grok") {
    return (
      <div
        style={{
          background: "linear-gradient(145deg, #1c1d20 0%, #09090b 100%)",
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] shadow-xs ring-1 ring-black/12"
      >
        <img
          src="/brand/models/grok-white.svg"
          alt="Grok"
          className="h-7 w-7 select-none"
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] bg-white shadow-xs ring-1 ring-black/8">
      <img
        src="/brand/models/gemini-color.svg"
        alt="Gemini"
        className="h-7 w-7 select-none"
        draggable={false}
      />
    </div>
  );
}

// 【功能】计算单个商品的最低售价与是否存在多档地区差价
function getPlanPriceSummary(plan: PlanItem): {
  minPrice: number;
  hasMultiplePrices: boolean;
  cheapestRegion: RegionOption;
} {
  const regions =
    plan.regions.length > 0
      ? plan.regions
      : [{ code: "US", label: "US", default: true, priceCny: plan.basePriceCny }];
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

const MASCOT_GREETINGS = [
  "欢迎来我小店逛～全系正规官方卡 30 秒直充，充不上 100% 原路秒退！",
  "GPT-6.3 Astra、Grok 4.7、Gemini 4 全天秒充有货，不用给密码超安全～",
  "Pro 旗舰套餐全部独立新卡一卡一付零关联，放心冲！",
  "有啥不懂的点右下角直接找我聊就行，我秒回你～",
];

// 【功能】渲染 Apple iOS / App Store 风格分类卡网大厅、底部表单抽屉式下单窗与实时进度弹窗
export function SubscribeWorkbench({
  plans,
  apiMode,
  showMascot = false,
  mascotUrl = "",
  mascotGreeting = "",
  brandName = "",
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
  activeOrderClaimToken,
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
  const [mascotLineIdx, setMascotLineIdx] = useState<number>(0);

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
  const [copiedActivateLink, setCopiedActivateLink] = useState<boolean>(false);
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
    const meta = info.activationGuide ?? SERVICE_META[info.serviceCode];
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
    const orderMeta =
      activeOrder.activationGuide ?? SERVICE_META[activeOrder.serviceCode];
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

  const redeemMeta =
    verifiedCode?.activationGuide ??
    SERVICE_META[verifiedCode?.serviceCode ?? "chatgpt"];

  return (
    <div className="mx-auto max-w-[1160px] space-y-8">
      <section className="pt-2 sm:pt-4">
        {showMascot ? (
          <div
            style={{
              backgroundImage:
                "linear-gradient(125deg, rgba(255,255,255,0.92) 0%, rgba(235,246,255,0.88) 55%, rgba(214,236,255,0.84) 100%)",
            }}
            className="v-card relative overflow-hidden rounded-[32px] border border-[#0080ff]/16 px-6 pt-6 pb-0 shadow-[0_14px_40px_-12px_rgba(0,122,255,0.16)] sm:px-9 sm:pt-7"
          >
            <div className="pointer-events-none absolute -top-16 right-12 h-56 w-56 rounded-full bg-[#38bdf8]/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 left-10 h-40 w-40 rounded-full bg-[#007aff]/12 blur-3xl" />

            <div className="relative flex flex-col items-center justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-xl pb-2 text-center md:pb-7 md:text-left">
                <div className="v-badge-sage inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {brandName.trim() || "大肥鱼代充"} · 7×24h 官方正规卡全自动直充
                  </span>
                </div>
                <h1 className="font-editorial mt-3 text-3xl font-bold tracking-tight text-[var(--ios-fg)] sm:text-[36px]">
                  AI 会员自助直充小店
                </h1>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--ios-fg-secondary)] sm:text-[14.5px]">
                  不用给账号密码。选好套餐扫码付款，按提示粘贴一次性充值凭证，30 秒自动开通到账。
                </p>

                <button
                  type="button"
                  onClick={() =>
                    setMascotLineIdx((i) => (i + 1) % MASCOT_GREETINGS.length)
                  }
                  className="ios-cell group mt-4 inline-flex max-w-lg items-start gap-2.5 rounded-[20px] px-3.5 py-2.5 text-left shadow-xs transition hover:border-[var(--ios-border-strong)]"
                >
                  <span className="v-pill-primary mt-0.5 inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                    {mascotGreeting.trim() ? "店长寄语" : "店长 · 大肥鱼"}
                  </span>
                  <span className="text-xs leading-relaxed text-[var(--ios-fg)]">
                    {mascotGreeting.trim() || MASCOT_GREETINGS[mascotLineIdx]}
                    {!mascotGreeting.trim() && (
                      <span className="ml-1.5 text-[10px] font-semibold text-[var(--ios-accent)] opacity-80 group-hover:opacity-100">
                        换一句 ↻
                      </span>
                    )}
                  </span>
                </button>
              </div>

              <div
                onClick={() => {
                  if (!mascotGreeting.trim()) {
                    setMascotLineIdx((i) => (i + 1) % MASCOT_GREETINGS.length);
                  }
                }}
                title="点击换一句欢迎语"
                className="relative flex shrink-0 cursor-pointer items-end justify-center select-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mascotUrl || "/brand/dafeiyu-mascot.webp"}
                  alt="店主看板娘"
                  draggable={false}
                  className="h-[205px] w-[205px] object-contain object-bottom drop-shadow-[0_14px_26px_rgba(0,122,255,0.22)] transition-transform duration-300 hover:scale-[1.03] sm:h-[242px] sm:w-[242px]"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center">
            <div className="v-badge-sage mx-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" />
              <span>7×24h 官方正规卡全自动直充</span>
            </div>
            <h1 className="font-editorial mt-3 text-3xl font-bold tracking-tight text-[var(--ios-fg)] sm:text-[38px]">
              AI 会员自助直充商店
            </h1>
            <p className="mx-auto mt-2.5 max-w-2xl text-[13px] leading-relaxed text-[var(--ios-fg-secondary)] sm:text-[15px]">
              不用给账号密码。选好套餐扫码付款，按提示粘贴一次性充值凭证，30 秒自动开通到账。
            </p>
          </div>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              icon: Lock,
              bg: "#007aff",
              title: "免给账号密码",
              desc: "一次性充值凭证，充完即焚",
            },
            {
              icon: CreditCard,
              bg: "#34c759",
              title: "正规官方独立卡",
              desc: "直付官网，Pro 一卡一付",
            },
            {
              icon: Zap,
              bg: "#5856d6",
              title: "支付宝 / USDT",
              desc: "当面付锁额与 8 链稳定币",
            },
            {
              icon: ShieldCheck,
              bg: "#ff9500",
              title: "失败 100% 包退",
              desc: "未能开通全额原路秒退",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="v-card flex items-center gap-3 rounded-[22px] p-3.5 sm:p-4"
              >
                <span
                  style={{ background: item.bg }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-white shadow-xs"
                >
                  <Icon className="h-4.5 w-4.5 stroke-[2.1]" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-[var(--ios-fg)]">
                    {item.title}
                  </div>
                  <p className="truncate text-[11px] text-[var(--ios-fg-secondary)]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* iOS UISegmentedControl Category Bar + Spotlight Search Pill */}
      <section className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div className="ios-segmented inline-flex flex-wrap items-center gap-0.5 self-start">
          {(
            [
              { id: "all" as const, label: "全部" },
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  active
                    ? "ios-segment-active font-semibold"
                    : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] tabular-nums opacity-60">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ios-fg-tertiary)]" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder="搜索 Plus / Go / Grok / Gemini"
            className="v-surface-muted w-full rounded-full py-2 pr-8 pl-9 text-[13px] text-[var(--ios-fg)] placeholder:text-[var(--ios-fg-tertiary)] focus:bg-[var(--ios-card-solid)] focus:ring-2 focus:ring-[var(--ios-accent)]/25 focus:outline-none"
          />
          {searchKeyword && (
            <button
              type="button"
              onClick={() => setSearchKeyword("")}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--ios-fg-tertiary)] hover:text-[var(--ios-fg)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* App Store Shelf Product Sections */}
      {visibleSections.length === 0 ? (
        <div className="v-card rounded-[28px] py-16 text-center text-sm text-[var(--ios-fg-secondary)]">
          未找到匹配「{searchKeyword}」的商品，请清空搜索词或切回全部
        </div>
      ) : (
        <div className="space-y-9">
          {visibleSections.map((section) => (
            <section key={section.id} className="space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                <div>
                  <h2 className="font-editorial text-xl font-bold tracking-tight text-[var(--ios-fg)] sm:text-[22px]">
                    {section.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                    {section.subtitle}
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--ios-fg-tertiary)]">
                  {section.items.length} 款项目
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                      className={`v-card v-card-hover group flex cursor-pointer flex-col justify-between rounded-[24px] p-5 ${
                        isHeroPlus
                          ? "ring-1.5 ring-[var(--ios-accent)]/30"
                          : ""
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            {renderIosAppIcon(plan)}
                            <div className="min-w-0">
                              <h3 className="truncate text-[15.5px] font-semibold tracking-tight text-[var(--ios-fg)]">
                                {copy?.displayTitle ||
                                  `${SERVICE_META[plan.serviceCode].label} ${plan.name}`}
                              </h3>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--ios-fg-secondary)]">
                                <span>{section.brand}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 font-medium text-[#248a3d]">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#34c759]" />
                                  <span>秒充有货</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          {(copy?.tag || plan.badge) && (
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                isHeroPlus
                                  ? "v-pill-primary"
                                  : "v-badge-sage"
                              }`}
                            >
                              {copy?.tag || plan.badge}
                            </span>
                          )}
                        </div>

                        <p className="mt-3.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--ios-fg-secondary)]">
                          {copy?.summary ||
                            "官方正规虚拟卡自动代充，免给密码 30 秒自助到账"}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[var(--ios-border)] pt-3.5">
                        <div className="flex items-baseline gap-1.5">
                          <div className="flex items-baseline">
                            <span className="text-xs font-bold text-[var(--ios-fg)]">
                              ¥
                            </span>
                            <span className="font-editorial text-[24px] font-bold tabular-nums text-[var(--ios-fg)]">
                              {minPrice}
                            </span>
                            {hasMultiplePrices && (
                              <span className="ml-0.5 text-[11px] font-medium text-[var(--ios-fg-secondary)]">
                                起
                              </span>
                            )}
                            {plan.billingCycle && (
                              <span className="ml-0.5 text-[11px] text-[var(--ios-fg-tertiary)]">
                                /{plan.billingCycle === "一次性" ? "次" : "月"}
                              </span>
                            )}
                          </div>
                          {copy?.officialUsd && (
                            <span className="text-[11px] text-[var(--ios-fg-tertiary)] line-through">
                              {copy.officialUsd}
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center justify-center rounded-full px-4 py-1.5 text-[13px] font-semibold ${
                            isHeroPlus
                              ? "v-pill-primary"
                              : "ios-app-get-btn"
                          }`}
                        >
                          购买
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

      {/* Modal A: iOS Sheet 选规格与支付方式弹窗 */}
      {buyingPlan && !activeOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="ios-sheet w-full max-w-md rounded-t-[32px] p-5 sm:rounded-[32px] sm:p-6">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-black/15 sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                {renderIosAppIcon(buyingPlan)}
                <div>
                  <h3 className="text-[17px] font-bold tracking-tight text-[var(--ios-fg)]">
                    {PLAN_CARD_COPY[buyingPlan.type]?.displayTitle ||
                      `${SERVICE_META[buyingPlan.serviceCode].label} ${buyingPlan.name}`}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                    免账号密码 · 30 秒自动直充 · 失败全额退
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBuyingPlan(null)}
                className="v-surface-muted flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {buyingPlan.type === "chatgptplusplan-50pct-off" && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl bg-[#ff9500]/12 p-3 text-xs text-[#c96f00]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  提醒：仅限登录 ChatGPT 官网后账号本身已弹出「50% Off 半价横幅」的用户购买；无半价资格请选常规 Plus（¥108）。
                </span>
              </div>
            )}

            {buyingPlan.serviceCode === "grok" && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl bg-[#ff9500]/12 p-3 text-xs leading-relaxed text-[#c96f00]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {buyingPlan.type === "grok-plus-monthly"
                    ? "购买须知：Grok 官方通道仅限「从未开过会员的干净新号」首次走美区开通（曾开过订阅或已锁其他账单区的老号无法充值）；且 Grok Plus 仅限登录 grok.com 官网本身显示 $8/月 Plus 档位的账号购买。"
                    : "购买须知：Grok 官方通道目前仅支持「从未开过会员的账号」首次走美区（US）开通；曾开过订阅或通过苹果/Google 内购管理的账号暂不支持。"}
                </span>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between px-1 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--ios-fg)]">
                    <span>充值地区</span>
                    {loadingRegions && (
                      <Loader2 className="h-3 w-3 animate-spin text-[var(--ios-fg-secondary)]" />
                    )}
                  </span>
                  <span className="text-[11px] text-[var(--ios-fg-secondary)]">
                    全球账号通用，推荐选最低价
                  </span>
                </div>

                <div className="ios-cell grid grid-cols-2 gap-2 rounded-[20px] p-2">
                  {modalRegions.map((reg, idx) => {
                    const active = selectedModalRegion?.code === reg.code;
                    const cnName =
                      REGION_CN_LABELS[reg.code] || `${reg.code} 区`;
                    const isCheapest = idx === 0 && modalRegions.length > 1;
                    return (
                      <button
                        key={reg.code}
                        type="button"
                        onClick={() => setSelectedRegionCode(reg.code)}
                        className={`flex items-center justify-between rounded-[14px] px-3 py-2.5 text-left text-xs transition ${
                          active
                            ? "v-badge-sage ring-1.5 ring-[var(--ios-accent)]"
                            : "hover:bg-[var(--ios-fill)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate font-semibold text-[var(--ios-fg)]">
                              {reg.code}
                            </span>
                            {isCheapest && (
                              <span className="v-badge-ok rounded-full px-1.5 py-0.2 text-[9px] font-semibold">
                                最低
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-[var(--ios-fg-secondary)]">
                            {cnName}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 text-sm font-bold tabular-nums text-[var(--ios-fg)]">
                          ¥{reg.priceCny}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {availableChannels.length > 1 && (
                <div>
                  <div className="mb-2 px-1 text-xs font-semibold text-[var(--ios-fg)]">
                    支付方式
                  </div>
                  <div
                    className={`ios-cell grid gap-1.5 rounded-[18px] p-1.5 ${
                      availableChannels.length === 3
                        ? "grid-cols-3"
                        : "grid-cols-2"
                    }`}
                  >
                    {availableChannels.includes("alipay") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("alipay")}
                        className={`flex items-center justify-center gap-1.5 rounded-[13px] px-3 py-2 text-xs font-medium transition ${
                          epayChannel === "alipay"
                            ? "v-badge-sage font-semibold ring-1 ring-[var(--ios-accent)]"
                            : "text-[var(--ios-fg-secondary)] hover:bg-[var(--ios-fill)]"
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>支付宝</span>
                      </button>
                    )}
                    {availableChannels.includes("wxpay") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("wxpay")}
                        className={`flex items-center justify-center gap-1.5 rounded-[13px] px-3 py-2 text-xs font-medium transition ${
                          epayChannel === "wxpay"
                            ? "v-badge-sage font-semibold ring-1 ring-[var(--ios-accent)]"
                            : "text-[var(--ios-fg-secondary)] hover:bg-[var(--ios-fill)]"
                        }`}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>微信</span>
                      </button>
                    )}
                    {availableChannels.includes("crypto") && (
                      <button
                        type="button"
                        onClick={() => setEpayChannel("crypto")}
                        className={`flex items-center justify-center gap-1.5 rounded-[13px] px-3 py-2 text-xs font-medium transition ${
                          epayChannel === "crypto"
                            ? "v-badge-sage font-semibold ring-1 ring-[var(--ios-accent)]"
                            : "text-[var(--ios-fg-secondary)] hover:bg-[var(--ios-fill)]"
                        }`}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        <span>USDT / USDC</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="ios-cell flex items-center justify-between rounded-[18px] px-4 py-3">
                <span className="text-xs text-[var(--ios-fg-secondary)]">
                  实付总计
                </span>
                <span className="font-editorial text-2xl font-bold tabular-nums text-[var(--ios-fg)]">
                  ¥
                  {(
                    selectedModalRegion?.priceCny ?? buyingPlan.basePriceCny
                  ).toFixed(2)}
                </span>
              </div>

              <button
                type="button"
                disabled={submittingOrder || !selectedModalRegion}
                onClick={() => void handleSubmitDirectOrder()}
                className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-[16px] px-5 py-3.5 text-[15px] font-semibold disabled:opacity-50"
              >
                {submittingOrder ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>
                  {submittingOrder
                    ? "正在创建订单…"
                    : `立即支付 ¥${(
                        selectedModalRegion?.priceCny ?? buyingPlan.basePriceCny
                      ).toFixed(2)}`}
                </span>
              </button>

              <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--ios-fg-tertiary)]">
                <span>已有兑换卡密？</span>
                <a
                  href="/activate?mode=redeem"
                  className="font-medium text-[var(--ios-accent)] hover:underline"
                >
                  前往宽屏激活台核销 →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal B: iOS Sheet 卡密兑换核销弹窗 */}
      {redeemModalOpen && !activeOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="ios-sheet max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-[32px] p-5 sm:rounded-[32px] sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                  <Ticket className="h-3 w-3" />
                  <span>卡密核销</span>
                </span>
                <h3 className="mt-2 text-lg font-bold text-[var(--ios-fg)]">
                  使用兑换卡密立即开通
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                  输入卡密自动识别套餐，粘贴目标账号一次性凭证即可 30 秒开通
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRedeemModalOpen(false)}
                className="v-surface-muted flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="ios-cell rounded-[20px] p-4">
                <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--ios-fg)]">
                  <KeyRound className="h-3.5 w-3.5 text-[var(--ios-accent)]" />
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
                    className="v-surface-muted min-w-0 flex-1 rounded-xl px-3.5 py-2.5 font-mono text-xs text-[var(--ios-fg)] placeholder:text-[var(--ios-fg-tertiary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={checkingCode || !redeemInput.trim()}
                    onClick={() => void handleVerifyRedeemCode()}
                    className="v-badge-sage shrink-0 rounded-xl px-3.5 py-2.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {checkingCode ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "校验"
                    )}
                  </button>
                </div>
                {redeemFeedback && (
                  <div
                    className={`mt-2.5 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                      redeemFeedback.type === "ok"
                        ? "v-badge-ok"
                        : "bg-red-500/10 text-red-600"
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

              <div className="ios-cell rounded-[20px] p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--ios-fg)]">
                    第 2 步 · 粘贴 {redeemMeta.credentialTitle}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {redeemMeta.quickLinkUrl && (
                      <a
                        href={redeemMeta.quickLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{redeemMeta.quickLinkLabel || "一键获取"}</span>
                      </a>
                    )}
                    {redeemMeta.showExtensionDownload &&
                      redeemMeta.extensionDownloadUrl && (
                        <a
                          href={redeemMeta.extensionDownloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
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
                      className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--ios-fg)]"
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
                              text: "JSON 格式不完整，请全选复制完整内容",
                            });
                          }
                        }}
                        className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--ios-fg)]"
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
                  className="v-surface-muted w-full resize-y rounded-xl p-3 font-mono text-xs leading-relaxed text-[var(--ios-fg)] placeholder:font-sans placeholder:text-[var(--ios-fg-tertiary)] focus:outline-none"
                />

                <ol className="mt-2 space-y-1 text-[11px] text-[var(--ios-fg-secondary)]">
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
                        ? "bg-red-500/10 text-red-600"
                        : "v-surface-muted text-[var(--ios-fg)]"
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
                className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-[16px] px-5 py-3.5 text-[15px] font-semibold disabled:opacity-50"
              >
                {submittingOrder ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>
                  {submittingOrder ? "正在核销开通…" : "核销卡密并立即开通"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal C: iOS Sheet 扫码收银台、粘贴凭证激活与实时开通进度弹窗 */}
      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="ios-sheet max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[32px] p-5 sm:rounded-[32px] sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-semibold text-[var(--ios-accent)]">
                  {activeOrder.status === "pending_payment"
                    ? "第 1 步 · 扫码支付"
                    : activeOrder.status === "awaiting_credential"
                    ? "第 2 步 · 粘贴凭证激活"
                    : "订单进度"}
                </span>
                <h3 className="mt-0.5 text-lg font-bold text-[var(--ios-fg)]">
                  {activeOrder.planName} ({activeOrder.paymentRegion})
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs text-[var(--ios-fg-secondary)]">
                    {activeOrder.orderNo}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyOrderNo(activeOrder.orderNo)}
                    className="v-surface-muted inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    <span>{copiedOrderNo ? "已复制" : "复制"}</span>
                  </button>
                  {activeOrderClaimToken && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const path = `/activate?orderNo=${encodeURIComponent(
                            activeOrder.orderNo
                          )}&claim=${encodeURIComponent(activeOrderClaimToken)}`;
                          const url =
                            typeof window !== "undefined"
                              ? `${window.location.origin}${path}`
                              : path;
                          await navigator.clipboard.writeText(url);
                          setCopiedActivateLink(true);
                          setTimeout(() => setCopiedActivateLink(false), 1800);
                        } catch {}
                      }}
                      className="v-badge-sage inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    >
                      <ExternalLink className="h-2.5 w-2.5" />
                      <span>
                        {copiedActivateLink ? "已复制专属链接" : "复制电脑激活链接"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissActiveOrder}
                className="v-surface-muted flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeOrder.status === "pending_payment" && (
              <div className="mt-4 space-y-4">
                <div className="ios-cell rounded-[24px] p-5 text-center">
                  {epayChannel === "crypto" ? (
                    (() => {
                      const payUsd = currentCryptoSession?.payAmountUsd || "--";
                      const [uInt, uDec = "00"] = payUsd.split(".");
                      return (
                        <div>
                          <div className="text-xs text-[var(--ios-fg-secondary)]">
                            应付 USDT / USDC
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="font-editorial text-3xl font-bold tabular-nums text-[var(--ios-fg)]">
                              {payUsd === "--" ? (
                                `¥${activeOrder.amountCny.toFixed(2)}`
                              ) : (
                                <>
                                  {uInt}.{uDec}{" "}
                                  <span className="text-sm font-semibold text-[#248a3d]">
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
                                <span>{copiedMoney ? "已复制" : "复制"}</span>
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
                          <div className="text-xs text-[var(--ios-fg-secondary)]">
                            {!isLockedQr && hasFloatCents
                              ? "应付金额（含尾数，请勿少输）"
                              : "应付金额"}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="font-editorial text-3xl font-bold tabular-nums text-[var(--ios-fg)]">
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
                                <span>{copiedMoney ? "已复制" : "复制"}</span>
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
                        <div className="ios-segmented mx-auto inline-flex items-center gap-0.5">
                          {availableChannels.includes("alipay") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("alipay")}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                epayChannel === "alipay"
                                  ? "ios-segment-active font-semibold"
                                  : "text-[var(--ios-fg-secondary)]"
                              }`}
                            >
                              支付宝扫码
                            </button>
                          )}
                          {availableChannels.includes("wxpay") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("wxpay")}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                epayChannel === "wxpay"
                                  ? "ios-segment-active font-semibold"
                                  : "text-[var(--ios-fg-secondary)]"
                              }`}
                            >
                              微信扫码
                            </button>
                          )}
                          {availableChannels.includes("crypto") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("crypto")}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                epayChannel === "crypto"
                                  ? "ios-segment-active font-semibold"
                                  : "text-[var(--ios-fg-secondary)]"
                              }`}
                            >
                              USDT / USDC
                            </button>
                          )}
                        </div>
                      )}

                      {epayChannel === "crypto" ? (
                        <div className="space-y-3 pt-1">
                          <div className="v-surface-muted rounded-2xl p-3.5 text-left">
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
                                <div className="text-xs font-semibold text-[var(--ios-fg)]">
                                  专属地址扫码 / 复制转账（免连钱包）
                                </div>
                                <div className="text-[11px] text-[var(--ios-fg-secondary)]">
                                  支持 Base / Arbitrum / BSC / Polygon / ETH 等 8 链
                                </div>
                              </div>
                            </div>
                          </div>

                          <a
                            href={`/pay/crypto?orderNo=${encodeURIComponent(
                              activeOrder.orderNo
                            )}${
                              activeOrderClaimToken
                                ? `&claim=${encodeURIComponent(
                                    activeOrderClaimToken
                                  )}`
                                : ""
                            }`}
                            className="v-pill-primary flex h-11 w-full items-center justify-center gap-2 rounded-[14px] px-4 text-xs font-semibold"
                          >
                            <span>前往加密收银台扫码付款</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      ) : (
                        <>
                          <div className="relative mx-auto flex min-h-[204px] w-52 flex-col items-center justify-center overflow-hidden rounded-[22px] border border-black/6 bg-white p-3 text-[#1d1d1f] shadow-xs">
                            {loadingEpayQr ? (
                              <div className="flex flex-col items-center gap-2 text-xs text-neutral-500">
                                <Loader2 className="h-6 w-6 animate-spin text-[#007aff]" />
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
                                  className="inline-flex items-center gap-1 rounded-full bg-[#007aff] px-3 py-1 text-[11px] font-medium text-white"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>重新获取</span>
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
                            <a
                              href={
                                epayQr.mobileWakeupUrl ||
                                epayQr.payUrl ||
                                epayQr.urlscheme
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex w-full items-center justify-center gap-1.5 rounded-[14px] bg-[#1677ff] px-4 py-3 text-xs font-semibold text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>
                                {epayChannel === "alipay"
                                  ? `打开支付宝支付 ¥${epayQr.money}`
                                  : `打开支付页面（¥${epayQr.money}）`}
                              </span>
                            </a>
                          ) : (
                            <p className="text-[11px] text-[var(--ios-fg-secondary)]">
                              使用手机{epayChannel === "wxpay" ? "微信" : "支付宝"}扫一扫，付款后 3 秒自动进入下一步
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mx-auto mt-4 flex h-40 w-48 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--ios-border)] p-3 text-[var(--ios-fg-secondary)]">
                      <QrCode className="h-12 w-12 stroke-[1.4]" />
                      <span className="mt-2 text-[11px] leading-snug">
                        本地预览环境（点击下方模拟支付体验下一步）
                      </span>
                    </div>
                  )}
                </div>

                {(paymentSession?.allowMockPayment ?? siteAllowMockPayment) && (
                  <button
                    type="button"
                    disabled={payingOrder}
                    onClick={() => void onConfirmPayment(activeOrder.orderNo)}
                    className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-[16px] px-4 py-3 text-sm font-semibold disabled:opacity-60"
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
                        ? "确认已支付"
                        : "模拟支付成功（体验下一步）"}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  {onCancelOrder ? (
                    <button
                      type="button"
                      disabled={cancellingOrderNo === activeOrder.orderNo}
                      onClick={() => void onCancelOrder(activeOrder.orderNo)}
                      className="ios-cell inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[var(--ios-fg-secondary)] transition hover:text-red-500 disabled:opacity-50"
                    >
                      {cancellingOrderNo === activeOrder.orderNo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {cancellingOrderNo === activeOrder.orderNo
                          ? "取消中…"
                          : "取消订单"}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={onDismissActiveOrder}
                    className="ios-cell rounded-full px-3.5 py-2 text-xs font-medium text-[var(--ios-fg)]"
                  >
                    稍后支付
                  </button>
                </div>
              </div>
            )}

            {(activeOrder.status === "awaiting_credential" ||
              (activeOrder.status === "failed" &&
                activeOrder.paymentMethod === "direct" &&
                activeOrder.subscriptionSucceeded !== true)) &&
              (() => {
                const orderMeta =
                  activeOrder.activationGuide ??
                  SERVICE_META[activeOrder.serviceCode];
                const isRetry = activeOrder.status === "failed";
                return (
                  <div className="mt-4 space-y-3.5">
                    {isRetry ? (
                      <div className="flex items-start gap-2.5 rounded-2xl bg-red-500/12 p-3.5 text-xs text-red-600">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            上次激活未成功（本单已付款，无需重复支付）
                          </div>
                          <p className="mt-0.5 text-[11px]">
                            原因：{activeOrder.failureMessage || "账号凭证无效或已过期"}
                            。请重新复制完整 {orderMeta.credentialBarLabel} 粘贴重试。
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="v-badge-ok flex items-start gap-2.5 rounded-2xl p-3.5 text-xs">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            付款成功！订单已永久保存
                          </div>
                          <p className="mt-0.5 text-[11px] opacity-90">
                            按下方 2 步获取并粘贴 {orderMeta.credentialBarLabel}，点击激活即刻 30 秒自动开通。
                          </p>
                          {Number(activeOrder.cryptoOverpaidUsd || "0") >
                            0.01 && (
                            <p className="mt-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-800">
                              多付退差提醒：链上实收 ${activeOrder.cryptoPaidUsd} USD（多付 +$
                              {Number(activeOrder.cryptoOverpaidUsd).toFixed(2)}{" "}
                              USD），可凭订单号联系客服退回差额。
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="ios-cell rounded-[20px] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--ios-fg)]">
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
                                  {orderMeta.quickLinkLabel || "一键获取"}
                                </span>
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyQuickLink(
                                    orderMeta.quickLinkUrl!
                                  )
                                }
                                className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--ios-fg)]"
                              >
                                <Copy className="h-3 w-3" />
                                <span>
                                  {copiedQuickLink ? "已复制" : "复制链接"}
                                </span>
                              </button>
                            </>
                          )}
                          {orderMeta.showExtensionDownload &&
                            orderMeta.extensionDownloadUrl && (
                              <a
                                href={orderMeta.extensionDownloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              >
                                <Download className="h-3 w-3" />
                                <span>下载扩展</span>
                              </a>
                            )}
                        </div>
                      </div>
                      <ol className="mt-2 space-y-1 text-[11px] text-[var(--ios-fg-secondary)]">
                        {orderMeta.guideSteps.map((step, idx) => (
                          <li key={idx} className="flex gap-1.5">
                            <span className="font-semibold">{idx + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="ios-cell rounded-[20px] p-3.5">
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-xs font-semibold text-[var(--ios-fg)]">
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
                          className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--ios-fg)]"
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          <span>粘贴</span>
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
                        className="v-surface-muted w-full resize-y rounded-xl p-3 font-mono text-xs leading-relaxed text-[var(--ios-fg)] placeholder:font-sans placeholder:text-[var(--ios-fg-tertiary)] focus:outline-none"
                      />
                      {activateFeedback && (
                        <div
                          className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                            activateFeedback.type === "error"
                              ? "bg-red-500/10 text-red-600"
                              : "v-surface-muted text-[var(--ios-fg)]"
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
                      className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-[16px] px-4 py-3.5 text-[15px] font-semibold disabled:opacity-60"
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
                  <div className="ios-cell mt-4 rounded-[20px] p-4">
                    {(activeOrder.status === "processing" ||
                      activeOrder.status === "queued") && (
                      <div className="flex items-center gap-3">
                        <Loader2 className="h-5 w-5 animate-spin text-[var(--ios-accent)]" />
                        <div>
                          <div className="text-sm font-semibold text-[var(--ios-fg)]">
                            支付已确认，正在自动开通订阅…
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                            每 5 秒自动同步进度，请勿重复下单。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "awaiting_captcha" &&
                      activeOrder.captcha && (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2.5">
                            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#ff9500]" />
                            <div>
                              <div className="text-sm font-semibold text-[var(--ios-fg)]">
                                需要完成人机验证
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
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
                            className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-2.5 text-xs font-semibold"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>完成人机验证（新窗口打开）</span>
                          </button>
                        </div>
                      )}

                    {activeOrder.status === "captcha_submitted" && (
                      <div className="flex items-center gap-3">
                        <Loader2 className="h-5 w-5 animate-spin text-[var(--ios-accent)]" />
                        <div>
                          <div className="text-sm font-semibold text-[var(--ios-fg)]">
                            验证已提交，正在确认最终结果…
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                            预计 5–15 秒内返回最终结果。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "succeeded" && (
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#34c759]" />
                        <div>
                          <div className="text-sm font-semibold text-[#248a3d]">
                            订阅开通成功！
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                            {activeOrder.paymentMethod === "redeem_code" ||
                            activeOrder.amountCny <= 0
                              ? "本单卡密核销已自动处理完毕。"
                              : `本单金额 ¥${activeOrder.amountCny.toFixed(2)}，已自动处理完毕。`}
                            请刷新目标账号查看会员状态。
                          </p>
                        </div>
                      </div>
                    )}

                    {activeOrder.status === "failed" && (
                      <div className="flex items-start gap-3">
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
                        <div>
                          <div className="text-sm font-semibold text-red-600">
                            订阅开通失败
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                            {activeOrder.failureMessage ||
                              "未能完成开通，请联系客服全额退款或协助重试。"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDismissActiveOrder();
                        onGoOrders();
                      }}
                      className="ios-cell rounded-full px-4 py-2 text-xs font-medium text-[var(--ios-fg)]"
                    >
                      查看订单
                    </button>
                    <button
                      type="button"
                      onClick={onDismissActiveOrder}
                      className="v-pill-primary rounded-full px-4 py-2 text-xs font-semibold"
                    >
                      完成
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
