"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Code2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
  X,
  XCircle,
} from "lucide-react";
import { GOOGLE_EXTENSION_DOWNLOAD_URL, SERVICE_META } from "@/lib/catalog";
import {
  PlanCategory,
  PlanItem,
  RegionOption,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

interface VerifiedRedeemInfo {
  code: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  priceCny: number;
  status: string;
}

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

interface SubscribeWorkbenchProps {
  plans: PlanItem[];
  apiMode: "live" | "demo" | "fallback";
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

const SERVICES: { code: ServiceCode; label: string }[] = [
  { code: "chatgpt", label: "ChatGPT" },
  { code: "grok", label: "Grok" },
  { code: "google-one", label: "Google One" },
];

// 【功能】对接真实后端 API 的按单直付自动订阅工作台
export function SubscribeWorkbench({
  plans,
  apiMode,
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
  onActivateOrder,
  onCompleteCaptcha,
}: SubscribeWorkbenchProps) {
  const [purchaseMode, setPurchaseMode] = useState<"direct" | "redeem">("direct");
  const [redeemInput, setRedeemInput] = useState<string>("");
  const [checkingCode, setCheckingCode] = useState<boolean>(false);
  const [verifiedCode, setVerifiedCode] = useState<VerifiedRedeemInfo | null>(null);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: "error" | "ok";
    text: string;
  } | null>(null);
  const [serviceCode, setServiceCode] = useState<ServiceCode>("chatgpt");
  const [category, setCategory] = useState<PlanCategory>("subscription");
  const [selectedPlanType, setSelectedPlanType] = useState<string>("gpt-plus");
  const [dynamicRegions, setDynamicRegions] = useState<RegionOption[] | null>(
    null
  );
  const [loadingRegions, setLoadingRegions] = useState<boolean>(false);
  const [selectedRegionCode, setSelectedRegionCode] = useState<string>("PH");
  const [standardSeats, setStandardSeats] = useState<number>(2);
  const [premiumSeats, setPremiumSeats] = useState<number>(0);
  const [credentialInput, setCredentialInput] = useState<string>("");
  const [authorized, setAuthorized] = useState<boolean>(true);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [copiedQuickLink, setCopiedQuickLink] = useState<boolean>(false);
  const [copiedOrderNo, setCopiedOrderNo] = useState<boolean>(false);
  const [copiedMoney, setCopiedMoney] = useState<boolean>(false);
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(false);
  const [epayChannel, setEpayChannel] = useState<"alipay" | "wxpay" | "crypto">("alipay");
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
  const [feedback, setFeedback] = useState<{
    type: "error" | "info";
    text: string;
  } | null>(null);

  const visiblePlans = useMemo(() => {
    return plans.filter((plan) => {
      if (plan.serviceCode !== serviceCode) return false;
      if (serviceCode === "chatgpt") return plan.category === category;
      return true;
    });
  }, [plans, serviceCode, category]);

  const currentPlan = useMemo(() => {
    return (
      visiblePlans.find((p) => p.type === selectedPlanType) ?? visiblePlans[0]
    );
  }, [visiblePlans, selectedPlanType]);

  // Fetch real-time payment regions from backend API whenever selected plan changes
  useEffect(() => {
    if (!currentPlan) return;
    let cancelled = false;
    const planType = currentPlan.type;
    const fallbackRegions = currentPlan.regions;

    const loadRegions = async () => {
      try {
        const res = await fetch("/api/catalog/regions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan_type: planType }),
        });
        const data = (await res.json()) as { regions?: RegionOption[] };
        if (cancelled) return;
        const list =
          Array.isArray(data.regions) && data.regions.length > 0
            ? data.regions
            : fallbackRegions;
        setDynamicRegions(list);
        const def = list.find((r) => r.default) ?? list[0];
        if (def) setSelectedRegionCode(def.code);
      } catch {
        if (!cancelled) setDynamicRegions(fallbackRegions);
      } finally {
        if (!cancelled) setLoadingRegions(false);
      }
    };

    void loadRegions();

    return () => {
      cancelled = true;
    };
  }, [currentPlan]);

  const regionsList = useMemo(
    () => dynamicRegions ?? currentPlan?.regions ?? [],
    [dynamicRegions, currentPlan]
  );

  const currentRegion = useMemo(() => {
    return (
      regionsList.find((r) => r.code === selectedRegionCode) ??
      regionsList.find((r) => r.default) ??
      regionsList[0] ??
      null
    );
  }, [regionsList, selectedRegionCode]);

  const isEpayActive =
    paymentSession?.mode === "epay_redirect" || epayConfigured;

  const availableChannels = useMemo<Array<"alipay" | "wxpay" | "crypto">>(() => {
    const out: Array<"alipay" | "wxpay" | "crypto"> = [];
    if (isEpayActive) {
      const raw =
        paymentSession?.enabledChannels && paymentSession.enabledChannels.length > 0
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
  }, [isEpayActive, paymentSession?.enabledChannels, epayChannels, cryptoConfigured]);

  const hasAnyPaymentGateway = isEpayActive || cryptoConfigured;

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsMobileDevice(
        /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent)
      );
    }
  }, []);

  useEffect(() => {
    if (!availableChannels.includes(epayChannel)) {
      setEpayChannel(availableChannels[0] ?? "alipay");
    }
  }, [availableChannels, epayChannel]);

  const currentEpayQrKey = activeOrder
    ? `${activeOrder.orderNo}:${epayChannel}`
    : "";
  const epayQr = currentEpayQrKey ? epayQrCache[currentEpayQrKey] ?? null : null;

  // Automatically fetch inline EPay QR code when checkout modal opens (cached per orderNo + channel)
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
            headers: isInitial ? { "Content-Type": "application/json" } : undefined,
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
            mode: data.mode || "single_wallet",
            depositAddress: data.depositAddress!,
            baseAmountUsd: data.baseAmountUsd || "0.00",
            payAmountUsd: data.payAmountUsd || "0.00",
            status: data.status || "pending",
            confirmations: Number(data.confirmations || 0),
            requiredConfirmations: Number(data.requiredConfirmations || 6),
            detectedNetwork: data.detectedNetwork,
            detectedToken: data.detectedToken,
            txHash: data.txHash,
            explorerUrl: data.explorerUrl,
            qrcodeDataUrl: data.qrcodeDataUrl,
            networks: Array.isArray(data.networks) ? data.networks : [],
          },
        }));
      } catch {
        return;
      }
    };

    void loadCrypto(!hasCurrentCryptoCache);
    const pollTimer = setInterval(() => {
      void loadCrypto(false);
    }, 4_000);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
    };
  }, [
    activeOrder?.orderNo,
    activeOrder?.status,
    cryptoConfigured,
    epayChannel,
    hasCurrentCryptoCache,
  ]);

  const totalSeats = currentPlan?.requiresSeatQuantity
    ? Math.max(1, Math.min(200, standardSeats + premiumSeats))
    : 1;

  const totalPriceCny = useMemo(() => {
    if (!currentRegion) return 0;
    if (currentPlan?.requiresSeatQuantity) {
      return Number((currentRegion.priceCny * totalSeats).toFixed(2));
    }
    return currentRegion.priceCny;
  }, [currentPlan, currentRegion, totalSeats]);

  const meta = SERVICE_META[serviceCode];

  const syncLeftSelectionWithCode = (info: VerifiedRedeemInfo) => {
    setServiceCode(info.serviceCode);
    const matchedPlan = plans.find((p) => p.type === info.planType);
    if (matchedPlan) {
      if (info.serviceCode === "chatgpt") {
        setCategory(matchedPlan.category);
      }
      setSelectedPlanType(matchedPlan.type);
    }
    if (info.paymentRegion && info.paymentRegion !== "ANY") {
      setSelectedRegionCode(info.paymentRegion.toUpperCase());
    }
    if (info.seatQuantity && info.seatQuantity > 0) {
      setStandardSeats(info.seatQuantity);
      setPremiumSeats(0);
    }
  };

  const handleVerifyRedeemCode = async (
    rawCode?: string
  ): Promise<VerifiedRedeemInfo | null> => {
    const code = (rawCode ?? redeemInput).trim();
    if (!code) {
      setVerifiedCode(null);
      setRedeemFeedback({ type: "error", text: "请先粘贴兑换卡密" });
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
          text: data.error || "卡密无效或已被使用",
        });
        return null;
      }
      setVerifiedCode(data.codeInfo);
      setRedeemInput(data.codeInfo.code);
      syncLeftSelectionWithCode(data.codeInfo);
      setRedeemFeedback({
        type: "ok",
        text: `已匹配 ${data.codeInfo.planName}（${
          data.codeInfo.paymentRegion === "ANY"
            ? "不限地区"
            : `${data.codeInfo.paymentRegion} 区`
        }）`,
      });
      return data.codeInfo;
    } catch {
      setVerifiedCode(null);
      setRedeemFeedback({ type: "error", text: "网络异常，校验失败" });
      return null;
    } finally {
      setCheckingCode(false);
    }
  };

  const handlePasteRedeemCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const cleaned = text.trim();
        setRedeemInput(cleaned);
        void handleVerifyRedeemCode(cleaned);
      }
    } catch {
      setRedeemFeedback({
        type: "error",
        text: "请直接在输入框 Ctrl+V 粘贴卡密",
      });
    }
  };

  const handleSelectService = (nextService: ServiceCode) => {
    setServiceCode(nextService);
    setCategory("subscription");
    setCredentialInput("");
    setFeedback(null);
    const firstPlan = plans.find(
      (p) => p.serviceCode === nextService && p.category === "subscription"
    );
    if (firstPlan) {
      setSelectedPlanType(firstPlan.type);
      onTrackPlanView?.(firstPlan, firstPlan.regions[0]?.code);
    }
  };

  const handleSelectCategory = (nextCategory: PlanCategory) => {
    setCategory(nextCategory);
    setFeedback(null);
    const firstPlan = plans.find(
      (p) => p.serviceCode === serviceCode && p.category === nextCategory
    );
    if (firstPlan) {
      setSelectedPlanType(firstPlan.type);
      onTrackPlanView?.(firstPlan, firstPlan.regions[0]?.code);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setCredentialInput(text);
        setFeedback(null);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "浏览器未授予剪贴板权限，请直接在输入框内 Ctrl+V 粘贴。",
      });
    }
  };

  const handleFormatJson = () => {
    if (!credentialInput.trim()) return;
    try {
      const parsed = JSON.parse(credentialInput);
      setCredentialInput(JSON.stringify(parsed, null, 2));
      setFeedback({ type: "info", text: "JSON 格式校验通过，已自动格式化。" });
    } catch {
      setFeedback({
        type: "error",
        text: "当前内容不是合法的 JSON 格式，请检查是否完整复制。",
      });
    }
  };

  const handleCheckout = async () => {
    if (purchaseMode === "redeem") {
      const trimmedCode = redeemInput.trim();
      if (!trimmedCode) {
        setRedeemFeedback({ type: "error", text: "请先粘贴兑换卡密" });
        return;
      }
      let codeToUse = verifiedCode;
      if (!codeToUse || codeToUse.code !== trimmedCode.toUpperCase()) {
        codeToUse = await handleVerifyRedeemCode(trimmedCode);
        if (!codeToUse) return;
      }
      if (!credentialInput.trim()) {
        setFeedback({
          type: "error",
          text: `请先粘贴${SERVICE_META[codeToUse.serviceCode].credentialTitle}后再支付开通。`,
        });
        return;
      }
      if (!authorized) {
        setFeedback({
          type: "error",
          text: "请先勾选确认授权本次自动订阅。",
        });
        return;
      }
      if (
        codeToUse.serviceCode === "chatgpt" ||
        codeToUse.serviceCode === "google-one"
      ) {
        try {
          JSON.parse(credentialInput);
        } catch {
          setFeedback({
            type: "error",
            text: "请粘贴合法的完整 JSON 凭证，避免因格式错误导致开通失败。",
          });
          return;
        }
      }

      setFeedback(null);
      const redeemed = await onRedeemCode({
        code: codeToUse.code,
        credentialRaw: credentialInput.trim(),
        paymentRegion:
          codeToUse.paymentRegion === "ANY" ? currentRegion?.code : undefined,
      });
      if (redeemed) {
        setCredentialInput("");
        setRedeemInput("");
        setVerifiedCode(null);
        setRedeemFeedback(null);
      }
      return;
    }

    if (!currentPlan || !currentRegion) return;

    const trimmedCred = credentialInput.trim();
    if (trimmedCred && (serviceCode === "chatgpt" || serviceCode === "google-one")) {
      try {
        JSON.parse(trimmedCred);
      } catch {
        setFeedback({
          type: "error",
          text: "请粘贴合法的完整 JSON 凭证，或清空后直接先付款再激活。",
        });
        return;
      }
    }

    setFeedback(null);
    const created = await onCreateOrder({
      plan: currentPlan,
      region: currentRegion,
      totalPriceCny,
      seatQuantity: currentPlan.requiresSeatQuantity ? totalSeats : undefined,
      seatConfiguration: currentPlan.requiresSeatQuantity
        ? `${standardSeats}-${premiumSeats}`
        : undefined,
      credentialRaw: trimmedCred || undefined,
    });
    if (created) {
      setCredentialInput("");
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
      setFeedback({
        type: "info",
        text: `获取链接：${url}`,
      });
    }
  };

  const handleCopyOrderNo = async (orderNo: string) => {
    try {
      await navigator.clipboard.writeText(orderNo);
      setCopiedOrderNo(true);
      setTimeout(() => setCopiedOrderNo(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left main configuration card */}
      <section className="soft-card rounded-3xl p-5 sm:p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#141915]">
                配置自动订阅任务
              </h2>
              <p className="text-xs text-neutral-500">
                选好套餐与地区、粘贴目标账号凭证，支付本单金额后立即自动开通
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoOrders}
            className="inline-flex items-center gap-1 rounded-full border border-[#e4e9e1] bg-[#f8faf7] px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-[#eef2ec]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>查询历史订单</span>
          </button>
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#e8ece5] bg-[#f6f8f5] px-4 py-3 text-xs text-neutral-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" />
          <span>
            账号凭证仅用于创建这笔订单，提交后立即从当前页面清除，服务端仅内存透传不落盘保存。
          </span>
        </div>

        {/* Service selector & ChatGPT sub-category toggle */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-full bg-[#f0f3ee] p-1">
            {SERVICES.map((svc) => {
              const active = serviceCode === svc.code;
              return (
                <button
                  key={svc.code}
                  type="button"
                  onClick={() => handleSelectService(svc.code)}
                  className={`rounded-full px-4 py-1.5 text-xs font-medium transition sm:text-[13px] ${
                    active
                      ? "bg-[#141915] text-white shadow-xs"
                      : "text-neutral-600 hover:text-[#141915]"
                  }`}
                >
                  {svc.label}
                </button>
              );
            })}
          </div>

          {serviceCode === "chatgpt" && (
            <div className="inline-flex items-center rounded-full bg-[#f0f3ee] p-1">
              <button
                type="button"
                onClick={() => handleSelectCategory("subscription")}
                className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                  category === "subscription"
                    ? "bg-[#141915] text-white"
                    : "text-neutral-600 hover:text-[#141915]"
                }`}
              >
                订阅套餐
              </button>
              <button
                type="button"
                onClick={() => handleSelectCategory("credits")}
                className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                  category === "credits"
                    ? "bg-[#141915] text-white"
                    : "text-neutral-600 hover:text-[#141915]"
                }`}
              >
                额度购买
              </button>
            </div>
          )}
        </div>

        {/* Plan cards grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {visiblePlans.map((plan) => {
            const active = currentPlan?.type === plan.type;
            const defaultRegion =
              plan.regions.find((r) => r.default) ?? plan.regions[0];
            return (
              <button
                key={plan.type}
                type="button"
                onClick={() => {
                  setSelectedPlanType(plan.type);
                  setFeedback(null);
                  onTrackPlanView?.(plan, defaultRegion?.code);
                }}
                className={`group relative flex min-h-[104px] flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? "border-[#54b878] bg-[#edf8f0] ring-2 ring-[#54b878]/20"
                    : "border-[#e6ebe3] bg-white hover:border-[#c9d6c6] hover:bg-[#fafcf9]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-semibold text-[#141915]">
                      {plan.name}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {plan.billingCycle && (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          {plan.billingCycle}
                        </span>
                      )}
                      {plan.badge && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                          {plan.badge}
                        </span>
                      )}
                      {plan.subBadge && (
                        <span className="rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[10px] text-neutral-600">
                          {plan.subBadge}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                      active
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-neutral-300 bg-white"
                    }`}
                  >
                    {active && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between border-t border-black/5 pt-2">
                  <span className="text-[11px] text-neutral-500">
                    {plan.requiresSeatQuantity ? "单席位" : "单次价"}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-[#141915]">
                    ¥{defaultRegion?.priceCny ?? plan.basePriceCny}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Eligibility warning for 50% off Plus plan */}
        {currentPlan?.type === "chatgptplusplan-50pct-off" && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold">半价套餐购买须知：</span>
              仅限目标 ChatGPT 账号登录官网后已出现「50% Off 半价折扣活动横幅」的用户购买；普通账号无半价资格会导致激活被拒，请直接选上方常规{" "}
              <span className="font-semibold">Plus（PH ¥114）</span>。
            </div>
          </div>
        )}

        {/* Team seat configuration */}
        {currentPlan?.requiresSeatQuantity && (
          <div className="mt-4 rounded-2xl border border-emerald-200/80 bg-[#f6fbf7] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141915]">
                Team 席位配置（总计 1–200 席）
              </span>
              <span className="text-xs text-emerald-700">
                当前配置：{standardSeats}-{premiumSeats}（共 {totalSeats} 席）
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-xl border border-[#e4e9e1] bg-white px-3.5 py-2 text-xs">
                <span className="text-neutral-600">标准席位数</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={standardSeats}
                  onChange={(e) =>
                    setStandardSeats(
                      Math.max(1, Math.min(200, Number(e.target.value) || 1))
                    )
                  }
                  className="w-20 rounded-lg border border-[#dce3d8] px-2 py-1 text-right font-semibold tabular-nums text-[#141915] focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-[#e4e9e1] bg-white px-3.5 py-2 text-xs">
                <span className="text-neutral-600">高级席位数</span>
                <input
                  type="number"
                  min={0}
                  max={199}
                  value={premiumSeats}
                  onChange={(e) =>
                    setPremiumSeats(
                      Math.max(0, Math.min(199, Number(e.target.value) || 0))
                    )
                  }
                  className="w-20 rounded-lg border border-[#dce3d8] px-2 py-1 text-right font-semibold tabular-nums text-[#141915] focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>
          </div>
        )}

        {/* ChatGPT upgrade tip */}
        {serviceCode === "chatgpt" && category === "subscription" && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#e8ece5] bg-[#f7f9f6] px-4 py-2.5 text-xs text-neutral-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
            <span>
              结算币种与当前订阅一致时，选择更高档套餐（如 Plus → Pro 100）并提交，系统可自动按官方差价完成升级。
            </span>
          </div>
        )}

        {/* Payment region selector */}
        {currentPlan && (
          <div className="mt-5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-neutral-600">
                <span>付款地区</span>
                {loadingRegions && (
                  <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
                )}
              </span>
              <span className="text-[11px] text-neutral-400">
                {apiMode === "live"
                  ? "已实时同步上游可用地区"
                  : "不同地区官方定价不同，推荐使用绿色默认区"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {regionsList.map((region) => {
                const active = currentRegion?.code === region.code;
                return (
                  <button
                    key={region.code}
                    type="button"
                    onClick={() => setSelectedRegionCode(region.code)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800 shadow-2xs"
                        : "border-[#e2e8df] bg-white text-neutral-700 hover:border-neutral-400"
                    }`}
                  >
                    <span className="font-semibold">{region.label}</span>
                    <span className="text-neutral-300">·</span>
                    <span className="tabular-nums">¥{region.priceCny}</span>
                    {region.default && (
                      <span className="rounded-full bg-emerald-600/10 px-1.5 py-0.5 text-[10px] text-emerald-700">
                        推荐
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct payment: pay-first friendly banner; Redeem mode: immediate credential input */}
        {purchaseMode === "direct" ? (
          <div className="mt-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#141915]">
                  先扫码付款，再按引导粘贴凭证激活（无需提前准备）
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-600">
                  1. 直接点击右侧「立即支付」扫码完成付款，系统会永久保存您的订单；
                  <br />
                  2. 付款成功后，页面自动弹出「一键跳转获取 {meta.credentialBarLabel}」，复制粘贴点击激活即可 30 秒自动开通。
                </p>
              </div>
            </div>
          </div>
        ) : (
        <div className="mt-5 overflow-hidden rounded-2xl border border-[#dfe5dc] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#161b17] px-4 py-2.5 text-white">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              <span>{meta.credentialBarLabel}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {meta.quickLinkUrl && (
                <>
                  <a
                    href={meta.quickLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-emerald-500"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>{meta.quickLinkLabel || "一键跳转"}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyQuickLink(meta.quickLinkUrl!)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-neutral-100 transition hover:bg-white/20"
                  >
                    {copiedQuickLink ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedQuickLink ? "已复制链接" : "复制链接"}</span>
                  </button>
                </>
              )}
              {meta.showExtensionDownload && (
                <a
                  href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-emerald-500"
                >
                  <Download className="h-3 w-3" />
                  <span>下载扩展程序</span>
                </a>
              )}
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-neutral-100 transition hover:bg-white/20"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>粘贴</span>
              </button>
              {meta.supportsJsonFormat && (
                <button
                  type="button"
                  onClick={handleFormatJson}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-neutral-100 transition hover:bg-white/20"
                >
                  <Code2 className="h-3 w-3" />
                  <span>格式化 JSON</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4">
            <label className="mb-2 block text-xs font-semibold text-[#141915]">
              {meta.credentialTitle}
            </label>
            <textarea
              rows={5}
              value={credentialInput}
              onChange={(e) => {
                setCredentialInput(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder={meta.credentialPlaceholder}
              className="w-full resize-y rounded-xl border border-[#e3e8e0] bg-[#fafcf9] p-3 font-mono text-xs leading-relaxed text-[#141915] placeholder:font-sans placeholder:text-neutral-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />

            {feedback && (
              <div
                className={`mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
                  feedback.type === "error"
                    ? "bg-red-50 text-red-700"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Collapsible guide + direct quick actions */}
            <div className="mt-3 rounded-xl border border-[#e8ece5] bg-[#fafbf9]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                <button
                  type="button"
                  onClick={() => setGuideOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-left text-xs font-medium text-neutral-700 hover:text-[#141915]"
                >
                  {guideOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-neutral-500" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-neutral-500" />
                  )}
                  <span>{meta.guideTitle}</span>
                  <span className="text-[11px] font-normal text-neutral-400">
                    ({guideOpen ? "收起" : "步骤说明"})
                  </span>
                </button>

                {meta.quickLinkUrl && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyQuickLink(meta.quickLinkUrl!)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141915] transition hover:border-emerald-500 hover:bg-emerald-50"
                    >
                      {copiedQuickLink ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3 text-neutral-500" />
                      )}
                      <span>{copiedQuickLink ? "已复制" : "复制链接"}</span>
                    </button>
                    <a
                      href={meta.quickLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#141915] px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-neutral-800"
                    >
                      <ExternalLink className="h-3 w-3 text-emerald-400" />
                      <span>一键跳转</span>
                    </a>
                  </div>
                )}
              </div>
              {guideOpen && (
                <ol className="space-y-1.5 border-t border-[#e8ece5] px-4 py-3 text-xs text-neutral-600">
                  {meta.guideSteps.map((step, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-semibold text-emerald-800">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
        )}
      </section>

      {/* Right summary & direct checkout card */}
      <aside className="lg:col-span-4">
        <div className="mint-summary-card sticky top-6 rounded-3xl border border-[#d6e8da] p-5 shadow-xs sm:p-6">
          <div className="flex items-center gap-3 pb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-emerald-600 shadow-2xs ring-1 ring-emerald-200/70">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#141915]">
                费用与支付
              </h3>
              <p className="text-xs text-neutral-600">
                一单一口价，支付后自动完成订阅开通
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-emerald-900/10 pt-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-neutral-500">目标平台</span>
              <span className="font-semibold text-[#141915]">{meta.label}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-neutral-500">订阅套餐</span>
              <span className="font-semibold text-[#141915]">
                {currentPlan?.name ?? ""}
                {currentPlan?.requiresSeatQuantity ? ` × ${totalSeats} 席` : ""}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-neutral-500">付款地区</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200">
                {currentRegion?.code ?? "-"}
              </span>
            </div>
          </div>

          {/* Payment Method Selector inside right checkout card */}
          <div className="mt-4">
            <div className="mb-2 text-[11px] font-medium text-neutral-500">
              选择支付方式
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#cfe2d3] bg-white/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setPurchaseMode("direct");
                  setRedeemFeedback(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  purchaseMode === "direct"
                    ? "bg-[#141915] text-white shadow-2xs"
                    : "text-neutral-600 hover:bg-white hover:text-[#141915]"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>直接支付</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPurchaseMode("redeem");
                  setFeedback(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  purchaseMode === "redeem"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-neutral-600 hover:bg-white hover:text-[#141915]"
                }`}
              >
                <Ticket className="h-3.5 w-3.5" />
                <span>卡密兑换</span>
              </button>
            </div>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {purchaseMode === "direct" ? (
              <div className="rounded-2xl border border-white/80 bg-white/90 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-neutral-500">本单应付金额</span>
                  <span className="text-3xl font-bold tabular-nums text-[#141915]">
                    ¥{totalPriceCny.toFixed(2)}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                  已含官方通道费用与自动代付服务费，无需预存余额，付完即充。
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-200/90 bg-white/95 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#141915]">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                    <span>粘贴兑换卡密</span>
                  </span>
                  <button
                    type="button"
                    onClick={handlePasteRedeemCode}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#f3f7f2] px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-emerald-50 hover:text-emerald-700"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>粘贴</span>
                  </button>
                </div>

                <div className="mt-2 flex gap-1.5">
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
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleVerifyRedeemCode();
                      }
                    }}
                    placeholder="OC-GPT-PH-XXXX-XXXX"
                    className="min-w-0 flex-1 rounded-xl border border-[#d6e4d8] bg-[#fafcf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    disabled={checkingCode || !redeemInput.trim()}
                    onClick={() => void handleVerifyRedeemCode()}
                    className="shrink-0 rounded-xl border border-[#cfe2d3] bg-white px-2.5 py-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    {checkingCode ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "校验"
                    )}
                  </button>
                </div>

                {redeemFeedback ? (
                  <div
                    className={`mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${
                      redeemFeedback.type === "ok"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {redeemFeedback.type === "ok" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{redeemFeedback.text}</span>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                    粘贴对应套餐与地区的卡密即可直接抵扣支付，校验后将自动同步左侧规格。
                  </p>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-emerald-200/80 bg-[#e6f5ea]/75 px-3.5 py-2.5 text-[11px] text-emerald-900">
              支付成功后会自动生成订单号，若遇网络刷新可随时在「订单查询」中查看进度。
            </div>
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2 text-[11px] text-neutral-600">
            <input
              type="checkbox"
              checked={authorized}
              onChange={(e) => setAuthorized(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-neutral-300 accent-emerald-600"
            />
            <span>
              我已核对套餐与地区，确认已获得目标账号合法授权并同意本次自动订阅。
            </span>
          </label>

          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              disabled={submittingOrder || (purchaseMode === "redeem" && !redeemInput.trim())}
              onClick={handleCheckout}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold text-white shadow-xs transition disabled:opacity-60 ${
                purchaseMode === "redeem"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-[#141915] hover:bg-neutral-800"
              }`}
            >
              {submittingOrder ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : purchaseMode === "redeem" ? (
                <Ticket className="h-4 w-4" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              <span>
                {submittingOrder
                  ? purchaseMode === "redeem"
                    ? "正在核销卡密并开通…"
                    : "正在创建订单…"
                  : purchaseMode === "redeem"
                  ? "使用卡密支付并自动开通"
                  : `去支付 ¥${totalPriceCny.toFixed(2)} 并自动开通`}
              </span>
            </button>

            <button
              type="button"
              onClick={onGoOrders}
              className="flex w-full items-center justify-center gap-1 rounded-2xl border border-[#cfe2d3] bg-white/75 px-4 py-2.5 text-xs font-medium text-neutral-700 transition hover:bg-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>查询历史订单</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Checkout & Live Order Progress Modal */}
      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#e4e9e1] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  {activeOrder.status === "pending_payment"
                    ? "第 1 步 · 扫码支付本单"
                    : activeOrder.status === "awaiting_credential"
                    ? "第 2 步 · 填凭证立即激活"
                    : "订单实时进度"}
                </span>
                <h3 className="mt-0.5 text-lg font-semibold text-[#141915]">
                  {activeOrder.planName} ({activeOrder.paymentRegion})
                </h3>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="font-mono text-xs text-neutral-500">
                    {activeOrder.orderNo}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyOrderNo(activeOrder.orderNo)}
                    className="inline-flex items-center gap-0.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600 hover:bg-neutral-200"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    <span>{copiedOrderNo ? "已复制" : "复制"}</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissActiveOrder}
                className="rounded-full p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step 1: EPay Redirect or Local Demo Checkout */}
            {activeOrder.status === "pending_payment" && (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-[#e6ebe3] bg-[#f8faf7] p-5 text-center">
                  {epayChannel === "crypto" ? (
                    (() => {
                      const payUsd = currentCryptoSession?.payAmountUsd || "--";
                      const [uInt, uDec = "00"] = payUsd.split(".");
                      const hasMicroTail = uDec.length > 2;
                      return (
                        <div>
                          <div className="text-xs font-medium text-neutral-600">
                            {hasMicroTail
                              ? "本单精确应付 USDT / USDC（含 4 位防撞单尾数，请按精确数字转入）"
                              : "订单应付 USDT / USDC（多链自动识别到账）"}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="text-3xl font-bold tabular-nums text-[#141915]">
                              {payUsd === "--" ? (
                                `¥${activeOrder.amountCny.toFixed(2)}`
                              ) : (
                                <>
                                  {uInt}
                                  <span
                                    className={
                                      hasMicroTail
                                        ? "text-red-600 underline decoration-2 underline-offset-4"
                                        : "text-[#141915]"
                                    }
                                  >
                                    .{uDec}
                                  </span>{" "}
                                  <span className="text-base font-semibold text-emerald-700">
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
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-2xs transition hover:bg-emerald-50"
                              >
                                {copiedMoney ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedMoney ? "已复制数量" : "复制数量"}</span>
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
                          <div className="text-xs font-medium text-neutral-600">
                            {isLockedQr
                              ? "订单应付金额（官方收银台已自动锁定金额）"
                              : hasFloatCents
                              ? "本单精确应付金额（含防撞单尾数，切勿少输尾数！）"
                              : "本单精确应付金额"}
                          </div>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <div className="text-3xl font-bold tabular-nums text-[#141915]">
                              ¥{intPart}
                              <span
                                className={
                                  !isLockedQr && hasFloatCents
                                    ? "text-red-600 underline decoration-2 underline-offset-4"
                                    : "text-[#141915]"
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
                                    await navigator.clipboard.writeText(displayMoney);
                                    setCopiedMoney(true);
                                    setTimeout(() => setCopiedMoney(false), 1800);
                                  } catch {
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-2xs transition hover:bg-emerald-50"
                              >
                                {copiedMoney ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedMoney ? "已复制金额" : "复制金额"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  )}

                  {hasAnyPaymentGateway ? (
                    <div className="mt-4 space-y-3">
                      {availableChannels.length > 1 ? (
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
                              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "alipay"
                                  ? "bg-[#141915] text-white"
                                  : "border border-[#dce4d9] bg-white text-neutral-700 hover:bg-neutral-50"
                              }`}
                            >
                              支付宝扫码
                            </button>
                          )}
                          {availableChannels.includes("wxpay") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("wxpay")}
                              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "wxpay"
                                  ? "bg-emerald-600 text-white"
                                  : "border border-[#dce4d9] bg-white text-neutral-700 hover:bg-neutral-50"
                              }`}
                            >
                              微信扫码
                            </button>
                          )}
                          {availableChannels.includes("crypto") && (
                            <button
                              type="button"
                              onClick={() => setEpayChannel("crypto")}
                              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                epayChannel === "crypto"
                                  ? "bg-emerald-700 text-white"
                                  : "border border-[#dce4d9] bg-white text-neutral-700 hover:bg-neutral-50"
                              }`}
                            >
                              USDT / USDC
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#141915] px-3.5 py-1 text-xs font-semibold text-white">
                          <span>
                            {availableChannels[0] === "crypto"
                              ? "USDT / USDC 扫码支付"
                              : availableChannels[0] === "wxpay"
                              ? "微信扫码支付"
                              : "支付宝扫码支付"}
                          </span>
                        </div>
                      )}

                      {epayChannel === "crypto" ? (
                        <div className="space-y-3 pt-1">
                          <div className="rounded-2xl border border-[#dce4d9] bg-white p-4 text-left">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <span className="flex items-center -space-x-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/payout/usdc.svg"
                                    width={22}
                                    height={22}
                                    alt="USDC"
                                    className="size-5.5 rounded-full ring-2 ring-white"
                                  />
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/payout/usdt.svg"
                                    width={22}
                                    height={22}
                                    alt="USDT"
                                    className="size-5.5 rounded-full ring-2 ring-white"
                                  />
                                </span>
                                <div>
                                  <div className="text-xs font-semibold text-[#141915]">
                                    Web3 钱包直连支付（USDT / USDC）
                                  </div>
                                  <div className="text-[11px] text-neutral-500">
                                    支持 8 条 EVM 主网 · 免代币 Approve 授权
                                  </div>
                                </div>
                              </div>
                              <span className="flex shrink-0 items-center">
                                <span className="relative z-30 flex size-6 items-center justify-center overflow-hidden rounded-full bg-[#fffaf5] ring-2 ring-white">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/wallets/metamask-fox.svg"
                                    width={15}
                                    height={14}
                                    alt=""
                                  />
                                </span>
                                <span className="relative z-20 -ml-2 flex size-6 overflow-hidden rounded-full ring-2 ring-white">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/wallets/okx.svg"
                                    width={24}
                                    height={24}
                                    alt=""
                                  />
                                </span>
                                <span className="relative z-10 -ml-2 flex size-6 overflow-hidden rounded-full ring-2 ring-white">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/brand/wallets/binance.svg"
                                    width={24}
                                    height={24}
                                    alt=""
                                  />
                                </span>
                              </span>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {[
                                { id: "base", label: "Base", icon: "/brand/payout/base.svg" },
                                { id: "arbitrum", label: "Arbitrum", icon: "/brand/payout/arbitrum.svg" },
                                { id: "bsc", label: "BNB Chain", icon: "/brand/wallets/binance.svg" },
                                { id: "polygon", label: "Polygon", icon: "/brand/payout/polygon.svg" },
                                { id: "optimism", label: "Optimism", icon: "/brand/payout/optimism.svg" },
                                { id: "ethereum", label: "Ethereum", icon: "/brand/payout/ethereum.svg" },
                              ].map((c) => (
                                <span
                                  key={c.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-700"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={c.icon}
                                    width={12}
                                    height={12}
                                    alt=""
                                    className="size-3 rounded-full object-contain"
                                  />
                                  <span>{c.label}</span>
                                </span>
                              ))}
                            </div>
                          </div>

                          <a
                            href={`/pay/crypto?orderNo=${encodeURIComponent(
                              activeOrder.orderNo
                            )}`}
                            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#141915] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-neutral-800"
                          >
                            <span>前往加密收银台扫码付款</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>

                          <p className="text-center text-[11px] text-neutral-500">
                            免连接钱包，直接使用交易所或任意手机钱包扫码/复制专属地址转入（8 链通用多笔累计，少付可补差，多付可退差）。
                          </p>
                        </div>
                      ) : (
                        <>
                      <div className="relative mx-auto flex min-h-[212px] w-56 flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#dce4d9] bg-white p-3">
                        {loadingEpayQr ? (
                          <div className="flex flex-col items-center gap-2 text-xs text-neutral-500">
                            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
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
                            <div
                              className={`mt-1.5 text-[11px] font-semibold ${
                                epayQr.fixedAmountMatched
                                  ? "text-emerald-700"
                                  : "text-red-600"
                              }`}
                            >
                              {epayQr.fixedAmountMatched
                                ? `金额已锁定 ¥${epayQr.money}，扫码直接支付`
                                : `付款时请准确输入：${epayQr.money} 元`}
                            </div>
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
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-[#f8faf7] px-2.5 py-1 text-[11px] font-medium text-[#141915] hover:bg-neutral-100"
                            >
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
                            onClick={() => {
                              if (!epayQr?.fixedAmountMatched && epayQr?.money) {
                                void navigator.clipboard
                                  ?.writeText(epayQr.money)
                                  .catch(() => {});
                                setCopiedMoney(true);
                                setTimeout(() => setCopiedMoney(false), 3000);
                              }
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#1677ff] px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[#0958d9]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>
                              {epayQr.fixedAmountMatched
                                ? epayChannel === "alipay"
                                  ? `一键打开支付宝支付 ¥${epayQr.money}`
                                  : `一键打开支付页面（¥${epayQr.money}）`
                                : epayChannel === "alipay"
                                ? `一键复制 ${epayQr.money} 并打开支付宝付款`
                                : `一键复制 ${epayQr.money} 并打开支付页面`}
                            </span>
                          </a>
                          <p className="text-[11px] leading-relaxed text-neutral-500">
                            {epayQr.fixedAmountMatched ? (
                              <>
                                点击上方按钮直接唤起
                                {epayChannel === "wxpay" ? "微信" : "支付宝"}
                                收银台确认支付{" "}
                                <span className="font-semibold text-[#141915]">
                                  ¥{epayQr.money}
                                </span>
                                ；若浏览器拦截跳转，也可截屏后打开
                                {epayChannel === "wxpay" ? "微信" : "支付宝"}
                                「扫一扫 → 相册」付款。
                              </>
                            ) : (
                              <>
                                点击上方按钮自动复制金额并跳转支付宝，付款框长按粘贴{" "}
                                <span className="font-semibold text-[#141915]">
                                  {epayQr.money}
                                </span>{" "}
                                即可；若浏览器拦截跳转，也可截屏后打开支付宝「扫一扫 → 相册」付款。
                              </>
                            )}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-neutral-500">
                          {epayQr?.fixedAmountMatched ? (
                            <>
                              请打开手机
                              {epayChannel === "wxpay" ? "微信" : "支付宝"}
                              「扫一扫」上方二维码，确认支付{" "}
                              <span className="font-semibold text-[#141915]">
                                ¥{epayQr.money}
                              </span>{" "}
                              后页面 3 秒自动跳转下一步。
                            </>
                          ) : (
                            <>
                              请打开手机
                              {epayChannel === "wxpay" ? "微信" : "支付宝"}
                              「扫一扫」上方二维码，输入{" "}
                              <span className="font-semibold text-[#141915]">
                                {epayQr?.money || activeOrder.amountCny.toFixed(2)}
                              </span>{" "}
                              元付款后页面 3 秒自动跳转下一步。
                            </>
                          )}
                        </p>
                      )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mx-auto mt-4 flex h-40 w-44 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cdd9cb] bg-white text-neutral-500">
                      <QrCode className="h-16 w-16 stroke-[1.4] text-neutral-700" />
                      <span className="mt-2 px-3 text-[11px] leading-snug text-neutral-500">
                        未配置易支付三要素
                        <br />
                        （后台系统设置可一键填入）
                      </span>
                    </div>
                  )}
                </div>

                {(paymentSession?.allowMockPayment ?? siteAllowMockPayment) && (
                  <button
                    type="button"
                    disabled={payingOrder}
                    onClick={() => onConfirmPayment(activeOrder.orderNo)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {payingOrder ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>
                      {payingOrder
                        ? "正在自动补卡并提交上游…"
                        : apiMode === "live"
                        ? "确认已支付（立即自动开通）"
                        : "模拟支付成功（继续演示自动开通）"}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {onCancelOrder ? (
                    <button
                      type="button"
                      disabled={cancellingOrderNo === activeOrder.orderNo}
                      onClick={() => void onCancelOrder(activeOrder.orderNo)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2e7df] bg-white px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                    >
                      {cancellingOrderNo === activeOrder.orderNo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {cancellingOrderNo === activeOrder.orderNo
                          ? "正在取消…"
                          : "取消此订单"}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={onDismissActiveOrder}
                    className="rounded-xl border border-[#e2e7df] bg-[#f8faf7] px-3.5 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100"
                  >
                    暂不支付，换个套餐
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Paid -> Paste Credential to Activate (also supports free self-service retry on failed direct orders) */}
            {(activeOrder.status === "awaiting_credential" ||
              (activeOrder.status === "failed" &&
                activeOrder.paymentMethod === "direct" &&
                activeOrder.subscriptionSucceeded !== true)) && (() => {
              const orderMeta = SERVICE_META[activeOrder.serviceCode];
              const isRetry = activeOrder.status === "failed";
              return (
                <div className="mt-5 space-y-3.5">
                  {isRetry ? (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/80 p-3.5">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                      <div className="text-xs text-red-950">
                        <div className="font-semibold">
                          上次激活未成功（本单已付款，无需重复支付）
                        </div>
                        <p className="mt-0.5 text-[11px] text-red-800/90">
                          原因：{activeOrder.failureMessage || "账号凭证无效或已过期"}
                          <br />
                          请按下方步骤重新复制最新的完整 {orderMeta.credentialBarLabel} 粘贴重试即可。
                        </p>
                      </div>
                    </div>
                  ) : (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    <div className="text-xs text-emerald-950">
                      <div className="font-semibold">
                        付款成功！您的订单已永久保存
                      </div>
                      <p className="mt-0.5 text-[11px] text-emerald-800/90">
                        请按下面 2 步获取并粘贴 {orderMeta.credentialBarLabel}，点击激活即刻 30 秒自动开通（关闭页面也可随时凭订单号在「订单查询」回来激活）。
                      </p>
                      {Number(activeOrder.cryptoOverpaidUsd || "0") > 0.01 && (
                        <p className="mt-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                          多付退差提醒：本单链上累计实收 ${activeOrder.cryptoPaidUsd} USD（多付 +${Number(activeOrder.cryptoOverpaidUsd).toFixed(2)} USD），如需退回多付差额请凭订单号联系右下角在线客服或 Telegram 管理员。
                        </p>
                      )}
                    </div>
                  </div>
                  )}

                  <div className="rounded-2xl border border-[#e4e9e1] bg-[#fafbf9] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#141915]">
                        ① 获取 {orderMeta.credentialBarLabel}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {orderMeta.quickLinkUrl && (
                          <>
                            <a
                              href={orderMeta.quickLinkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>{orderMeta.quickLinkLabel || "一键跳转获取"}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyQuickLink(orderMeta.quickLinkUrl!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2 py-1 text-[11px] font-medium text-[#141915] hover:bg-neutral-50"
                            >
                              <Copy className="h-3 w-3" />
                              <span>{copiedQuickLink ? "已复制" : "复制链接"}</span>
                            </button>
                          </>
                        )}
                        {orderMeta.showExtensionDownload && (
                          <a
                            href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                          >
                            <Download className="h-3 w-3" />
                            <span>下载扩展程序</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <ol className="mt-2 space-y-1 text-[11px] text-neutral-600">
                      {orderMeta.guideSteps.map((step, idx) => (
                        <li key={idx} className="flex gap-1.5">
                          <span className="font-semibold text-emerald-700">
                            {idx + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#141915]">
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
                        className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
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
                      className="w-full resize-y rounded-xl border border-[#dce4d9] bg-[#fafcf9] p-3 font-mono text-xs leading-relaxed text-[#141915] placeholder:font-sans placeholder:text-neutral-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                    {activateFeedback && (
                      <div
                        className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ${
                          activateFeedback.type === "error"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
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
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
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

            {/* Step 3+: Processing / Captcha / Succeeded / Non-retryable Failed */}
            {activeOrder.status !== "pending_payment" &&
              activeOrder.status !== "awaiting_credential" &&
              !(
                activeOrder.status === "failed" &&
                activeOrder.paymentMethod === "direct" &&
                activeOrder.subscriptionSucceeded !== true
              ) && (
              <>
                <div className="mt-5 rounded-2xl border border-[#e8ece5] bg-[#f8faf7] p-4">
                  {(activeOrder.status === "processing" ||
                    activeOrder.status === "queued") && (
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                      <div>
                        <div className="text-sm font-semibold text-[#141915]">
                          支付已确认，正在自动为您开通订阅…
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          系统每 5 秒自动同步开通进度，请勿重复下单。
                        </p>
                      </div>
                    </div>
                  )}

                  {activeOrder.status === "awaiting_captcha" &&
                    activeOrder.captcha && (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                          <div>
                            <div className="text-sm font-semibold text-[#141915]">
                              需要完成人机验证
                            </div>
                            <p className="mt-0.5 text-xs text-neutral-600">
                              上游支付触发人机校验，请点击下方按钮在新窗口完成验证，完成后系统将自动继续开通。
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onCompleteCaptcha(
                              activeOrder.orderNo,
                              activeOrder.captcha!.url
                            )
                          }
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-amber-600"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>完成人机验证（新窗口打开）</span>
                        </button>
                      </div>
                    )}

                  {activeOrder.status === "captcha_submitted" && (
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                      <div>
                        <div className="text-sm font-semibold text-[#141915]">
                          验证已提交，正在确认最终支付结果…
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          预计 5–15 秒内返回最终结果。
                        </p>
                      </div>
                    </div>
                  )}

                  {activeOrder.status === "succeeded" && (
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      <div>
                        <div className="text-sm font-semibold text-emerald-800">
                          订阅开通成功！
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-600">
                          本单金额 ¥{activeOrder.amountCny.toFixed(2)}，已自动处理完毕。请刷新目标账号查看会员状态。
                        </p>
                      </div>
                    </div>
                  )}

                  {activeOrder.status === "failed" && (
                    <div className="flex items-start gap-3">
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                      <div>
                        <div className="text-sm font-semibold text-red-800">
                          订阅开通失败
                        </div>
                        <p className="mt-0.5 text-xs text-red-700">
                          {activeOrder.failureMessage ||
                            "上游未能完成开通，请核对凭证后重试或联系客服处理。"}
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
                    className="rounded-xl border border-[#e4e9e1] px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    前往订单查询
                  </button>
                  <button
                    type="button"
                    onClick={onDismissActiveOrder}
                    className="rounded-xl bg-[#141915] px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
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
