"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  ExternalLink,
  History,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  XCircle,
} from "lucide-react";
import { SupportChatWidget } from "@/components/SupportChatWidget";
import { UiThemePreset } from "@/components/TopNav";
import {
  GOOGLE_EXTENSION_DOWNLOAD_URL,
  SERVICE_META,
} from "@/lib/catalog";
import { ServiceCode, SubscriptionOrder } from "@/types/subscription";

const LOCAL_ORDERS_KEY = "orbitpay.my_order_nos";
const LOCAL_ORDER_CLAIMS_KEY = "orbitpay.order_claims";
const LOCAL_BRANDING_CACHE_KEY = "orbitpay.site_branding_v2";

interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

interface SiteBrandingInfo {
  brandName: string;
  logoUrl: string;
  defaultTheme: UiThemePreset;
  mascotUrl?: string;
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

interface CredentialCheckState {
  status: "empty" | "valid" | "warn" | "error";
  label: string;
}

// 【功能】校验主题标识是否合法
function isValidThemePreset(val: unknown): val is UiThemePreset {
  return (
    val === "obsidian" ||
    val === "stone" ||
    val === "emerald" ||
    val === "dafeiyu"
  );
}

// 【功能】读取本地存储的订单号列表
function readSavedOrderNos(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x) => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

// 【功能】将订单号写入本地历史列表
function saveOrderNoLocally(orderNo: string) {
  if (typeof window === "undefined" || !orderNo) return;
  try {
    const existing = readSavedOrderNos();
    const next = [orderNo, ...existing.filter((x) => x !== orderNo)].slice(
      0,
      50
    );
    window.localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(next));
  } catch {}
}

// 【功能】读取本地存储的订单认领签名表
function readSavedOrderClaims(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_ORDER_CLAIMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

// 【功能】保存单笔订单认领签名到本地
function saveOrderClaimLocally(orderNo: string, claimToken?: string) {
  if (typeof window === "undefined" || !orderNo || !claimToken) return;
  try {
    const claims = readSavedOrderClaims();
    claims[orderNo] = claimToken;
    const entries = Object.entries(claims).slice(-50);
    window.localStorage.setItem(
      LOCAL_ORDER_CLAIMS_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {}
}

// 【功能】在浏览器本地预检用户粘贴的 Session / Cookie 格式并提取账号提示
function inspectCredentialLocally(
  serviceCode: ServiceCode,
  rawText: string
): CredentialCheckState {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { status: "empty", label: "等待粘贴凭证内容" };
  }

  if (serviceCode === "chatgpt") {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { status: "error", label: "JSON 结构不正确，请全选复制完整内容" };
      }
      if (Object.keys(parsed).length === 0) {
        return {
          status: "error",
          label: "检测到空对象 {}：请先在浏览器登录 chatgpt.com 后再刷新获取页",
        };
      }
      const userObj =
        parsed.user && typeof parsed.user === "object"
          ? (parsed.user as Record<string, unknown>)
          : undefined;
      const email =
        typeof userObj?.email === "string"
          ? userObj.email
          : typeof parsed.email === "string"
          ? parsed.email
          : "";
      const hasToken =
        typeof parsed.accessToken === "string" && parsed.accessToken.length > 16;
      if (hasToken && email) {
        return {
          status: "valid",
          label: `格式校验通过 · 已识别账号 ${email}`,
        };
      }
      if (hasToken) {
        return { status: "valid", label: "Session JSON 格式校验通过" };
      }
      return {
        status: "warn",
        label: "未检测到 accessToken，请确认已登录 ChatGPT 并复制完整内容",
      };
    } catch {
      return {
        status: "error",
        label: "不是完整的 JSON（须以 { 开头、以 } 结尾），请全选复制后重试",
      };
    }
  }

  if (serviceCode === "google-one") {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object") {
        return { status: "error", label: "Google Cookie JSON 格式无效" };
      }
      const email = typeof parsed.email === "string" ? parsed.email : "";
      if (email) {
        return {
          status: "valid",
          label: `格式校验通过 · 已识别 Google 账号 ${email}`,
        };
      }
      return { status: "valid", label: "JSON 格式校验通过" };
    } catch {
      return {
        status: "error",
        label: "不是完整的 JSON，请使用官方扩展一键导出后直接粘贴",
      };
    }
  }

  if (trimmed.length < 16) {
    return { status: "warn", label: "凭据长度偏短，请确认已复制完整 sso 凭据" };
  }
  return { status: "valid", label: `已就绪（共 ${trimmed.length} 字符）` };
}

// 【功能】渲染不同平台对应的官方模型矢量图标
function renderServiceIcon(serviceCode: ServiceCode) {
  if (serviceCode === "chatgpt") {
    return (
      <span
        style={{
          background: "linear-gradient(180deg, #16B884 0%, #0E8E65 100%)",
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] shadow-sm ring-1 ring-black/6"
      >
        <img
          src="/brand/models/openai-white.svg"
          alt="OpenAI"
          className="h-6.5 w-6.5 object-contain"
        />
      </span>
    );
  }
  if (serviceCode === "grok") {
    return (
      <span
        style={{
          background: "linear-gradient(180deg, #2C2C2E 0%, #111113 100%)",
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] shadow-sm ring-1 ring-black/10"
      >
        <img
          src="/brand/models/grok-white.svg"
          alt="xAI Grok"
          className="h-6.5 w-6.5 object-contain"
        />
      </span>
    );
  }
  return (
    <span
      style={{
        background: "linear-gradient(180deg, #FFFFFF 0%, #F0F5FF 100%)",
      }}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] shadow-sm ring-1 ring-black/8"
    >
      <img
        src="/brand/models/gemini-color.svg"
        alt="Google Gemini"
        className="h-6.5 w-6.5 object-contain"
      />
    </span>
  );
}

// 【功能】宽屏双栏凭证激活与卡密兑换工作台核心视图
function ActivateWorkspaceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryOrderNo = searchParams.get("orderNo")?.trim() || "";
  const queryMode = searchParams.get("mode")?.trim() || "";

  const [workspaceMode, setWorkspaceMode] = useState<"order" | "redeem">(
    queryMode === "redeem" && !queryOrderNo ? "redeem" : "order"
  );
  const [theme, setTheme] = useState<UiThemePreset>("stone");
  const [siteBranding, setSiteBranding] = useState<SiteBrandingInfo>({
    brandName: "",
    logoUrl: "",
    defaultTheme: "stone",
  });
  const [siteContacts, setSiteContacts] = useState<SiteContactItem[]>([]);
  const [aiSupportEnabled, setAiSupportEnabled] = useState(false);
  const [apiMode, setApiMode] = useState<"live" | "demo" | "fallback">("live");

  const [order, setOrder] = useState<SubscriptionOrder | null>(null);
  const [recentOrders, setRecentOrders] = useState<SubscriptionOrder[]>([]);
  const [loadingOrder, setLoadingOrder] = useState<boolean>(Boolean(queryOrderNo));
  const [lookupInput, setLookupInput] = useState<string>(queryOrderNo);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [credentialText, setCredentialText] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "info" | "ok";
    text: string;
  } | null>(null);

  const [redeemInput, setRedeemInput] = useState<string>("");
  const [checkingCode, setCheckingCode] = useState<boolean>(false);
  const [verifiedCode, setVerifiedCode] = useState<VerifiedRedeemInfo | null>(
    null
  );
  const [redeemHint, setRedeemHint] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [copiedOrderNo, setCopiedOrderNo] = useState(false);
  const [copiedQuickLink, setCopiedQuickLink] = useState(false);

  useEffect(() => {
    if (queryMode === "redeem" && !queryOrderNo) {
      setWorkspaceMode("redeem");
    } else if (queryOrderNo) {
      setWorkspaceMode("order");
      setLookupInput(queryOrderNo);
    }
  }, [queryMode, queryOrderNo]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = window.localStorage.getItem(LOCAL_BRANDING_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as Partial<SiteBrandingInfo>;
          const defTheme = isValidThemePreset(parsed.defaultTheme)
            ? parsed.defaultTheme
            : "stone";
          setSiteBranding({
            brandName: parsed.brandName || "",
            logoUrl: parsed.logoUrl || "",
            defaultTheme: defTheme,
            mascotUrl: parsed.mascotUrl || "",
          });
          setTheme(defTheme);
          document.documentElement.setAttribute("data-theme", defTheme);
        }
      } catch {}
    }

    fetch("/api/site-config", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (data: {
          branding?: Partial<SiteBrandingInfo>;
          contacts?: SiteContactItem[];
          aiSupportEnabled?: boolean;
        }) => {
          if (data.branding) {
            const defTheme = isValidThemePreset(data.branding.defaultTheme)
              ? data.branding.defaultTheme
              : "stone";
            const nextBrand: SiteBrandingInfo = {
              brandName: data.branding.brandName || "",
              logoUrl: data.branding.logoUrl || "",
              defaultTheme: defTheme,
              mascotUrl: data.branding.mascotUrl || "",
            };
            setSiteBranding(nextBrand);
            setTheme(defTheme);
            if (typeof document !== "undefined") {
              document.documentElement.setAttribute("data-theme", defTheme);
            }
          }
          if (Array.isArray(data.contacts)) setSiteContacts(data.contacts);
          if (typeof data.aiSupportEnabled === "boolean") {
            setAiSupportEnabled(data.aiSupportEnabled);
          }
        }
      )
      .catch(() => {});

    fetch("/api/catalog", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { mode?: "live" | "demo" }) => {
        setApiMode(data.mode === "live" ? "live" : "demo");
      })
      .catch(() => {});

    const savedNos = readSavedOrderNos();
    if (savedNos.length > 0) {
      fetch(
        `/api/orders?orderNos=${encodeURIComponent(savedNos.slice(0, 15).join(","))}`,
        { cache: "no-store" }
      )
        .then((r) => r.json())
        .then((data: { orders?: SubscriptionOrder[] }) => {
          if (Array.isArray(data.orders)) {
            setRecentOrders(data.orders);
          }
        })
        .catch(() => {});
    }
  }, []);

  const fetchSingleOrder = useCallback(
    async (targetNo: string, force = false) => {
      const cleaned = targetNo.trim();
      if (!cleaned) return;
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(cleaned)}${force ? "?force=1" : ""}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as {
          order?: SubscriptionOrder;
          error?: string;
        };
        if (!res.ok || !data.order) {
          setLookupError(data.error || "未找到该订单号，请核对 OP- 开头的完整单号");
          return;
        }
        setLookupError(null);
        saveOrderNoLocally(data.order.orderNo);
        setOrder(data.order);
      } catch {
        setLookupError("网络异常，未能读取订单状态");
      } finally {
        setLoadingOrder(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!queryOrderNo) {
      setLoadingOrder(false);
      return;
    }
    setLoadingOrder(true);
    void fetchSingleOrder(queryOrderNo, true);
  }, [queryOrderNo, fetchSingleOrder]);

  useEffect(() => {
    if (!order) return;
    const shouldPoll =
      order.status === "pending_payment" ||
      order.status === "queued" ||
      order.status === "processing" ||
      order.status === "awaiting_captcha" ||
      order.status === "captcha_submitted";
    if (!shouldPoll) return;
    const timer = setInterval(() => {
      void fetchSingleOrder(order.orderNo, false);
    }, 3_000);
    return () => clearInterval(timer);
  }, [order, fetchSingleOrder]);

  const activeServiceCode: ServiceCode =
    workspaceMode === "redeem"
      ? verifiedCode?.serviceCode ?? "chatgpt"
      : order?.serviceCode ?? "chatgpt";

  const activeMeta = SERVICE_META[activeServiceCode];

  const credentialInspection = useMemo(
    () => inspectCredentialLocally(activeServiceCode, credentialText),
    [activeServiceCode, credentialText]
  );

  const effectiveBrandName =
    siteBranding.brandName.trim() ||
    (theme === "dafeiyu" ? "大肥鱼代充" : "OrbitPay");
  const effectiveLogoUrl =
    siteBranding.logoUrl.trim() ||
    (theme === "dafeiyu" ? "/brand/dafeiyu-avatar.webp" : "");

  const handlePasteFromClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        setCredentialText(txt);
        setFeedback(null);
      } else {
        setFeedback({
          type: "info",
          text: "剪贴板为空，请先复制凭证后再点击粘贴",
        });
      }
    } catch {
      setFeedback({
        type: "info",
        text: "浏览器拦截了自动读取剪贴板，请直接在下方大输入框内按 Ctrl+V（Mac 按 ⌘+V / 手机长按）粘贴",
      });
    }
  };

  const handleFormatJson = () => {
    if (!credentialText.trim()) return;
    try {
      const formatted = JSON.stringify(JSON.parse(credentialText.trim()), null, 2);
      setCredentialText(formatted);
      setFeedback(null);
    } catch {
      setFeedback({
        type: "error",
        text: "当前内容不是完整的 JSON 格式（应以 { 开头、} 结尾），请回到获取页全选复制",
      });
    }
  };

  const handleVerifyRedeem = async (
    rawOverride?: string
  ): Promise<VerifiedRedeemInfo | null> => {
    const code = (rawOverride ?? redeemInput).trim();
    if (!code) {
      setRedeemHint({ type: "error", text: "请先输入兑换卡密" });
      return null;
    }
    setCheckingCode(true);
    setRedeemHint(null);
    try {
      const res = await fetch("/api/redeem/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        codeInfo?: VerifiedRedeemInfo;
        error?: string;
      };
      if (!res.ok || !data.codeInfo) {
        setVerifiedCode(null);
        setRedeemHint({
          type: "error",
          text: data.error || "卡密无效或已被核销",
        });
        return null;
      }
      setVerifiedCode(data.codeInfo);
      setRedeemHint({
        type: "ok",
        text: `已识别套餐：${data.codeInfo.planName}（${data.codeInfo.paymentRegion} 区）`,
      });
      return data.codeInfo;
    } catch {
      setRedeemHint({ type: "error", text: "网络异常，卡密校验失败" });
      return null;
    } finally {
      setCheckingCode(false);
    }
  };

  const handleSubmitOrderActivation = async () => {
    if (!order) return;
    const raw = credentialText.trim();
    if (!raw) {
      setFeedback({
        type: "error",
        text: `请先在输入框内粘贴 ${activeMeta.credentialTitle}`,
      });
      return;
    }
    if (credentialInspection.status === "error") {
      setFeedback({ type: "error", text: credentialInspection.label });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const claimToken = readSavedOrderClaims()[order.orderNo];
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderNo)}/activate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionJson: raw, claimToken }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        order?: SubscriptionOrder;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setFeedback({
          type: "error",
          text: data.error || "激活提交失败，请检查凭证是否完整有效",
        });
        return;
      }
      setOrder(data.order);
      setCredentialText("");
      setTimeout(() => {
        void fetchSingleOrder(order.orderNo, true);
      }, 2_000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitRedeemActivation = async () => {
    const trimmedCode = redeemInput.trim();
    if (!trimmedCode) {
      setRedeemHint({ type: "error", text: "请先输入或粘贴兑换卡密" });
      return;
    }
    let info = verifiedCode;
    if (!info || info.code !== trimmedCode.toUpperCase()) {
      info = await handleVerifyRedeem(trimmedCode);
      if (!info) return;
    }
    const raw = credentialText.trim();
    const meta = SERVICE_META[info.serviceCode];
    if (!raw) {
      setFeedback({
        type: "error",
        text: `请先粘贴 ${meta.credentialTitle}`,
      });
      return;
    }
    const check = inspectCredentialLocally(info.serviceCode, raw);
    if (check.status === "error") {
      setFeedback({ type: "error", text: check.label });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: info.code,
          sessionJson: raw,
          authorized: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        order?: SubscriptionOrder;
        claimToken?: string;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setFeedback({
          type: "error",
          text: data.error || "卡密兑换失败，请检查卡密或凭证格式",
        });
        return;
      }
      saveOrderNoLocally(data.order.orderNo);
      saveOrderClaimLocally(data.order.orderNo, data.claimToken);
      setOrder(data.order);
      setCredentialText("");
      setRedeemInput("");
      setVerifiedCode(null);
      setWorkspaceMode("order");
      router.replace(
        `/activate?orderNo=${encodeURIComponent(data.order.orderNo)}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteCaptcha = async (url: string) => {
    if (!order) return;
    if (/^https:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    if (apiMode !== "live") {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderNo)}/pay`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete_demo_captcha" }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        order?: SubscriptionOrder;
      };
      if (data.order) setOrder(data.order);
      setTimeout(() => {
        void fetchSingleOrder(order.orderNo, true);
      }, 1_800);
    }
  };

  const isOrderEditable =
    order &&
    (order.status === "awaiting_credential" ||
      (order.status === "failed" &&
        order.paymentMethod === "direct" &&
        order.subscriptionSucceeded !== true));

  const activatableSavedOrders = useMemo(
    () =>
      recentOrders.filter(
        (o) =>
          o.status === "awaiting_credential" ||
          o.status === "processing" ||
          o.status === "queued" ||
          o.status === "awaiting_captcha" ||
          o.status === "failed"
      ),
    [recentOrders]
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="ios-glass-bar mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-2.5 sm:rounded-full">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="v-surface-muted inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ios-fg)] transition hover:opacity-80"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回商店</span>
            </Link>

            <div className="hidden items-center gap-2 sm:flex">
              {effectiveLogoUrl && (
                <img
                  src={effectiveLogoUrl}
                  alt={effectiveBrandName}
                  className="h-7 w-7 rounded-[8px] object-cover ring-1 ring-black/8"
                />
              )}
              <span className="text-sm font-semibold text-[var(--ios-fg)]">
                {effectiveBrandName} · 自助激活工作台
              </span>
            </div>
          </div>

          <div className="ios-segmented inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setWorkspaceMode("order")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                workspaceMode === "order"
                  ? "ios-segment-active font-semibold"
                  : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>已付订单激活</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode("redeem")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                workspaceMode === "redeem"
                  ? "ios-segment-active font-semibold"
                  : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
              }`}
            >
              <Ticket className="h-3.5 w-3.5" />
              <span>卡密兑换核销</span>
            </button>
          </div>

          <Link
            href="/?tab=orders"
            className="v-surface-muted inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)]"
          >
            <History className="h-3.5 w-3.5" />
            <span>我的订单</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-3.5 pt-6 pb-20 sm:px-6 sm:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="v-badge-sage inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold">
              <Lock className="h-3.5 w-3.5" />
              <span>免账号密码 · 一次性凭证直充 · 充完即焚并自动关闭续费</span>
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-[var(--ios-fg)] sm:text-3xl">
              {workspaceMode === "redeem"
                ? "使用兑换卡密 · 一键开通官方会员"
                : "粘贴一次性充值凭证 · 30 秒自动直充到账"}
            </h1>
          </div>
        </div>

        {workspaceMode === "order" && loadingOrder ? (
          <div className="v-card flex min-h-[340px] flex-col items-center justify-center gap-3 rounded-[28px] p-8">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--ios-accent)]" />
            <span className="text-sm text-[var(--ios-fg-secondary)]">
              正在同步订单状态…
            </span>
          </div>
        ) : workspaceMode === "order" && !order ? (
          <div className="v-card mx-auto max-w-2xl rounded-[28px] p-6 sm:p-8">
            <h2 className="text-lg font-bold text-[var(--ios-fg)]">
              查询已付款订单并继续激活
            </h2>
            <p className="mt-1 text-xs text-[var(--ios-fg-secondary)]">
              输入你的订单号（OP- 开头），即可打开宽屏激活工作台粘贴凭证或查看开通进度
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!lookupInput.trim()) return;
                setLoadingOrder(true);
                router.replace(
                  `/activate?orderNo=${encodeURIComponent(lookupInput.trim())}`
                );
                void fetchSingleOrder(lookupInput.trim(), true);
              }}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ios-fg-tertiary)]" />
                <input
                  type="text"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="粘贴完整订单号，例如 OP-123456-ABCDEF..."
                  className="ios-admin-input w-full rounded-2xl py-3 pr-4 pl-10 font-mono text-xs sm:text-sm"
                />
              </div>
              <button
                type="submit"
                className="v-pill-primary rounded-2xl px-6 py-3 text-sm font-semibold"
              >
                打开激活台
              </button>
            </form>

            {lookupError && (
              <div className="mt-3 flex items-center gap-2 rounded-2xl bg-red-500/10 px-4 py-3 text-xs text-red-600">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{lookupError}</span>
              </div>
            )}

            {activatableSavedOrders.length > 0 && (
              <div className="mt-6">
                <div className="mb-2.5 text-xs font-semibold text-[var(--ios-fg-secondary)]">
                  本机待激活 / 进行中的订单（点击直接进入）
                </div>
                <div className="space-y-2">
                  {activatableSavedOrders.map((item) => (
                    <button
                      key={item.orderNo}
                      type="button"
                      onClick={() => {
                        setOrder(item);
                        router.replace(
                          `/activate?orderNo=${encodeURIComponent(item.orderNo)}`
                        );
                      }}
                      className="ios-cell flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition hover:border-[var(--ios-border-strong)]"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[var(--ios-fg)]">
                          {item.planName} ({item.paymentRegion} 区)
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-[var(--ios-fg-secondary)]">
                          {item.orderNo}
                        </div>
                      </div>
                      <span className="v-badge-sage rounded-full px-3 py-1 text-xs font-semibold">
                        进入激活 →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              {workspaceMode === "order" && order ? (
                <section className="v-card rounded-[28px] p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {renderServiceIcon(order.serviceCode)}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="text-lg font-bold text-[var(--ios-fg)]">
                            {order.planName}
                          </h2>
                          <span className="v-surface-muted shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold text-[var(--ios-fg-secondary)]">
                            {order.paymentRegion} 区
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-mono text-xs text-[var(--ios-fg-secondary)]">
                            {order.orderNo}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(order.orderNo);
                                setCopiedOrderNo(true);
                                setTimeout(() => setCopiedOrderNo(false), 1600);
                              } catch {}
                            }}
                            className="v-surface-muted inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                          >
                            {copiedOrderNo ? (
                              <Check className="h-3 w-3 text-[#34c759]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedOrderNo ? "已复制" : "复制"}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-editorial text-xl font-bold tabular-nums text-[var(--ios-fg)]">
                        ¥{order.amountCny.toFixed(2)}
                      </div>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          order.status === "pending_payment"
                            ? "v-surface-muted text-[var(--ios-fg-secondary)]"
                            : "v-badge-ok"
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>
                          {order.status === "pending_payment"
                            ? "待支付"
                            : "已付款"}
                        </span>
                      </span>
                    </div>
                  </div>

                  {Number(order.cryptoOverpaidUsd || "0") > 0.01 && (
                    <div className="mt-4 rounded-2xl bg-amber-500/12 p-3.5 text-xs text-amber-800">
                      多付退差提醒：链上实收 {order.cryptoPaidUsd} USD（多付 +
                      {Number(order.cryptoOverpaidUsd).toFixed(2)}{" "}
                      USD），开通后可凭订单号找右下角客服原路退差额。
                    </div>
                  )}

                  {order.status === "failed" &&
                    order.paymentMethod === "direct" &&
                    order.subscriptionSucceeded !== true && (
                      <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-red-500/12 p-3.5 text-xs text-red-600">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            上次激活未通过（本单已付款永久保留，无需重复支付）
                          </div>
                          <p className="mt-1 leading-relaxed">
                            失败原因：{order.failureMessage || "凭证无效或已过期"}
                            。请按下方步骤重新复制最新 {activeMeta.credentialBarLabel}{" "}
                            在右侧免费重试。
                          </p>
                        </div>
                      </div>
                    )}

                  <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="ios-cell rounded-2xl px-2.5 py-2.5">
                      <div className="font-semibold text-[#248a3d]">
                        ① 扫码锁单
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                        {order.status === "pending_payment" ? "待付款" : "已完成"}
                      </div>
                    </div>
                    <div
                      className={`ios-cell rounded-2xl px-2.5 py-2.5 ${
                        isOrderEditable
                          ? "ring-1.5 ring-[var(--ios-accent)]"
                          : ""
                      }`}
                    >
                      <div className="font-semibold text-[var(--ios-fg)]">
                        ② 粘贴凭证
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                        {isOrderEditable ? "当前步骤" : "已提交"}
                      </div>
                    </div>
                    <div
                      className={`ios-cell rounded-2xl px-2.5 py-2.5 ${
                        order.status === "succeeded"
                          ? "ring-1.5 ring-[#34c759]"
                          : ""
                      }`}
                    >
                      <div className="font-semibold text-[var(--ios-fg)]">
                        ③ 自动到账
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                        {order.status === "succeeded" ? "已开通" : "约 30 秒"}
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="v-card rounded-[28px] p-5 sm:p-6">
                  <div className="flex items-center gap-2.5">
                    <span className="v-badge-sage flex h-9 w-9 items-center justify-center rounded-xl">
                      <KeyRound className="h-4.5 w-4.5" />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-[var(--ios-fg)]">
                        第 1 步 · 输入并校验兑换卡密
                      </h2>
                      <p className="text-xs text-[var(--ios-fg-secondary)]">
                        自动识别对应平台（ChatGPT / Grok / Gemini）与充值地区
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex gap-2">
                    <input
                      type="text"
                      value={redeemInput}
                      onChange={(e) => {
                        setRedeemInput(e.target.value);
                        if (verifiedCode) setVerifiedCode(null);
                        if (redeemHint) setRedeemHint(null);
                      }}
                      onBlur={() => {
                        if (redeemInput.trim() && !verifiedCode) {
                          void handleVerifyRedeem();
                        }
                      }}
                      placeholder="OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"
                      className="ios-admin-input min-w-0 flex-1 rounded-2xl px-4 py-3 font-mono text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      disabled={checkingCode || !redeemInput.trim()}
                      onClick={() => void handleVerifyRedeem()}
                      className="v-badge-sage shrink-0 rounded-2xl px-4 py-3 text-xs font-semibold disabled:opacity-50"
                    >
                      {checkingCode ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "校验卡密"
                      )}
                    </button>
                  </div>

                  {redeemHint && (
                    <div
                      className={`mt-3 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium ${
                        redeemHint.type === "ok"
                          ? "v-badge-ok"
                          : "bg-red-500/10 text-red-600"
                      }`}
                    >
                      {redeemHint.type === "ok" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>{redeemHint.text}</span>
                    </div>
                  )}
                </section>
              )}

              <section className="v-card rounded-[28px] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[var(--ios-fg)]">
                    {activeMeta.guideTitle}
                  </h3>
                  <span className="v-badge-sage rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                    {activeMeta.label}
                  </span>
                </div>

                <div className="mt-4 space-y-2.5">
                  {activeMeta.quickLinkUrl && (
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={activeMeta.quickLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="v-pill-primary inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold sm:text-sm"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>
                          {activeServiceCode === "chatgpt"
                            ? "新窗口打开获取 Session JSON"
                            : activeMeta.quickLinkLabel || "打开获取页面"}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              activeMeta.quickLinkUrl!
                            );
                            setCopiedQuickLink(true);
                            setTimeout(() => setCopiedQuickLink(false), 1600);
                          } catch {}
                        }}
                        className="ios-cell inline-flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-3 text-xs font-semibold text-[var(--ios-fg)]"
                      >
                        {copiedQuickLink ? (
                          <Check className="h-3.5 w-3.5 text-[#34c759]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedQuickLink ? "已复制网址" : "复制网址"}</span>
                      </button>
                    </div>
                  )}

                  {activeMeta.showExtensionDownload && (
                    <a
                      href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold sm:text-sm"
                    >
                      <Download className="h-4 w-4" />
                      <span>下载 Google Cookie 一键导出浏览器扩展 (.zip)</span>
                    </a>
                  )}
                </div>

                <ol className="mt-4 space-y-2.5">
                  {activeMeta.guideSteps.map((step, idx) => (
                    <li
                      key={idx}
                      className="ios-cell flex items-start gap-3 rounded-2xl p-3.5 text-xs leading-relaxed text-[var(--ios-fg)] sm:text-[13px]"
                    >
                      <span className="v-badge-sage flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                        {idx + 1}
                      </span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="mt-4 flex items-start gap-2 rounded-2xl bg-[var(--ios-fill)] p-3.5 text-xs leading-relaxed text-[var(--ios-fg-secondary)]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#34c759]" />
                  <span>
                    安全承诺：全程无需提供账号密码或邮箱验证码；一次性凭证仅用于当次向官方收银台发起绑卡代付，开通完成后自动清除凭证并为你关闭次月自动续费。
                  </span>
                </div>
              </section>
            </div>

            <div className="lg:col-span-7">
              {workspaceMode === "order" &&
              order &&
              order.status === "pending_payment" ? (
                <section className="v-card flex min-h-[420px] flex-col items-center justify-center rounded-[28px] p-8 text-center">
                  <AlertCircle className="h-10 w-10 text-[#ff9500]" />
                  <h3 className="mt-3 text-lg font-bold text-[var(--ios-fg)]">
                    该订单尚未完成付款
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ios-fg-secondary)] sm:text-sm">
                    完成支付宝或 USDT 扫码付款后，本页面会自动解锁凭证输入框并立即为你直充开通。
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href="/"
                      className="v-pill-primary rounded-full px-5 py-2.5 text-xs font-semibold sm:text-sm"
                    >
                      返回商城继续扫码支付
                    </Link>
                    <button
                      type="button"
                      onClick={() => void fetchSingleOrder(order.orderNo, true)}
                      className="ios-cell inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold text-[var(--ios-fg)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>我已付款，立即刷新状态</span>
                    </button>
                  </div>
                </section>
              ) : workspaceMode === "redeem" || isOrderEditable ? (
                <section className="v-card flex flex-col rounded-[28px] p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[var(--ios-fg)] sm:text-lg">
                        {workspaceMode === "redeem"
                          ? `第 2 步 · 粘贴 ${activeMeta.credentialTitle}`
                          : `在此粘贴 ${activeMeta.credentialTitle}`}
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--ios-fg-secondary)]">
                        支持一键读取剪贴板或直接在下方宽屏编辑框按 Ctrl+V / ⌘+V 粘贴完整文本
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePasteFromClipboard()}
                        className="v-badge-sage inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition hover:opacity-90"
                      >
                        <ClipboardPaste className="h-3.5 w-3.5" />
                        <span>一键粘贴剪贴板</span>
                      </button>

                      {activeMeta.supportsJsonFormat && (
                        <button
                          type="button"
                          onClick={handleFormatJson}
                          disabled={!credentialText.trim()}
                          className="ios-cell inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[var(--ios-fg)] disabled:opacity-45"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          <span>格式化 JSON</span>
                        </button>
                      )}

                      {credentialText.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCredentialText("");
                            setFeedback(null);
                          }}
                          className="ios-cell inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs font-medium text-[var(--ios-fg-secondary)] hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>清空</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    className={`mt-4 flex items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs font-medium ${
                      credentialInspection.status === "valid"
                        ? "v-badge-ok"
                        : credentialInspection.status === "error"
                        ? "bg-red-500/10 text-red-600"
                        : credentialInspection.status === "warn"
                        ? "bg-[#ff9500]/12 text-[#c96f00]"
                        : "v-surface-muted text-[var(--ios-fg-secondary)]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {credentialInspection.status === "valid" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : credentialInspection.status === "empty" ? (
                        <Code2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>{credentialInspection.label}</span>
                    </div>
                    {credentialText.length > 0 && (
                      <span className="shrink-0 font-mono text-[11px] opacity-75">
                        {credentialText.length.toLocaleString()} chars
                      </span>
                    )}
                  </div>

                  <div className="mt-3">
                    <textarea
                      rows={13}
                      value={credentialText}
                      onChange={(e) => {
                        setCredentialText(e.target.value);
                        if (feedback) setFeedback(null);
                      }}
                      placeholder={activeMeta.credentialPlaceholder}
                      spellCheck={false}
                      className="ios-admin-input min-h-[310px] w-full resize-y rounded-[22px] p-4 font-mono text-[13px] leading-relaxed sm:min-h-[350px] sm:p-5"
                    />
                  </div>

                  {feedback && (
                    <div
                      className={`mt-3.5 flex items-start gap-2 rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        feedback.type === "error"
                          ? "bg-red-500/10 text-red-600"
                          : feedback.type === "ok"
                          ? "v-badge-ok"
                          : "v-surface-muted text-[var(--ios-fg)]"
                      }`}
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{feedback.text}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      workspaceMode === "redeem"
                        ? void handleSubmitRedeemActivation()
                        : void handleSubmitOrderActivation()
                    }
                    className="v-pill-primary mt-5 flex w-full items-center justify-center gap-2 rounded-[18px] px-6 py-4 text-base font-semibold shadow-md disabled:opacity-55"
                  >
                    {submitting ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5" />
                    )}
                    <span>
                      {submitting
                        ? "正在提交并启动官方自动直充…"
                        : workspaceMode === "redeem"
                        ? "核销卡密并立即自动开通"
                        : order?.status === "failed"
                        ? "重新提交凭证，免费再次激活"
                        : "提交凭证，立即自动开通会员"}
                    </span>
                  </button>
                </section>
              ) : (
                order && (
                  <section className="v-card flex min-h-[420px] flex-col justify-between rounded-[28px] p-6 sm:p-8">
                    <div className="space-y-5">
                      {(order.status === "queued" ||
                        order.status === "processing" ||
                        order.status === "captcha_submitted") && (
                        <div className="ios-cell flex items-start gap-4 rounded-[24px] p-5">
                          <Loader2 className="mt-0.5 h-7 w-7 shrink-0 animate-spin text-[var(--ios-accent)]" />
                          <div>
                            <h3 className="text-lg font-bold text-[var(--ios-fg)]">
                              {order.status === "captcha_submitted"
                                ? "人机验证已提交，正在确认最终开通结果…"
                                : "已收到凭证，正在分配官方独立虚拟卡自动开通…"}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-[var(--ios-fg-secondary)] sm:text-sm">
                              全程自动化执行（一般 20~45 秒完成），页面每 3 秒自动刷新进度，无需手动操作或重复提交。
                            </p>
                          </div>
                        </div>
                      )}

                      {order.status === "awaiting_captcha" && order.captcha && (
                        <div className="rounded-[24px] bg-[#ff9500]/12 p-6">
                          <div className="flex items-start gap-3.5">
                            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-[#d97706]" />
                            <div>
                              <h3 className="text-lg font-bold text-[var(--ios-fg)]">
                                需要点击完成一次官方人机验证
                              </h3>
                              <p className="mt-1 text-xs leading-relaxed text-[var(--ios-fg-secondary)] sm:text-sm">
                                官方收银台触发了常规安全验证，请点击下方按钮在新窗口打勾通过验证，完成后本页将自动继续刷卡开通。
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCompleteCaptcha(order.captcha!.url)
                            }
                            className="v-pill-primary mt-5 flex w-full items-center justify-center gap-2 rounded-[16px] px-5 py-3.5 text-sm font-semibold"
                          >
                            <ExternalLink className="h-4 w-4" />
                            <span>新窗口打开完成人机验证</span>
                          </button>
                        </div>
                      )}

                      {order.status === "succeeded" && (
                        <div className="v-badge-ok rounded-[24px] p-6">
                          <div className="flex items-start gap-3.5">
                            <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#248a3d]" />
                            <div>
                              <h3 className="text-xl font-bold text-[#1d7431]">
                                恭喜！{order.planName} 已充值开通成功
                              </h3>
                              <p className="mt-1.5 text-xs leading-relaxed opacity-90 sm:text-sm">
                                本单实付 ¥{order.amountCny.toFixed(2)} 已履约完毕，一次性凭证已销毁并自动关闭次月续费。现在刷新你的{" "}
                                {activeMeta.label} 页面即可畅享最新旗舰模型！
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {order.status === "failed" && (
                        <div className="rounded-[24px] bg-red-500/12 p-6 text-red-600">
                          <div className="flex items-start gap-3.5">
                            <XCircle className="mt-0.5 h-6 w-6 shrink-0" />
                            <div>
                              <h3 className="text-lg font-bold">
                                本次自动开通未能完成
                              </h3>
                              <p className="mt-1 text-xs leading-relaxed sm:text-sm">
                                {order.failureMessage ||
                                  "请复制左上方订单号发给右下角在线客服，我们将立即为你人工补发或全额原路退款。"}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ios-border)] pt-5">
                      <button
                        type="button"
                        onClick={() => void fetchSingleOrder(order.orderNo, true)}
                        className="ios-cell inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold text-[var(--ios-fg)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>立即同步最新状态</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                          href="/?tab=orders"
                          className="ios-cell rounded-full px-4 py-2.5 text-xs font-semibold text-[var(--ios-fg)]"
                        >
                          查看全部订单
                        </Link>
                        <Link
                          href="/"
                          className="v-pill-primary rounded-full px-5 py-2.5 text-xs font-semibold"
                        >
                          返回商城首页
                        </Link>
                      </div>
                    </div>
                  </section>
                )
              )}
            </div>
          </div>
        )}
      </main>

      <SupportChatWidget
        latestOrderNo={order?.orderNo}
        contacts={siteContacts}
        isDafeiyu={theme === "dafeiyu"}
        brandName={siteBranding.brandName}
        avatarUrl={siteBranding.logoUrl}
        mascotUrl={siteBranding.mascotUrl}
        aiEnabled={aiSupportEnabled}
      />
    </div>
  );
}

// 【功能】独立宽屏激活与卡密兑换页面入口（包裹 Suspense 适配搜索参数读取）
export default function ActivatePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--ios-accent)]" />
        </div>
      }
    >
      <ActivateWorkspaceInner />
    </Suspense>
  );
}
