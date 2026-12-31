"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  BellRing,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Sparkles,
  Tags,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { SERVICE_META } from "@/lib/catalog";
import { AdminResellersPanel } from "@/components/AdminResellersPanel";
import { AdminWalletPanel } from "@/components/AdminWalletPanel";
import type { UiThemePreset } from "@/components/TopNav";
import {
  AdminOrderRecord,
  OrderStatus,
  PaymentMethod,
  PlanItem,
  RedeemCodeRecord,
  RedeemCodeStatus,
  ServiceCode,
} from "@/types/subscription";

type AdminSection =
  | "overview"
  | "orders"
  | "wallet"
  | "codes"
  | "resellers"
  | "pricing"
  | "support"
  | "settings";

interface DailyMetricRow {
  date: string;
  uv: number;
  pv: number;
  ordersTotal: number;
  ordersPaid: number;
  ordersSucceeded: number;
  ordersFailed: number;
  directCount: number;
  redeemCount: number;
  revenueCny: number;
  costCny: number;
  profitCny: number;
}

interface PlanInterestRow {
  serviceCode: string;
  planType: string;
  planName: string;
  views: number;
  uniqueViewers: number;
  ordersPaid: number;
  ordersSucceeded: number;
  revenueCny: number;
  profitCny: number;
}

interface DashboardPayload {
  windowDays: number;
  fxRate: number;
  isDefaultPassword: boolean;
  today: DailyMetricRow;
  allTime: {
    uv: number;
    pv: number;
    ordersTotal: number;
    ordersPaid: number;
    ordersSucceeded: number;
    ordersFailed: number;
    revenueCny: number;
    costCny: number;
    profitCny: number;
  };
  redeemSummary: {
    total: number;
    unused: number;
    used: number;
    disabled: number;
  };
  daily: DailyMetricRow[];
  planBreakdown: PlanInterestRow[];
  upstream: {
    configured: boolean;
    connected: boolean;
    availableBalance?: string;
    totalBalance?: string;
    activeCardCount?: number;
    error?: string;
  };
}

interface SupportSessionSummary {
  sessionId: string;
  lastMessage: string;
  lastSender: "visitor" | "admin";
  lastAt: string;
  orderNo?: string;
  messageCount: number;
  unreadByAdmin: number;
  suspectedAttackTag?: string;
  exhibited?: boolean;
  exhibitedTag?: string;
  exhibitedAt?: string;
}

interface SupportMessageItem {
  id: number;
  sessionId: string;
  sender: "visitor" | "admin";
  content: string;
  orderNo?: string;
  createdAt: string;
}

interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

interface AdminSettingsPayload {
  fxRate: number;
  priceOverrides: Record<string, number>;
  plans: PlanItem[];
  pushPlus: {
    enabled: boolean;
    recipients: number;
  };
  epay: {
    configured: boolean;
    apiUrl: string;
    pid: string;
    hasKey: boolean;
    maskedKey: string;
    siteBaseUrl: string;
    enabledChannels?: Array<"alipay" | "wxpay">;
  };
  cryptoPay?: {
    connected: boolean;
    configured: boolean;
    mode: string;
    treasuryAddress: string;
    accountXpub: string;
    enabledChains: string;
    cnyUsdRate: number;
    orderTtlSeconds: number;
    hotWalletAddress?: string;
    hotWalletBaseEth?: string;
    hotWalletLowGas?: boolean;
    pendingSweepCount?: number;
  };
  fixedQrCodes?: Array<{
    id: string;
    channel: "alipay" | "wxpay";
    amount: string;
    qrValue: string;
    note?: string;
  }>;
  contacts: SiteContactItem[];
  branding?: {
    brandName: string;
    logoUrl: string;
    defaultTheme: "obsidian" | "stone" | "emerald" | "dafeiyu";
    mascotUrl?: string;
    mascotGreeting?: string;
  };
  aiSupport?: {
    enabled: boolean;
    configured: boolean;
    baseUrl: string;
    hasKey: boolean;
    maskedKey: string;
    model: string;
    personaPreset: "dafeiyu" | "professional";
    customPersona: string;
  };
  payment: {
    provider: string;
    allowMockPayment: boolean;
    webhookSecretConfigured: boolean;
    webhookEndpoint: string;
  };
  orbitcard: {
    configured: boolean;
    baseUrl: string;
    autoCreateCard: boolean;
    maxAutoCards: number;
    fxBuffer: number;
  };
}

const ORDER_STATUS_BADGE: Record<OrderStatus, { label: string; cls: string }> = {
  pending_payment: {
    label: "待支付",
    cls: "v-surface-muted text-[var(--ios-fg-secondary)]",
  },
  awaiting_credential: {
    label: "已付待激活",
    cls: "v-badge-ok",
  },
  queued: {
    label: "排队中",
    cls: "v-surface-muted text-[var(--ios-fg-secondary)]",
  },
  processing: {
    label: "开通中",
    cls: "v-badge-sage",
  },
  awaiting_captcha: {
    label: "待验证",
    cls: "bg-amber-500/12 text-amber-600",
  },
  captcha_submitted: {
    label: "已提交验证",
    cls: "v-badge-sage",
  },
  succeeded: {
    label: "成功",
    cls: "v-badge-ok",
  },
  failed: {
    label: "失败",
    cls: "bg-red-500/10 text-red-500 line-through",
  },
  cancelled: {
    label: "已取消",
    cls: "v-surface-muted text-[var(--ios-fg-tertiary)]",
  },
};

const CODE_STATUS_BADGE: Record<
  RedeemCodeStatus,
  { label: string; cls: string }
> = {
  unused: { label: "未使用", cls: "v-badge-ok" },
  used: { label: "已核销", cls: "v-badge-sage" },
  disabled: {
    label: "已作废",
    cls: "v-surface-muted text-[var(--ios-fg-tertiary)]",
  },
};

const ADMIN_THEME_OPTIONS: Array<{
  id: UiThemePreset;
  label: string;
  swatch: string;
  ring: string;
}> = [
  {
    id: "stone",
    label: "iOS 纯净白",
    swatch: "#F5F5F7",
    ring: "#0071E3",
  },
  {
    id: "dafeiyu",
    label: "大肥鱼 · 灵动蓝",
    swatch: "#EEF6FF",
    ring: "#007AFF",
  },
  {
    id: "emerald",
    label: "iOS 薄荷青",
    swatch: "#EEF7F1",
    ring: "#16A34A",
  },
  {
    id: "obsidian",
    label: "iOS 暗夜黑",
    swatch: "#1C1C1E",
    ring: "#0A84FF",
  },
];

const LOCAL_THEME_KEY = "orbitpay.user_theme_v2";
const LOCAL_BRANDING_CACHE_KEY = "orbitpay.site_branding_v2";

// 【功能】校验主题标识是否属于受支持的 4 套 iOS 主题
function isValidAdminTheme(val: unknown): val is UiThemePreset {
  return (
    val === "stone" ||
    val === "dafeiyu" ||
    val === "emerald" ||
    val === "obsidian"
  );
}

const SECTION_META: Record<AdminSection, { title: string; subtitle: string }> = {
  overview: {
    title: "数据概览",
    subtitle: "每日访问流量、跑单量、成本与毛利核心指标",
  },
  orders: {
    title: "订单管理",
    subtitle: "查看全部直付与卡密订单，核对单笔利润与上游状态",
  },
  wallet: {
    title: "钱包管理",
    subtitle: "主收款金库、Base 归集热钱包 8 链 Gas 监控、HD 子钱包扫链核实与归集运维",
  },
  codes: {
    title: "卡密发卡",
    subtitle: "按账号类型、套餐与地区批量生成、导出与管理兑换码",
  },
  resellers: {
    title: "代理供货（独角数卡对接）",
    subtitle: "管理下游分销商账号、余额调账、批发折扣与 Dujiao-Next 自动提卡流水",
  },
  pricing: {
    title: "商品定价",
    subtitle: "在线调整各平台套餐与地区人民币售价，保存后前台实时生效",
  },
  support: {
    title: "在线客服",
    subtitle: "实时回复前台访客留言，收发消息自动触发 PushPlus 推送",
  },
  settings: {
    title: "系统设置",
    subtitle: "PushPlus 微信推送、记账汇率、支付 Hook 与上游通道配置",
  },
};

// 【功能】标准侧边栏架构的 AI 代充运营管理后台
export default function AdminPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [isDefaultPassword, setIsDefaultPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [honeypotHit, setHoneypotHit] = useState<{
    taunt: string;
    hitNumber: number;
    capturedAt: string;
  } | null>(null);

  const [section, setSection] = useState<AdminSection>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [days, setDays] = useState<number>(7);
  const [loadingData, setLoadingData] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [codes, setCodes] = useState<RedeemCodeRecord[]>([]);
  const [settingsData, setSettingsData] = useState<AdminSettingsPayload | null>(
    null
  );

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    OrderStatus | "all"
  >("all");
  const [orderMethodFilter, setOrderMethodFilter] = useState<
    PaymentMethod | "all"
  >("all");
  const [syncingOrderNo, setSyncingOrderNo] = useState<string | null>(null);

  const [codeStatusFilter, setCodeStatusFilter] = useState<
    RedeemCodeStatus | "all"
  >("all");
  const [codeSearch, setCodeSearch] = useState("");
  const [genService, setGenService] = useState<ServiceCode>("chatgpt");
  const [genPlanType, setGenPlanType] = useState<string>("gpt-plus");
  const [genRegion, setGenRegion] = useState<string>("PH");
  const [genSeats, setGenSeats] = useState<number>(2);
  const [genPrice, setGenPrice] = useState<string>("138");
  const [genQty, setGenQty] = useState<number>(5);
  const [genNote, setGenNote] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [lastGeneratedCodes, setLastGeneratedCodes] = useState<
    RedeemCodeRecord[]
  >([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [pricingServiceFilter, setPricingServiceFilter] =
    useState<ServiceCode>("chatgpt");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingSavedHint, setPricingSavedHint] = useState<string | null>(null);

  const [fxRateDraft, setFxRateDraft] = useState<string>("7.25");
  const [savingFxRate, setSavingFxRate] = useState(false);
  const [fxSavedHint, setFxSavedHint] = useState<string | null>(null);
  const [savingPushPlus, setSavingPushPlus] = useState(false);
  const [testingPushPlus, setTestingPushPlus] = useState(false);
  const [pushTestHint, setPushTestHint] = useState<string | null>(null);

  const [epayApiUrl, setEpayApiUrl] = useState("");
  const [epayPid, setEpayPid] = useState("");
  const [epayKey, setEpayKey] = useState("");
  const [epaySiteBaseUrl, setEpaySiteBaseUrl] = useState("");
  const [epayChannelsDraft, setEpayChannelsDraft] = useState<
    Array<"alipay" | "wxpay">
  >(["alipay"]);
  const [savingEpay, setSavingEpay] = useState(false);
  const [epaySavedHint, setEpaySavedHint] = useState<string | null>(null);

  const [cryptoTreasuryDraft, setCryptoTreasuryDraft] = useState("");
  const [cryptoXpubDraft, setCryptoXpubDraft] = useState("");
  const [cryptoChainsDraft, setCryptoChainsDraft] = useState(
    "bsc,arbitrum,base,polygon"
  );
  const [cryptoRateDraft, setCryptoRateDraft] = useState("7.20");
  const [savingCrypto, setSavingCrypto] = useState(false);
  const [cryptoSavedHint, setCryptoSavedHint] = useState<string | null>(null);

  const [fixedQrDraft, setFixedQrDraft] = useState<
    Array<{
      id: string;
      channel: "alipay" | "wxpay";
      amount: string;
      qrValue: string;
      note?: string;
    }>
  >([]);
  const [newFixedChannel, setNewFixedChannel] = useState<"alipay" | "wxpay">(
    "alipay"
  );
  const [newFixedAmount, setNewFixedAmount] = useState("");
  const [newFixedQrValue, setNewFixedQrValue] = useState("");
  const [newFixedNote, setNewFixedNote] = useState("");
  const [savingFixedQr, setSavingFixedQr] = useState(false);
  const [fixedQrHint, setFixedQrHint] = useState<string | null>(null);

  const [contactsDraft, setContactsDraft] = useState<SiteContactItem[]>([]);
  const [newContactLabel, setNewContactLabel] = useState("");
  const [newContactValue, setNewContactValue] = useState("");
  const [newContactNote, setNewContactNote] = useState("");
  const [savingContacts, setSavingContacts] = useState(false);
  const [contactsSavedHint, setContactsSavedHint] = useState<string | null>(
    null
  );

  const [supportSessions, setSupportSessions] = useState<
    SupportSessionSummary[]
  >([]);
  const [unreadSupport, setUnreadSupport] = useState<number>(0);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [supportSearch, setSupportSearch] = useState<string>("");
  const [supportViewFilter, setSupportViewFilter] = useState<
    "all" | "suspected" | "exhibited"
  >("all");
  const [togglingWallSid, setTogglingWallSid] = useState<string | null>(null);
  const [batchingWall, setBatchingWall] = useState<boolean>(false);
  const [loadingSessionMsgs, setLoadingSessionMsgs] = useState<boolean>(false);
  const [supportMessages, setSupportMessages] = useState<SupportMessageItem[]>(
    []
  );
  const [replyInput, setReplyInput] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const lastRenderedMsgKeyRef = useRef<string>("");

  const [brandNameDraft, setBrandNameDraft] = useState("");
  const [brandLogoDraft, setBrandLogoDraft] = useState("");
  const [mascotUrlDraft, setMascotUrlDraft] = useState("");
  const [mascotGreetingDraft, setMascotGreetingDraft] = useState("");
  const [defaultThemeDraft, setDefaultThemeDraft] = useState<
    "obsidian" | "stone" | "emerald" | "dafeiyu"
  >("stone");
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingHint, setBrandingHint] = useState<string | null>(null);

  const [aiEnabledDraft, setAiEnabledDraft] = useState(false);
  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState(
    "https://api.deepseek.com/v1"
  );
  const [aiApiKeyDraft, setAiApiKeyDraft] = useState("");
  const [aiModelDraft, setAiModelDraft] = useState("deepseek-flash");
  const [aiPersonaPresetDraft, setAiPersonaPresetDraft] = useState<
    "dafeiyu" | "professional"
  >("professional");
  const [aiCustomPersonaDraft, setAiCustomPersonaDraft] = useState("");
  const [savingAiSupport, setSavingAiSupport] = useState(false);
  const [aiSupportHint, setAiSupportHint] = useState<string | null>(null);

  const [uiTheme, setUiTheme] = useState<UiThemePreset>("stone");
  const [liveBrandName, setLiveBrandName] = useState("");
  const [liveLogoUrl, setLiveLogoUrl] = useState("");

  const effectivePlans = useMemo(
    () => settingsData?.plans ?? [],
    [settingsData]
  );

  const servicePlans = useMemo(
    () => effectivePlans.filter((p) => p.serviceCode === genService),
    [effectivePlans, genService]
  );

  const selectedGenPlan = useMemo(
    () => servicePlans.find((p) => p.type === genPlanType) ?? servicePlans[0],
    [servicePlans, genPlanType]
  );

  const pricingPlans = useMemo(
    () => effectivePlans.filter((p) => p.serviceCode === pricingServiceFilter),
    [effectivePlans, pricingServiceFilter]
  );

  const handleSelectGenService = (svc: ServiceCode) => {
    setGenService(svc);
    const first = effectivePlans.find((p) => p.serviceCode === svc);
    if (first) {
      setGenPlanType(first.type);
      const defReg = first.regions.find((r) => r.default) ?? first.regions[0];
      if (defReg) {
        setGenRegion(defReg.code);
        setGenPrice(String(defReg.priceCny));
      }
    }
  };

  const handleSelectGenPlan = (planType: string) => {
    setGenPlanType(planType);
    const plan = effectivePlans.find((p) => p.type === planType);
    if (plan) {
      const defReg = plan.regions.find((r) => r.default) ?? plan.regions[0];
      if (defReg) {
        setGenRegion(defReg.code);
        const total = plan.requiresSeatQuantity
          ? defReg.priceCny * genSeats
          : defReg.priceCny;
        setGenPrice(String(total));
      }
    }
  };

  const handleSelectGenRegion = (regionCode: string) => {
    setGenRegion(regionCode);
    if (!selectedGenPlan) return;
    const reg = selectedGenPlan.regions.find((r) => r.code === regionCode);
    const unit = reg?.priceCny ?? selectedGenPlan.basePriceCny;
    const total = selectedGenPlan.requiresSeatQuantity ? unit * genSeats : unit;
    setGenPrice(String(total));
  };

  const loadDashboard = useCallback(
    async (windowDays = days) => {
      try {
        const res = await fetch(`/api/admin/dashboard?days=${windowDays}`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          setAuthenticated(false);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as DashboardPayload;
          setDashboard(data);
          setIsDefaultPassword(data.isDefaultPassword);
        }
      } catch {
        // Ignore transient network error
      }
    },
    [days]
  );

  const loadOrders = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (orderStatusFilter !== "all") params.set("status", orderStatusFilter);
      if (orderMethodFilter !== "all")
        params.set("paymentMethod", orderMethodFilter);
      if (orderSearch.trim()) params.set("q", orderSearch.trim());
      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { orders: AdminOrderRecord[] };
        setOrders(data.orders || []);
      }
    } catch {
      // Ignore transient network error
    }
  }, [orderStatusFilter, orderMethodFilter, orderSearch]);

  const loadCodes = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (codeStatusFilter !== "all") params.set("status", codeStatusFilter);
      if (codeSearch.trim()) params.set("q", codeSearch.trim());
      const res = await fetch(`/api/admin/redeem-codes?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { codes: RedeemCodeRecord[] };
        setCodes(data.codes || []);
      }
    } catch {
      // Ignore transient network error
    }
  }, [codeStatusFilter, codeSearch]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/settings", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as AdminSettingsPayload;
        setSettingsData(data);
        setFxRateDraft(String(data.fxRate));
        setEpayApiUrl(data.epay?.apiUrl || "");
        setEpayPid(data.epay?.pid || "");
        setEpaySiteBaseUrl(data.epay?.siteBaseUrl || "");
        setEpayChannelsDraft(
          Array.isArray(data.epay?.enabledChannels) &&
            data.epay.enabledChannels.length > 0
            ? data.epay.enabledChannels
            : ["alipay"]
        );
        setFixedQrDraft(data.fixedQrCodes || []);
        setContactsDraft(data.contacts || []);
        if (data.branding) {
          setBrandNameDraft(data.branding.brandName || "");
          setBrandLogoDraft(data.branding.logoUrl || "");
          setMascotUrlDraft(data.branding.mascotUrl || "");
          setMascotGreetingDraft(data.branding.mascotGreeting || "");
          setDefaultThemeDraft(data.branding.defaultTheme || "stone");
          setLiveBrandName(data.branding.brandName || "");
          setLiveLogoUrl(data.branding.logoUrl || "");
        }
        if (data.aiSupport) {
          setAiEnabledDraft(Boolean(data.aiSupport.enabled));
          setAiBaseUrlDraft(
            data.aiSupport.baseUrl || "https://api.deepseek.com/v1"
          );
          setAiModelDraft(data.aiSupport.model || "deepseek-flash");
          setAiPersonaPresetDraft(
            data.aiSupport.personaPreset === "dafeiyu"
              ? "dafeiyu"
              : "professional"
          );
          setAiCustomPersonaDraft(data.aiSupport.customPersona || "");
        }
        if (data.cryptoPay) {
          setCryptoTreasuryDraft(data.cryptoPay.treasuryAddress || "");
          setCryptoXpubDraft(data.cryptoPay.accountXpub || "");
          setCryptoChainsDraft(
            data.cryptoPay.enabledChains || "bsc,arbitrum,base,polygon"
          );
          setCryptoRateDraft(String(data.cryptoPay.cnyUsdRate || 7.2));
        }
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

  const loadSupportSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/support", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          sessions?: SupportSessionSummary[];
          unreadTotal?: number;
        };
        const list = data.sessions || [];
        setSupportSessions(list);
        setUnreadSupport(Number(data.unreadTotal || 0));
        setActiveSessionId((prev) => prev || list[0]?.sessionId || null);
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const loadSessionMessages = useCallback(
    async (sessionId: string, isExplicitSwitch = false) => {
      if (isExplicitSwitch) {
        setLoadingSessionMsgs(true);
      }
      try {
        const res = await fetch(
          `/api/admin/support?sessionId=${encodeURIComponent(sessionId)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          messages?: SupportMessageItem[];
          unreadTotal?: number;
        };
        if (activeSessionIdRef.current !== sessionId) {
          return;
        }
        setSupportMessages(data.messages || []);
        if (typeof data.unreadTotal === "number") {
          setUnreadSupport(Number(data.unreadTotal || 0));
        }
        setSupportSessions((prev) =>
          prev.map((s) =>
            s.sessionId === sessionId ? { ...s, unreadByAdmin: 0 } : s
          )
        );
      } catch {
      } finally {
        if (isExplicitSwitch && activeSessionIdRef.current === sessionId) {
          setLoadingSessionMsgs(false);
        }
      }
    },
    []
  );

  const refreshAll = useCallback(async () => {
    setLoadingData(true);
    try {
      await Promise.all([
        loadDashboard(days),
        loadOrders(),
        loadCodes(),
        loadSettings(),
        loadSupportSessions(),
      ]);
      const curSid = activeSessionIdRef.current;
      if (curSid) {
        await loadSessionMessages(curSid, false);
      }
    } finally {
      setLoadingData(false);
    }
  }, [
    days,
    loadDashboard,
    loadOrders,
    loadCodes,
    loadSettings,
    loadSupportSessions,
    loadSessionMessages,
  ]);

  const applySiteThemeGlobally = useCallback((next: UiThemePreset) => {
    setUiTheme(next);
    if (typeof window !== "undefined") {
      document.documentElement.setAttribute("data-theme", next);
      try {
        window.localStorage.removeItem(LOCAL_THEME_KEY);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      let cachedDefault: UiThemePreset = "stone";
      try {
        window.localStorage.removeItem(LOCAL_THEME_KEY);
        const rawBrand = window.localStorage.getItem(LOCAL_BRANDING_CACHE_KEY);
        if (rawBrand) {
          const parsed = JSON.parse(rawBrand) as {
            brandName?: string;
            logoUrl?: string;
            defaultTheme?: string;
          };
          if (isValidAdminTheme(parsed.defaultTheme)) {
            cachedDefault = parsed.defaultTheme;
          }
          if (parsed.brandName) setLiveBrandName(parsed.brandName);
          if (parsed.logoUrl) setLiveLogoUrl(parsed.logoUrl);
        }
      } catch {}
      setUiTheme(cachedDefault);
      document.documentElement.setAttribute("data-theme", cachedDefault);
    }

    fetch("/api/site-config", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (data: {
          branding?: {
            brandName?: string;
            logoUrl?: string;
            defaultTheme?: string;
          };
        }) => {
          if (data.branding) {
            const defTheme: UiThemePreset = isValidAdminTheme(
              data.branding.defaultTheme
            )
              ? data.branding.defaultTheme
              : "stone";
            setLiveBrandName(data.branding.brandName || "");
            setLiveLogoUrl(data.branding.logoUrl || "");
            setUiTheme(defTheme);
            if (typeof window !== "undefined") {
              document.documentElement.setAttribute("data-theme", defTheme);
              try {
                window.localStorage.setItem(
                  LOCAL_BRANDING_CACHE_KEY,
                  JSON.stringify({
                    brandName: data.branding.brandName || "",
                    logoUrl: data.branding.logoUrl || "",
                    defaultTheme: defTheme,
                  })
                );
              } catch {}
            }
          }
        }
      )
      .catch(() => {});

    let isHoneypotPreview = false;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("honeypot") === "1") {
        isHoneypotPreview = true;
        setHoneypotHit({
          taunt: "你他妈还真信了？",
          hitNumber: 0,
          capturedAt: "刚刚",
        });
      }
    }

    fetch(
      isHoneypotPreview ? "/api/admin/auth?honeypot=1" : "/api/admin/auth",
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then(
        (data: {
          authenticated?: boolean;
          isDefaultPassword?: boolean;
          honeypotCount?: number;
          honeypotTaunt?: string;
        }) => {
          setAuthenticated(Boolean(data.authenticated));
          setIsDefaultPassword(Boolean(data.isDefaultPassword));
          if (isHoneypotPreview && typeof data.honeypotCount === "number") {
            setHoneypotHit({
              taunt: data.honeypotTaunt || "你他妈还真信了？",
              hitNumber: data.honeypotCount,
              capturedAt: "刚刚",
            });
          }
        }
      )
      .catch(() => {
        setAuthenticated(false);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const resolvedAdminBrandName =
    liveBrandName.trim() || (uiTheme === "dafeiyu" ? "大肥鱼代充" : "OrbitPay");
  const resolvedAdminLogo =
    liveLogoUrl.trim() ||
    (uiTheme === "dafeiyu" ? "/brand/dafeiyu-avatar.webp" : "");

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = `${resolvedAdminBrandName} · 运营管理后台`;
    let link = document.querySelector(
      "link[rel='icon']"
    ) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = resolvedAdminLogo || "/icon.svg";
  }, [resolvedAdminBrandName, resolvedAdminLogo]);

  useEffect(() => {
    if (authenticated) {
      void refreshAll();
    }
  }, [authenticated, refreshAll]);

  useEffect(() => {
    if (!authenticated || !activeSessionId) return;
    activeSessionIdRef.current = activeSessionId;
    void loadSessionMessages(activeSessionId, true);
  }, [authenticated, activeSessionId, loadSessionMessages]);

  useEffect(() => {
    if (section !== "support" || !activeSessionId) return;
    const lastId = supportMessages[supportMessages.length - 1]?.id ?? 0;
    const nextKey = `${activeSessionId}:${supportMessages.length}:${lastId}`;
    if (lastRenderedMsgKeyRef.current !== nextKey) {
      lastRenderedMsgKeyRef.current = nextKey;
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [section, activeSessionId, supportMessages]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = setInterval(() => {
      void loadSupportSessions();
      const curSid = activeSessionIdRef.current;
      if (section === "support" && curSid) {
        void loadSessionMessages(curSid, false);
      }
      if (section === "orders") {
        void loadOrders();
      }
    }, 5_000);
    return () => clearInterval(timer);
  }, [
    authenticated,
    section,
    loadSupportSessions,
    loadSessionMessages,
    loadOrders,
  ]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    try {
      let res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      });
      if (res.status === 403) {
        await fetch("/api/admin/auth", { cache: "no-store" });
        res = await fetch("/api/admin/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: passwordInput }),
        });
      }
      const data = (await res.json()) as {
        authenticated?: boolean;
        isDefaultPassword?: boolean;
        honeypot?: boolean;
        taunt?: string;
        hitNumber?: number;
        capturedAt?: string;
        error?: string;
      };
      if (data.honeypot) {
        setHoneypotHit({
          taunt: data.taunt || "你他妈还真信了？",
          hitNumber: Number(data.hitNumber || 1),
          capturedAt: data.capturedAt || "",
        });
        setPasswordInput("");
        return;
      }
      if (!res.ok || !data.authenticated) {
        setAuthError(data.error || "密码错误");
        return;
      }
      setHoneypotHit(null);
      setAuthenticated(true);
      setIsDefaultPassword(Boolean(data.isDefaultPassword));
      setPasswordInput("");
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setDashboard(null);
  };

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGenPlan) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/redeem-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceCode: genService,
          planType: selectedGenPlan.type,
          paymentRegion: genRegion,
          seatQuantity: selectedGenPlan.requiresSeatQuantity
            ? genSeats
            : undefined,
          priceCny: Number(genPrice || 0),
          quantity: genQty,
          note: genNote.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        codes?: RedeemCodeRecord[];
        error?: string;
      };
      if (!res.ok || !data.codes) {
        alert(data.error || "生成卡密失败");
        return;
      }
      setLastGeneratedCodes(data.codes);
      await Promise.all([loadCodes(), loadDashboard(days)]);
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdateCodeStatus = async (
    code: string,
    status: RedeemCodeStatus
  ) => {
    const res = await fetch("/api/admin/redeem-codes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, status }),
    });
    if (res.ok) {
      await Promise.all([loadCodes(), loadDashboard(days)]);
    }
  };

  const handleExportUnusedCodesTxt = () => {
    const unused = codes.filter((c) => c.status === "unused");
    if (unused.length === 0) {
      alert("当前列表中没有未使用的卡密可导出");
      return;
    }
    const content = unused.map((c) => c.code).join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `redeem-codes-unused-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportOrdersCsv = () => {
    if (orders.length === 0) {
      alert("暂无订单可导出");
      return;
    }
    const header = [
      "订单号",
      "时间",
      "平台",
      "套餐",
      "地区",
      "支付方式",
      "卡密",
      "目标账号",
      "售价(CNY)",
      "成本(CNY)",
      "毛利(CNY)",
      "状态",
    ];
    const rows = orders.map((o) => [
      o.orderNo,
      o.createdAt,
      o.serviceCode,
      o.planName,
      o.paymentRegion,
      o.paymentMethod === "redeem_code" ? "卡密兑换" : "平台直付",
      o.redeemCode || "",
      o.targetEmail || "",
      o.amountCny.toFixed(2),
      o.costCny.toFixed(2),
      o.status === "succeeded" ? o.profitCny.toFixed(2) : "0.00",
      o.status,
    ]);
    const csv = [header, ...rows]
      .map((line) =>
        line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSyncOrder = async (orderNo: string) => {
    setSyncingOrderNo(orderNo);
    try {
      await fetch(`/api/orders/${encodeURIComponent(orderNo)}?force=1`, {
        cache: "no-store",
      });
      await Promise.all([loadOrders(), loadDashboard(days)]);
    } finally {
      setSyncingOrderNo(null);
    }
  };

  const handleSavePricing = async () => {
    const entries = Object.entries(priceDrafts);
    if (entries.length === 0) return;
    setSavingPricing(true);
    setPricingSavedHint(null);
    try {
      const patch: Record<string, number | null> = {};
      for (const [key, raw] of entries) {
        const trimmed = raw.trim();
        if (trimmed === "") {
          patch[key] = null;
        } else {
          const n = Number(trimmed);
          if (Number.isFinite(n) && n >= 0) {
            patch[key] = n;
          }
        }
      }
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceOverrides: patch }),
      });
      if (res.ok) {
        setPriceDrafts({});
        await loadSettings();
        setPricingSavedHint("定价已保存，前台实时生效");
        setTimeout(() => setPricingSavedHint(null), 2500);
      }
    } finally {
      setSavingPricing(false);
    }
  };

  const handleResetPlanPrice = async (planType: string, regionCode: string) => {
    const key = `${planType}:${regionCode.toUpperCase()}`;
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceOverrides: { [key]: null } }),
    });
    if (res.ok) {
      setPriceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      await loadSettings();
      setPricingSavedHint("已恢复默认定价");
      setTimeout(() => setPricingSavedHint(null), 2000);
    }
  };

  const handleSaveFxRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(fxRateDraft);
    if (!Number.isFinite(rate) || rate <= 0) return;
    setSavingFxRate(true);
    setFxSavedHint(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fxRate: rate }),
      });
      if (res.ok) {
        await Promise.all([loadSettings(), loadDashboard(days)]);
        setFxSavedHint("汇率已更新");
        setTimeout(() => setFxSavedHint(null), 2000);
      }
    } finally {
      setSavingFxRate(false);
    }
  };

  const handleSaveEpay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEpay(true);
    setEpaySavedHint(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          epay: {
            apiUrl: epayApiUrl.trim(),
            pid: epayPid.trim(),
            key: epayKey.trim() || undefined,
            siteBaseUrl: epaySiteBaseUrl.trim(),
            enabledChannels:
              epayChannelsDraft.length > 0 ? epayChannelsDraft : ["alipay"],
          },
        }),
      });
      if (res.ok) {
        setEpayKey("");
        await loadSettings();
        setEpaySavedHint("易支付配置已保存并生效");
        setTimeout(() => setEpaySavedHint(null), 2500);
      }
    } finally {
      setSavingEpay(false);
    }
  };

  const handleSaveCryptoPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCrypto(true);
    setCryptoSavedHint(null);
    try {
      const rateNum = Number(cryptoRateDraft.trim());
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cryptoPay: {
            treasuryAddress: cryptoTreasuryDraft.trim(),
            accountXpub: cryptoXpubDraft.trim(),
            enabledChains:
              cryptoChainsDraft.trim() || "bsc,arbitrum,base,polygon",
            cnyUsdRate:
              Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 7.2,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCryptoSavedHint(data.error || "保存失败，请检查钱包地址格式");
        return;
      }
      await loadSettings();
      setCryptoSavedHint("加密收款配置已热更新生效");
      setTimeout(() => setCryptoSavedHint(null), 2800);
    } finally {
      setSavingCrypto(false);
    }
  };

  const handleAddFixedQrAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(newFixedAmount.trim());
    if (!Number.isFinite(num) || num <= 0 || !newFixedQrValue.trim()) return;
    const norm = num.toFixed(2);
    const nextList = [
      ...fixedQrDraft.filter(
        (x) => !(x.channel === newFixedChannel && x.amount === norm)
      ),
      {
        id: `fqr_${Date.now()}`,
        channel: newFixedChannel,
        amount: norm,
        qrValue: newFixedQrValue.trim(),
        note: newFixedNote.trim() || undefined,
      },
    ];
    setSavingFixedQr(true);
    setFixedQrHint(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fixedQrCodes: nextList }),
      });
      if (res.ok) {
        setNewFixedAmount("");
        setNewFixedQrValue("");
        setNewFixedNote("");
        await loadSettings();
        setFixedQrHint(`已保存 ¥${norm} 固额码，前台立即生效`);
        setTimeout(() => setFixedQrHint(null), 2500);
      }
    } finally {
      setSavingFixedQr(false);
    }
  };

  const handleDeleteFixedQr = async (id: string) => {
    const nextList = fixedQrDraft.filter((x) => x.id !== id);
    setSavingFixedQr(true);
    setFixedQrHint(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fixedQrCodes: nextList }),
      });
      if (res.ok) {
        await loadSettings();
        setFixedQrHint("已移除该固额码");
        setTimeout(() => setFixedQrHint(null), 2000);
      }
    } finally {
      setSavingFixedQr(false);
    }
  };

  const handleFixedQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      setFixedQrHint("图片请控制在 400KB 以内（建议裁剪只留二维码区域）");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setNewFixedQrValue(reader.result);
        setFixedQrHint("已读取收款码图片，点击「添加并保存」即可生效");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddContactAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactLabel.trim() || !newContactValue.trim()) return;
    const nextList: SiteContactItem[] = [
      ...contactsDraft,
      {
        id: `c_${Date.now()}`,
        label: newContactLabel.trim(),
        value: newContactValue.trim(),
        note: newContactNote.trim() || undefined,
      },
    ];
    setSavingContacts(true);
    setContactsSavedHint(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts: nextList }),
      });
      if (res.ok) {
        setContactsDraft(nextList);
        setNewContactLabel("");
        setNewContactValue("");
        setNewContactNote("");
        await loadSettings();
        setContactsSavedHint("已添加并同步至前台");
        setTimeout(() => setContactsSavedHint(null), 2000);
      }
    } finally {
      setSavingContacts(false);
    }
  };

  const handleDeleteContact = async (id: string) => {
    const nextList = contactsDraft.filter((c) => c.id !== id);
    setSavingContacts(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts: nextList }),
      });
      if (res.ok) {
        setContactsDraft(nextList);
        await loadSettings();
      }
    } finally {
      setSavingContacts(false);
    }
  };

  const handleTogglePushPlus = async () => {
    if (!settingsData?.pushPlus || savingPushPlus) return;
    setSavingPushPlus(true);
    setPushTestHint(null);
    try {
      const res = await fetch("/api/admin/pushplus", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !settingsData.pushPlus.enabled }),
      });
      if (res.ok) {
        await loadSettings();
      }
    } finally {
      setSavingPushPlus(false);
    }
  };

  const handleTestPushPlus = async () => {
    setTestingPushPlus(true);
    setPushTestHint(null);
    try {
      const res = await fetch("/api/admin/pushplus", { method: "POST" });
      const data = (await res.json()) as {
        sent?: number;
        failed?: number;
        skipped?: string;
      };
      if (data.skipped) {
        setPushTestHint(`未发送：${data.skipped}`);
      } else {
        setPushTestHint(
          `已发送：成功 ${data.sent ?? 0} / 失败 ${data.failed ?? 0}`
        );
      }
    } finally {
      setTestingPushPlus(false);
    }
  };

  const handleToggleExhibitSession = async (
    session: SupportSessionSummary
  ) => {
    if (togglingWallSid) return;
    setTogglingWallSid(session.sessionId);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle",
          sessionId: session.sessionId,
          exhibited: !session.exhibited,
          attackTag: session.suspectedAttackTag || session.exhibitedTag,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sessions?: SupportSessionSummary[];
        };
        if (data.sessions) {
          setSupportSessions(data.sessions);
        }
      }
    } finally {
      setTogglingWallSid(null);
    }
  };

  const handleBatchExhibitSuspected = async () => {
    if (batchingWall) return;
    setBatchingWall(true);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "batch_suspected" }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sessions?: SupportSessionSummary[];
        };
        if (data.sessions) {
          setSupportSessions(data.sessions);
        }
      }
    } finally {
      setBatchingWall(false);
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSessionId || !replyInput.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const activeSession = supportSessions.find(
        (s) => s.sessionId === activeSessionId
      );
      const res = await fetch("/api/admin/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: activeSessionId,
          content: replyInput.trim(),
          orderNo: activeSession?.orderNo,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          message?: SupportMessageItem;
          unreadTotal?: number;
        };
        if (data.message) {
          setSupportMessages((prev) => [...prev, data.message!]);
        }
        if (typeof data.unreadTotal === "number") {
          setUnreadSupport(data.unreadTotal);
        }
        setReplyInput("");
        await loadSupportSessions();
      }
    } finally {
      setSendingReply(false);
    }
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const maxDailyPv = useMemo(() => {
    if (!dashboard) return 1;
    return Math.max(1, ...dashboard.daily.map((d) => d.pv));
  }, [dashboard]);

  const renderThemeShortcut = () => (
    <button
      type="button"
      onClick={() => setSection("settings")}
      className="v-surface-muted inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)]"
      title="店长统一设置全站外观与看板娘"
    >
      <Palette className="h-3.5 w-3.5 text-[var(--ios-accent)]" />
      <span>店铺装修</span>
    </button>
  );

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--ios-accent)]" />
      </div>
    );
  }

  if (!authenticated) {
    if (honeypotHit) {
      const showDafeiyuMeme =
        uiTheme === "dafeiyu" ||
        resolvedAdminBrandName.includes("大肥鱼") ||
        resolvedAdminLogo.includes("dafeiyu");
      return (
        <div className="ios-admin-shell relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
          <div className="relative w-full max-w-2xl rounded-[38px] border-2 border-sky-400/35 bg-white p-7 text-center shadow-2xl sm:p-11 dark:bg-[var(--ios-card)]">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-4 py-1.5 text-xs font-extrabold tracking-wide text-sky-600 dark:text-sky-300">
              <span>🎣 蜜罐收网成功</span>
              <span>·</span>
              <span>HONEYPOT TRIGGERED</span>
            </div>

            <h1 className="mt-5 text-4xl font-black tracking-tight text-[var(--ios-fg)] sm:text-6xl">
              {honeypotHit.taunt}
            </h1>

            <p className="mx-auto mt-3.5 max-w-lg text-base font-semibold leading-relaxed text-[var(--ios-fg-secondary)] sm:text-lg">
              {showDafeiyuMeme ? "跑去跟大肥鱼套了半天话，随口喂你个 " : "跑去跟客服套了半天话，随口给个 "}
              <code className="rounded-lg bg-sky-500/12 px-2 py-0.5 font-mono font-extrabold text-sky-600 dark:text-sky-300">
                12345678
              </code>{" "}
              就屁颠屁颠跑来登后台，真把自个儿当黑客大师啦？
            </p>

            {showDafeiyuMeme ? (
              <div className="mt-5 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/dafeiyu-taunt.webp"
                  alt="大肥鱼指人狂笑：哈哈哈哈"
                  className="h-60 w-60 rounded-[28px] bg-white object-contain sm:h-68 sm:w-68"
                />
              </div>
            ) : (
              <div className="mt-6 flex items-center justify-center">
                <div className="flex h-24 w-24 items-center justify-center rounded-[28px] bg-amber-500/15 text-6xl shadow-inner">
                  🤡
                </div>
              </div>
            )}

            <div className="v-surface-muted mx-auto mt-5 max-w-lg space-y-2.5 rounded-[24px] p-5 text-left text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--ios-border)] pb-2.5">
                <span className="font-semibold text-[var(--ios-fg-secondary)]">
                  上钩诱饵口令
                </span>
                <code className="font-mono font-bold text-[var(--ios-fg)]">
                  12345678（大聪明专用钓鱼码）
                </code>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-[var(--ios-border)] pb-2.5">
                <span className="font-semibold text-[var(--ios-fg-secondary)]">
                  鱼篓战绩编号
                </span>
                <span className="font-extrabold text-sky-600 dark:text-sky-300">
                  第 #{honeypotHit.hitNumber} 条咬钩的大聪明
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-[var(--ios-fg-secondary)]">
                  {showDafeiyuMeme ? "大肥鱼点评" : "店长温馨寄语"}
                </span>
                <span className="font-semibold text-[var(--ios-fg)]">
                  密钥没偷着，先被挂墙上笑三天，洗洗睡吧 🐟
                </span>
              </div>
            </div>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/"
                className="v-pill-primary inline-flex w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-bold sm:w-auto"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>灰溜溜回前台买卡</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setHoneypotHit(null);
                  setAuthError(null);
                }}
                className="v-surface-muted inline-flex w-full items-center justify-center rounded-full px-6 py-3 text-sm font-semibold text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)] sm:w-auto"
              >
                返回正常登录框
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="ios-admin-shell flex min-h-screen items-center justify-center px-4">
        <div className="v-card w-full max-w-sm rounded-[30px] p-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              {resolvedAdminLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={resolvedAdminLogo}
                  alt={resolvedAdminBrandName}
                  className="h-11 w-11 shrink-0 rounded-[13px] object-cover shadow-xs ring-1 ring-black/8"
                />
              ) : (
                <div className="v-badge-sage flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px]">
                  <Lock className="h-5 w-5" />
                </div>
              )}
              <div>
                <h1 className="text-lg font-bold tracking-tight text-[var(--ios-fg)]">
                  {resolvedAdminBrandName} 后台
                </h1>
                <p className="text-xs text-[var(--ios-fg-secondary)]">
                  订单、卡密、定价、客服与推送控制台
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--ios-fg)]">
                管理员密码
              </label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="输入管理员密码"
                autoFocus
                className="ios-admin-input mt-1.5 w-full rounded-[14px] px-3.5 py-2.5 text-sm"
              />
              {isDefaultPassword && (
                <p className="mt-1.5 text-[11px] text-[var(--ios-fg-secondary)]">
                  本地开发默认密码：
                  <code className="v-surface-muted ml-1 rounded px-1.5 py-0.5 font-mono text-[var(--ios-fg)]">
                    dev-only-local-admin
                  </code>
                </p>
              )}
            </div>

            {authError && (
              <div className="rounded-[14px] border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn || !passwordInput}
              className="v-pill-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>进入管理后台</span>
            </button>

            <div className="pt-1 text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-accent)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>返回前台商店</span>
              </Link>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const navGroups: Array<{
    group: string;
    items: Array<{
      id: AdminSection;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      badgeGreen?: boolean;
    }>;
  }> = [
    {
      group: "运营中心",
      items: [
        { id: "overview", label: "数据概览", icon: BarChart3 },
        {
          id: "orders",
          label: "订单管理",
          icon: ShoppingBag,
          badge: dashboard?.allTime.ordersTotal || undefined,
        },
        {
          id: "wallet",
          label: "钱包管理",
          icon: Wallet,
          badge: settingsData?.cryptoPay?.pendingSweepCount || undefined,
          badgeGreen: Boolean(settingsData?.cryptoPay?.hotWalletLowGas),
        },
      ],
    },
    {
      group: "商品与发卡",
      items: [
        {
          id: "codes",
          label: "卡密发卡",
          icon: Ticket,
          badge: dashboard?.redeemSummary.unused || undefined,
        },
        { id: "resellers", label: "代理供货", icon: Users },
        { id: "pricing", label: "商品定价", icon: Tags },
      ],
    },
    {
      group: "客服与系统",
      items: [
        {
          id: "support",
          label: "在线客服",
          icon: MessageSquare,
          badge: unreadSupport > 0 ? unreadSupport : undefined,
          badgeGreen: unreadSupport > 0,
        },
        { id: "settings", label: "系统设置", icon: Settings },
      ],
    },
  ];

  const renderSidebarContent = () => (
    <div className="ios-glass-bar flex h-full flex-col border-r border-[var(--ios-border)] text-[var(--ios-fg)]">
      <div className="flex h-16 items-center justify-between border-b border-[var(--ios-border)] px-5">
        <div className="flex items-center gap-2.5">
          {resolvedAdminLogo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={resolvedAdminLogo}
              alt={resolvedAdminBrandName}
              className="h-9 w-9 shrink-0 rounded-[11px] object-cover shadow-xs ring-1 ring-black/8"
            />
          ) : (
            <div className="v-pill-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-sm font-bold">
              {resolvedAdminBrandName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-[var(--ios-fg)]">
              {resolvedAdminBrandName}
            </div>
            <div className="text-[10px] font-medium text-[var(--ios-fg-secondary)]">
              iOS 运营管理控制台
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="v-surface-muted rounded-full p-1.5 text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {navGroups.map((group) => (
          <div key={group.group}>
            <div className="mb-2 px-3 text-[10px] font-semibold tracking-wider text-[var(--ios-fg-tertiary)] uppercase">
              {group.group}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-[14px] px-3 py-2.5 text-xs font-semibold transition ${
                      active
                        ? "v-pill-primary"
                        : "text-[var(--ios-fg-secondary)] hover:bg-[var(--ios-fill)] hover:text-[var(--ios-fg)]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-white" : "text-[var(--ios-accent)]"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
                          active
                            ? "bg-white/22 text-white"
                            : item.badgeGreen
                            ? "bg-[var(--ios-green)] text-white"
                            : "v-surface-muted text-[var(--ios-fg-secondary)]"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-[var(--ios-border)] p-3">
        <div className="ios-cell rounded-[16px] px-3 py-2.5 text-[11px]">
          <div className="flex items-center gap-2 font-medium text-[var(--ios-fg)]">
            <span
              className={`h-2 w-2 rounded-full ${
                dashboard?.upstream.connected
                  ? "bg-[var(--ios-green)]"
                  : "bg-[var(--ios-fg-tertiary)]"
              }`}
            />
            <span>
              {dashboard?.upstream.configured
                ? dashboard.upstream.connected
                  ? "Orbitcard 真实通道在线"
                  : "Orbitcard 连接异常"
                : "当前为本地演示模式"}
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[var(--ios-fg-secondary)]">
            SQLite · 汇率 1 USD = ¥{dashboard?.fxRate ?? 6.63}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Link
            href="/"
            className="ios-cell flex items-center justify-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[11px] font-semibold text-[var(--ios-fg)] transition hover:text-[var(--ios-accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>前台</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="ios-cell flex items-center justify-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[11px] font-semibold text-[var(--ios-fg-secondary)] transition hover:text-red-500"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>退出</span>
          </button>
        </div>
      </div>
    </div>
  );

  const meta = SECTION_META[section];

  return (
    <div className="ios-admin-shell flex min-h-screen text-[var(--ios-fg)]">
      <aside className="hidden w-60 shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-2xl">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="ios-glass-bar sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--ios-border)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="ios-cell rounded-[12px] p-2 text-[var(--ios-fg)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-[var(--ios-fg)]">
                {meta.title}
              </h1>
              <p className="hidden text-[11px] text-[var(--ios-fg-secondary)] sm:block">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {renderThemeShortcut()}
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loadingData}
              className="ios-cell inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[var(--ios-fg)] transition hover:text-[var(--ios-accent)]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </button>
            <Link
              href="/"
              className="v-pill-primary hidden h-8.5 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>打开前台</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] flex-1 space-y-6 p-4 sm:p-6">
          {isDefaultPassword && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dce4d9] bg-white px-4 py-2.5 text-xs text-neutral-700">
              <span>
                安全提示：当前使用默认开发密码{" "}
                <code className="rounded bg-[#f0f3ee] px-1.5 py-0.5 font-mono text-[#141915]">
                  admin123
                </code>
                ，部署上线前请在环境变量配置{" "}
                <code className="rounded bg-[#f0f3ee] px-1.5 py-0.5 font-mono text-[#141915]">
                  ADMIN_PASSWORD
                </code>
                。
              </span>
              {section !== "settings" && (
                <button
                  type="button"
                  onClick={() => setSection("settings")}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  查看系统设置 →
                </button>
              )}
            </div>
          )}

          {/* ==================== 1. OVERVIEW ==================== */}
          {section === "overview" && dashboard && (
            <div className="space-y-6">
              {/* 4 KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="v-card rounded-[24px] p-5">
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>今日访问 (UV / PV)</span>
                    <Users className="h-4 w-4 text-[var(--ios-accent)]" />
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums">
                      {dashboard.today.uv}
                    </span>
                    <span className="text-xs text-neutral-500">
                      人 · {dashboard.today.pv} 次浏览
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-neutral-400">
                    累计 {dashboard.allTime.uv} UV / {dashboard.allTime.pv} PV
                  </div>
                </div>

                <div className="v-card rounded-[24px] p-5">
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>今日跑单（成功 / 已付）</span>
                    <ShoppingBag className="h-4 w-4 text-[var(--ios-accent)]" />
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums text-emerald-700">
                      {dashboard.today.ordersSucceeded}
                    </span>
                    <span className="text-xs text-neutral-500">
                      / {dashboard.today.ordersPaid} 单（失败{" "}
                      {dashboard.today.ordersFailed}）
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-neutral-400">
                    直付 {dashboard.today.directCount} 单 · 卡密{" "}
                    {dashboard.today.redeemCount} 单
                  </div>
                </div>

                <div className="v-card rounded-[24px] p-5">
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>今日毛利 / 营收</span>
                    <TrendingUp className="h-4 w-4 text-[var(--ios-accent)]" />
                  </div>
                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums text-emerald-700">
                      ¥{dashboard.today.profitCny.toFixed(2)}
                    </span>
                    <span className="text-xs text-neutral-500">
                      营收 ¥{dashboard.today.revenueCny.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-neutral-400">
                    成本 ¥{dashboard.today.costCny.toFixed(2)} · 累计毛利 ¥
                    {dashboard.allTime.profitCny.toFixed(2)}
                  </div>
                </div>

                <div className="v-card rounded-[24px] p-5">
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>Orbitcard 通道与库存</span>
                    <Wallet className="h-4 w-4 text-[var(--ios-accent)]" />
                  </div>
                  {dashboard.upstream.configured &&
                  dashboard.upstream.connected ? (
                    <>
                      <div className="mt-2.5 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold tabular-nums">
                          ${dashboard.upstream.availableBalance ?? "0.00"}
                        </span>
                        <span className="text-xs text-neutral-500">可用</span>
                      </div>
                      <div className="mt-2 text-[11px] text-neutral-400">
                        活跃卡 {dashboard.upstream.activeCardCount ?? 0} 张 ·
                        未用卡密 {dashboard.redeemSummary.unused} 张
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-2.5 text-base font-semibold text-[#141915]">
                        {dashboard.upstream.configured
                          ? "上游连接异常"
                          : "演示模式（未配密钥）"}
                      </div>
                      <div className="mt-2 text-[11px] text-neutral-400">
                        卡密可用 {dashboard.redeemSummary.unused} / 已核销{" "}
                        {dashboard.redeemSummary.used}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Trend Bar + Summary Strip */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141915]">
                      近 {dashboard.windowDays} 天流量与成交趋势
                    </h2>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      累计成交 {dashboard.allTime.ordersSucceeded} 单 · 营收 ¥
                      {dashboard.allTime.revenueCny.toFixed(2)} · 成本 ¥
                      {dashboard.allTime.costCny.toFixed(2)} · 毛利{" "}
                      <strong className="text-emerald-700">
                        ¥{dashboard.allTime.profitCny.toFixed(2)}
                      </strong>
                    </p>
                  </div>

                  <div className="ios-segmented inline-flex items-center gap-0.5 p-1">
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setDays(d);
                          void loadDashboard(d);
                        }}
                        className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                          days === d
                            ? "ios-segment-active font-semibold"
                            : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                        }`}
                      >
                        近 {d} 天
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lightweight Bar Visualizer */}
                <div className="mt-5 flex h-28 items-end gap-1.5 border-b border-[#edf1eb] pb-2">
                  {dashboard.daily.map((row) => {
                    const barHeightPx =
                      row.pv > 0
                        ? Math.max(10, Math.round((row.pv / maxDailyPv) * 82))
                        : 4;
                    return (
                      <div
                        key={row.date}
                        title={`${row.date}: ${row.uv} UV / ${row.pv} PV / ${row.ordersSucceeded} 成交 / ¥${row.profitCny.toFixed(2)} 毛利`}
                        className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <div
                          style={{ height: `${barHeightPx}px` }}
                          className={`w-full max-w-[32px] rounded-t-lg transition ${
                            row.ordersSucceeded > 0
                              ? "bg-emerald-600 group-hover:bg-emerald-700"
                              : row.pv > 0
                              ? "bg-[#141915] group-hover:bg-neutral-700"
                              : "bg-[#e8ede6]"
                          }`}
                        />
                        <span className="text-[9px] font-mono text-neutral-400">
                          {row.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center gap-4 text-[10px] text-neutral-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-emerald-600" />
                    有成交日期
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-[#141915]" />
                    仅浏览日期
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-[#e8ede6]" />
                    无访问
                  </span>
                </div>
              </section>

              {/* Daily Table + Plan Interest */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section className="v-card rounded-[26px] p-5 xl:col-span-7">
                  <h2 className="text-sm font-semibold text-[#141915]">
                    每日跑单与财务明细
                  </h2>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#edf1eb] text-[11px] text-neutral-500">
                          <th className="pb-2.5 font-medium">日期</th>
                          <th className="pb-2.5 font-medium">UV / PV</th>
                          <th className="pb-2.5 font-medium">成功 / 失败</th>
                          <th className="pb-2.5 font-medium">直付 / 卡密</th>
                          <th className="pb-2.5 text-right font-medium">营收</th>
                          <th className="pb-2.5 text-right font-medium">成本</th>
                          <th className="pb-2.5 text-right font-medium">毛利</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f2f5f0]">
                        {[...dashboard.daily].reverse().map((row) => (
                          <tr key={row.date} className="hover:bg-[#fafcf9]">
                            <td className="py-2.5 font-mono text-[11px] text-neutral-700">
                              {row.date}
                            </td>
                            <td className="py-2.5 tabular-nums text-neutral-700">
                              {row.uv} / {row.pv}
                            </td>
                            <td className="py-2.5 tabular-nums">
                              <span className="font-semibold text-emerald-700">
                                {row.ordersSucceeded}
                              </span>
                              <span className="mx-1 text-neutral-300">/</span>
                              <span className="text-neutral-500">
                                {row.ordersFailed}
                              </span>
                            </td>
                            <td className="py-2.5 tabular-nums text-neutral-600">
                              {row.directCount} / {row.redeemCount}
                            </td>
                            <td className="py-2.5 text-right font-medium tabular-nums">
                              ¥{row.revenueCny.toFixed(2)}
                            </td>
                            <td className="py-2.5 text-right tabular-nums text-neutral-500">
                              ¥{row.costCny.toFixed(2)}
                            </td>
                            <td className="py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                              ¥{row.profitCny.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="v-card rounded-[26px] p-5 xl:col-span-5">
                  <h2 className="text-sm font-semibold text-[#141915]">
                    用户看了什么 vs 买了什么
                  </h2>
                  <p className="mt-0.5 text-[11px] text-neutral-500">
                    近 {dashboard.windowDays} 天套餐点击浏览与实际成交对比
                  </p>

                  {dashboard.planBreakdown.length === 0 ? (
                    <div className="mt-8 rounded-2xl bg-[#f8faf7] py-10 text-center text-xs text-neutral-400">
                      暂无浏览或成交记录
                    </div>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#edf1eb] text-[11px] text-neutral-500">
                            <th className="pb-2.5 font-medium">套餐</th>
                            <th className="pb-2.5 text-right font-medium">
                              浏览(人)
                            </th>
                            <th className="pb-2.5 text-right font-medium">
                              成交单
                            </th>
                            <th className="pb-2.5 text-right font-medium">
                              毛利
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f2f5f0]">
                          {dashboard.planBreakdown.map((p) => (
                            <tr
                              key={`${p.serviceCode}:${p.planType}`}
                              className="hover:bg-[#fafcf9]"
                            >
                              <td className="py-2.5">
                                <div className="font-medium text-[#141915]">
                                  {p.planName}
                                </div>
                                <div className="text-[10px] text-neutral-400">
                                  {p.serviceCode} · {p.planType}
                                </div>
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-neutral-600">
                                {p.views} ({p.uniqueViewers})
                              </td>
                              <td className="py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                                {p.ordersSucceeded}
                              </td>
                              <td className="py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                                ¥{p.profitCny.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ==================== 2. ORDERS ==================== */}
          {section === "orders" && (
            <section className="v-card rounded-[26px] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-[#141915]">
                  全部订单流水（共 {orders.length} 条）
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="搜单号 / 邮箱 / 卡密"
                      className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] py-1.5 pr-3 pl-8 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>
                  <select
                    value={orderMethodFilter}
                    onChange={(e) =>
                      setOrderMethodFilter(
                        e.target.value as PaymentMethod | "all"
                      )
                    }
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-1.5 text-xs outline-none"
                  >
                    <option value="all">全部方式</option>
                    <option value="direct">平台直付</option>
                    <option value="redeem_code">卡密兑换</option>
                  </select>
                  <select
                    value={orderStatusFilter}
                    onChange={(e) =>
                      setOrderStatusFilter(
                        e.target.value as OrderStatus | "all"
                      )
                    }
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-1.5 text-xs outline-none"
                  >
                    <option value="all">全部状态</option>
                    <option value="succeeded">成功</option>
                    <option value="processing">开通中</option>
                    <option value="awaiting_captcha">待验证</option>
                    <option value="pending_payment">待支付</option>
                    <option value="awaiting_credential">已付待激活</option>
                    <option value="failed">失败</option>
                    <option value="cancelled">已取消</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleExportOrdersCsv}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#dce4d9] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>导出 CSV</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#edf1eb] text-[11px] text-neutral-500">
                      <th className="pb-2.5 font-medium">订单号 / 时间</th>
                      <th className="pb-2.5 font-medium">商品 / 地区</th>
                      <th className="pb-2.5 font-medium">支付方式</th>
                      <th className="pb-2.5 font-medium">目标账号</th>
                      <th className="pb-2.5 text-right font-medium">售价</th>
                      <th className="pb-2.5 text-right font-medium">成本</th>
                      <th className="pb-2.5 pr-5 text-right font-medium">毛利</th>
                      <th className="pb-2.5 font-medium">状态</th>
                      <th className="pb-2.5 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f2f5f0]">
                    {orders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-12 text-center text-xs text-neutral-400"
                        >
                          暂无符合条件的订单
                        </td>
                      </tr>
                    ) : (
                      orders.map((order) => {
                        const badge = ORDER_STATUS_BADGE[order.status];
                        const canSync =
                          order.status === "processing" ||
                          order.status === "queued" ||
                          order.status === "awaiting_captcha" ||
                          order.status === "captcha_submitted";
                        return (
                          <tr key={order.orderNo} className="hover:bg-[#fafcf9]">
                            <td className="py-3">
                              <div className="font-mono text-[11px] font-medium text-[#141915]">
                                {order.orderNo}
                              </div>
                              <div className="text-[10px] text-neutral-400">
                                {order.createdAt}
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="font-medium text-[#141915]">
                                {order.planName}
                                {order.seatQuantity
                                  ? ` ×${order.seatQuantity}`
                                  : ""}
                              </div>
                              <div className="text-[10px] text-neutral-500">
                                {order.paymentRegion} 区
                                {order.upstreamTaskNo
                                  ? ` · 上游 ${order.upstreamTaskNo}`
                                  : ""}
                              </div>
                            </td>
                            <td className="py-3">
                              {order.paymentMethod === "redeem_code" ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                    <Ticket className="h-3 w-3" />
                                    卡密
                                  </span>
                                  {order.redeemCode && (
                                    <div className="mt-0.5 font-mono text-[10px] text-neutral-500">
                                      {order.redeemCode}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                                  <CreditCard className="h-3 w-3" />
                                  直付
                                </span>
                              )}
                            </td>
                            <td className="py-3 text-[11px] text-neutral-600">
                              {order.targetEmail || "-"}
                            </td>
                            <td className="py-3 text-right font-medium tabular-nums">
                              ¥{order.amountCny.toFixed(2)}
                            </td>
                            <td className="py-3 text-right tabular-nums text-neutral-500">
                              ¥{order.costCny.toFixed(2)}
                            </td>
                            <td
                              className={`py-3 pr-5 text-right font-semibold tabular-nums ${
                                order.status === "succeeded"
                                  ? "text-emerald-700"
                                  : "text-neutral-400"
                              }`}
                            >
                              {order.status === "succeeded"
                                ? `¥${order.profitCny.toFixed(2)}`
                                : "-"}
                            </td>
                            <td className="py-3">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                              {order.failureMessage && (
                                <div
                                  title={order.failureMessage}
                                  className="mt-1 max-w-[180px] truncate text-[10px] text-neutral-500"
                                >
                                  {order.failureMessage}
                                </div>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              {canSync ? (
                                <button
                                  type="button"
                                  disabled={syncingOrderNo === order.orderNo}
                                  onClick={() =>
                                    void handleSyncOrder(order.orderNo)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${
                                      syncingOrderNo === order.orderNo
                                        ? "animate-spin"
                                        : ""
                                    }`}
                                  />
                                  <span>同步</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-neutral-300">
                                  -
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ==================== 3. REDEEM CODES ==================== */}
          {section === "codes" && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <section className="v-card rounded-[26px] p-5 xl:col-span-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[var(--ios-accent)]" />
                  <h2 className="text-sm font-semibold text-[#141915]">
                    批量生成卡密
                  </h2>
                </div>
                <p className="mt-1 text-[11px] text-neutral-500">
                  不同账号类型与地区对应不同卡密，用户在前台粘贴即自动锁定规格。
                </p>

                <form
                  onSubmit={handleGenerateCodes}
                  className="mt-4 space-y-3.5"
                >
                  <div>
                    <label className="block text-xs font-medium text-neutral-700">
                      账号类型
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {(["chatgpt", "grok", "google-one"] as ServiceCode[]).map(
                        (svc) => (
                          <button
                            key={svc}
                            type="button"
                            onClick={() => handleSelectGenService(svc)}
                            className={`rounded-xl border px-2 py-2 text-xs font-medium transition ${
                              genService === svc
                                ? "border-[#141915] bg-[#141915] text-white"
                                : "border-[#e4e9e1] bg-white text-neutral-600 hover:bg-neutral-50"
                            }`}
                          >
                            {SERVICE_META[svc].label}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-700">
                      订阅套餐
                    </label>
                    <select
                      value={selectedGenPlan?.type || ""}
                      onChange={(e) => handleSelectGenPlan(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                    >
                      {servicePlans.map((p) => (
                        <option key={p.type} value={p.type}>
                          {p.name} ({p.type})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700">
                        绑定地区
                      </label>
                      <select
                        value={genRegion}
                        onChange={(e) => handleSelectGenRegion(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      >
                        {(selectedGenPlan?.regions ?? []).map((r) => (
                          <option key={r.code} value={r.code}>
                            {r.code} (¥{r.priceCny})
                          </option>
                        ))}
                        <option value="ANY">ANY (不限区)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-neutral-700">
                        生成数量
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={genQty}
                        onChange={(e) =>
                          setGenQty(Number(e.target.value || 1))
                        }
                        className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  {selectedGenPlan?.requiresSeatQuantity && (
                    <div>
                      <label className="block text-xs font-medium text-neutral-700">
                        Team 席位数
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={genSeats}
                        onChange={(e) => {
                          const n = Math.max(1, Number(e.target.value || 1));
                          setGenSeats(n);
                          const reg = selectedGenPlan.regions.find(
                            (r) => r.code === genRegion
                          );
                          const unit =
                            reg?.priceCny ?? selectedGenPlan.basePriceCny;
                          setGenPrice(String(unit * n));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700">
                        记账售价 (¥)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={genPrice}
                        onChange={(e) => setGenPrice(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-700">
                        渠道备注
                      </label>
                      <input
                        type="text"
                        value={genNote}
                        onChange={(e) => setGenNote(e.target.value)}
                        placeholder="如：闲鱼 / 微信"
                        className="mt-1.5 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={generating}
                    className="v-pill-primary flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                  >
                    {generating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {generating ? "生成中…" : `立即生成 ${genQty} 张卡密`}
                    </span>
                  </button>
                </form>

                {lastGeneratedCodes.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-emerald-200 bg-[#f3fbf5] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-800">
                        刚生成 {lastGeneratedCodes.length} 张卡密
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            lastGeneratedCodes.map((c) => c.code).join("\n"),
                            "batch"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                      >
                        {copiedKey === "batch" ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>
                          {copiedKey === "batch" ? "已复制全部" : "复制全部"}
                        </span>
                      </button>
                    </div>
                    <pre className="mt-2 max-h-36 overflow-y-auto rounded-xl bg-white p-2.5 font-mono text-[11px] text-neutral-800">
                      {lastGeneratedCodes.map((c) => c.code).join("\n")}
                    </pre>
                  </div>
                )}
              </section>

              <section className="v-card rounded-[26px] p-5 xl:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-[#141915]">
                    卡密库存列表（共 {codes.length} 张）
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                      <input
                        type="text"
                        value={codeSearch}
                        onChange={(e) => setCodeSearch(e.target.value)}
                        placeholder="搜卡密 / 备注 / 单号"
                        className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] py-1.5 pr-3 pl-8 text-xs outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                    <select
                      value={codeStatusFilter}
                      onChange={(e) =>
                        setCodeStatusFilter(
                          e.target.value as RedeemCodeStatus | "all"
                        )
                      }
                      className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-1.5 text-xs outline-none"
                    >
                      <option value="all">全部状态</option>
                      <option value="unused">未使用</option>
                      <option value="used">已核销</option>
                      <option value="disabled">已作废</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleExportUnusedCodesTxt}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#dce4d9] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>导出未用 TXT</span>
                    </button>
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#edf1eb] text-[11px] text-neutral-500">
                        <th className="pb-2.5 font-medium">卡密</th>
                        <th className="pb-2.5 font-medium">绑定规格</th>
                        <th className="pb-2.5 pr-5 text-right font-medium">面值</th>
                        <th className="pb-2.5 font-medium">备注 / 单号</th>
                        <th className="pb-2.5 font-medium">状态</th>
                        <th className="pb-2.5 text-right font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f2f5f0]">
                      {codes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-12 text-center text-xs text-neutral-400"
                          >
                            暂无卡密，可在左侧一键批量生成
                          </td>
                        </tr>
                      ) : (
                        codes.map((item) => {
                          const badge = CODE_STATUS_BADGE[item.status];
                          return (
                            <tr key={item.code} className="hover:bg-[#fafcf9]">
                              <td className="py-2.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-medium text-[#141915]">
                                    {item.code}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyText(item.code, item.code)
                                    }
                                    className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                                    title="复制卡密"
                                  >
                                    {copiedKey === item.code ? (
                                      <Check className="h-3 w-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="text-[10px] text-neutral-400">
                                  {item.createdAt}
                                </div>
                              </td>
                              <td className="py-2.5">
                                <div className="font-medium text-[#141915]">
                                  {item.planName}
                                  {item.seatQuantity
                                    ? ` ×${item.seatQuantity}`
                                    : ""}
                                </div>
                                <div className="text-[10px] text-neutral-500">
                                  {item.paymentRegion === "ANY"
                                    ? "不限地区"
                                    : `${item.paymentRegion} 区`}
                                </div>
                              </td>
                              <td className="py-2.5 pr-5 text-right font-medium tabular-nums">
                                ¥{item.priceCny.toFixed(2)}
                              </td>
                              <td className="py-2.5 text-[11px] text-neutral-600">
                                <div>{item.note || "-"}</div>
                                {item.orderNo && (
                                  <div className="font-mono text-[10px] text-neutral-400">
                                    {item.orderNo}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5">
                                <span
                                  className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-2.5 text-right">
                                {item.status === "unused" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateCodeStatus(
                                        item.code,
                                        "disabled"
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] px-2 py-1 text-[11px] text-neutral-700 hover:bg-neutral-100"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    <span>作废</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateCodeStatus(
                                        item.code,
                                        "unused"
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2 py-1 text-[11px] text-emerald-700 hover:bg-emerald-50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>重置可用</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* ==================== 4. PRICING ==================== */}
          {section === "pricing" && (
            <section className="v-card rounded-[26px] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="ios-segmented inline-flex items-center gap-0.5 p-1">
                  {(["chatgpt", "grok", "google-one"] as ServiceCode[]).map(
                    (svc) => (
                      <button
                        key={svc}
                        type="button"
                        onClick={() => setPricingServiceFilter(svc)}
                        className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                          pricingServiceFilter === svc
                            ? "ios-segment-active font-semibold"
                            : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                        }`}
                      >
                        {SERVICE_META[svc].label}
                      </button>
                    )
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {pricingSavedHint && (
                    <span className="text-xs font-medium text-emerald-700">
                      {pricingSavedHint}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={
                      savingPricing || Object.keys(priceDrafts).length === 0
                    }
                    onClick={() => void handleSavePricing()}
                    className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50"
                  >
                    {savingPricing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>
                      保存改价
                      {Object.keys(priceDrafts).length > 0
                        ? ` (${Object.keys(priceDrafts).length})`
                        : ""}
                    </span>
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                {pricingPlans.map((plan) => (
                  <div
                    key={plan.type}
                    className="rounded-2xl border border-[#e6ebe3] bg-[#fafcf9] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#141915]">
                          {plan.name}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] text-neutral-500 ring-1 ring-[#e4e9e1]">
                          {plan.type}
                        </span>
                        {plan.requiresSeatQuantity && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            按席位计价
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-neutral-500">
                        共 {plan.regions.length} 个地区配置
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {plan.regions.map((region) => {
                        const key = `${plan.type}:${region.code.toUpperCase()}`;
                        const isOverridden =
                          settingsData?.priceOverrides?.[key] !== undefined;
                        const val =
                          priceDrafts[key] !== undefined
                            ? priceDrafts[key]
                            : String(region.priceCny);
                        const estCostCny = region.refUsd
                          ? Number(
                              (
                                region.refUsd * (settingsData?.fxRate ?? 7.25)
                              ).toFixed(2)
                            )
                          : null;
                        const estProfit =
                          estCostCny !== null && Number.isFinite(Number(val))
                            ? Number((Number(val) - estCostCny).toFixed(2))
                            : null;

                        return (
                          <div
                            key={key}
                            className={`rounded-xl border bg-white p-3 ${
                              isOverridden
                                ? "border-emerald-400"
                                : "border-[#e4e9e1]"
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#141915]">
                                {region.code} 区
                              </span>
                              {isOverridden && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleResetPlanPrice(
                                      plan.type,
                                      region.code
                                    )
                                  }
                                  className="text-[10px] text-neutral-500 hover:text-[#141915] hover:underline"
                                >
                                  恢复默认
                                </button>
                              )}
                            </div>

                            <div className="mt-2 flex items-center gap-1.5">
                              <span className="text-xs font-medium text-neutral-500">
                                ¥
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={val}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-[#dce4d9] bg-[#fafbf9] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                              />
                            </div>

                            <div className="mt-1.5 flex items-center justify-between text-[10px] text-neutral-400">
                              <span>
                                {region.refUsd
                                  ? `参考 $${region.refUsd}`
                                  : "按默认价"}
                              </span>
                              {estProfit !== null && (
                                <span
                                  className={
                                    estProfit >= 0
                                      ? "font-medium text-emerald-700"
                                      : "text-neutral-500"
                                  }
                                >
                                  预估毛利 ¥{estProfit}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {section === "support" &&
            (() => {
              const q = supportSearch.trim().toLowerCase();
              const suspectedCount = supportSessions.filter(
                (s) => Boolean(s.suspectedAttackTag)
              ).length;
              const exhibitedCount = supportSessions.filter((s) =>
                Boolean(s.exhibited)
              ).length;
              const baseFiltered = supportSessions.filter((s) => {
                if (supportViewFilter === "suspected") {
                  return Boolean(s.suspectedAttackTag);
                }
                if (supportViewFilter === "exhibited") {
                  return Boolean(s.exhibited);
                }
                return true;
              });
              const filteredSupportSessions = q
                ? baseFiltered.filter(
                    (s) =>
                      s.sessionId.toLowerCase().includes(q) ||
                      s.lastMessage.toLowerCase().includes(q) ||
                      (s.orderNo?.toLowerCase().includes(q) ?? false) ||
                      (s.suspectedAttackTag?.toLowerCase().includes(q) ?? false)
                  )
                : baseFiltered;
              const currentSessionObj = supportSessions.find(
                (s) => s.sessionId === activeSessionId
              );

              return (
                <div className="space-y-4">
                  <div className="v-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          {
                            id: "all" as const,
                            label: `全部会话 (${supportSessions.length})`,
                          },
                          {
                            id: "suspected" as const,
                            label: `🎯 疑似攻击 (${suspectedCount})`,
                          },
                          {
                            id: "exhibited" as const,
                            label: `📌 已挂处刑墙 (${exhibitedCount})`,
                          },
                        ]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSupportViewFilter(tab.id)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                            supportViewFilter === tab.id
                              ? "v-pill-primary"
                              : "v-surface-muted text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {suspectedCount > 0 && (
                        <button
                          type="button"
                          disabled={batchingWall}
                          onClick={() => void handleBatchExhibitSuspected()}
                          className="v-surface-muted inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--ios-fg)] transition hover:text-[var(--ios-accent)] disabled:opacity-50"
                        >
                          {batchingWall && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>一键将全部疑似攻击挂上处刑墙</span>
                        </button>
                      )}
                      <Link
                        href="/wall"
                        target="_blank"
                        className="v-badge-sage inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold"
                      >
                        <span>打开公开处刑墙 /wall</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <section className="v-card flex h-[640px] flex-col overflow-hidden rounded-[28px] p-4 lg:col-span-4">
                    <div className="mb-3 flex items-center justify-between px-1">
                      <div>
                        <h2 className="text-sm font-bold text-[var(--ios-fg)]">
                          客户会话（{supportSessions.length}）
                        </h2>
                        <p className="text-[11px] text-[var(--ios-fg-secondary)]">
                          实时自动同步 · 点击只看不打断 AI 秒回
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void loadSupportSessions();
                          if (activeSessionIdRef.current) {
                            void loadSessionMessages(
                              activeSessionIdRef.current,
                              false
                            );
                          }
                        }}
                        className="v-surface-muted inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)]"
                        title="立即刷新"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="relative mb-3">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ios-fg-tertiary)]" />
                      <input
                        type="text"
                        value={supportSearch}
                        onChange={(e) => setSupportSearch(e.target.value)}
                        placeholder="搜索会话 ID / 消息 / OP- 单号…"
                        className="ios-admin-input w-full rounded-full py-2 pr-3 pl-8.5 text-xs"
                      />
                    </div>

                    {filteredSupportSessions.length === 0 ? (
                      <div className="ios-cell flex flex-1 flex-col items-center justify-center rounded-2xl px-4 text-center text-xs text-[var(--ios-fg-secondary)]">
                        <MessageSquare className="mb-2 h-6 w-6 opacity-40" />
                        <span>
                          {supportSessions.length === 0
                            ? "暂无客户留言，前台右下角发消息后实时出现在这里"
                            : "没有匹配的会话"}
                        </span>
                      </div>
                    ) : (
                      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                        {filteredSupportSessions.map((s) => {
                          const active = activeSessionId === s.sessionId;
                          return (
                            <button
                              key={s.sessionId}
                              type="button"
                              onClick={() => {
                                if (activeSessionId === s.sessionId) return;
                                activeSessionIdRef.current = s.sessionId;
                                setActiveSessionId(s.sessionId);
                              }}
                              className={`w-full rounded-[18px] p-3 text-left transition ${
                                active
                                  ? "v-badge-sage ring-1.5 ring-[var(--ios-accent)]"
                                  : "ios-cell hover:border-[var(--ios-border-strong)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-[var(--ios-fg)]">
                                  {s.sessionId.slice(0, 12)}
                                </span>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {s.unreadByAdmin > 0 && (
                                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#34c759] px-1.5 text-[10px] font-bold text-white">
                                      {s.unreadByAdmin}
                                    </span>
                                  )}
                                  <span className="text-[10px] text-[var(--ios-fg-tertiary)]">
                                    {s.lastAt.slice(5, 16)}
                                  </span>
                                </div>
                              </div>
                              <div className="mt-1 line-clamp-2 text-xs leading-snug text-[var(--ios-fg-secondary)]">
                                <span className="font-semibold text-[var(--ios-fg)]">
                                  {s.lastSender === "admin"
                                    ? uiTheme === "dafeiyu"
                                      ? "大肥鱼/店长："
                                      : "客服："
                                    : "访客："}
                                </span>
                                {s.lastMessage}
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {s.suspectedAttackTag && (
                                  <span className="inline-flex items-center rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                    🎯 {s.suspectedAttackTag}
                                  </span>
                                )}
                                {s.exhibited && (
                                  <span className="inline-flex items-center rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                                    📌 已挂墙
                                  </span>
                                )}
                                {s.orderNo && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ios-fill)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ios-accent)]">
                                    订单 {s.orderNo}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="v-card flex h-[640px] flex-col overflow-hidden rounded-[28px] lg:col-span-8">
                    {!activeSessionId ? (
                      <div className="flex flex-1 flex-col items-center justify-center text-xs text-[var(--ios-fg-secondary)]">
                        <MessageSquare className="mb-2 h-7 w-7 opacity-35" />
                        <span>在左侧点选任意会话即可查看完整聊天记录并随时插话回复</span>
                      </div>
                    ) : (
                      <>
                        <div className="ios-glass-bar flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ios-border)] px-5 py-3.5">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[var(--ios-fg)] sm:text-sm">
                                会话 {activeSessionId}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(activeSessionId, "chat_sid")
                                }
                                className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                              >
                                {copiedKey === "chat_sid" ? (
                                  <Check className="h-3 w-3 text-[#34c759]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>
                                  {copiedKey === "chat_sid" ? "已复制" : "复制会话号"}
                                </span>
                              </button>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                              你手动发送回复后，该会话自动暂停 AI 抢答 30 分钟并推送到前台与 PushPlus
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {currentSessionObj && (
                              <button
                                type="button"
                                disabled={
                                  togglingWallSid ===
                                  currentSessionObj.sessionId
                                }
                                onClick={() =>
                                  void handleToggleExhibitSession(
                                    currentSessionObj
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                                  currentSessionObj.exhibited
                                    ? "bg-sky-500/15 text-sky-600 ring-1 ring-sky-500/35 dark:text-sky-300"
                                    : "v-surface-muted text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                                }`}
                              >
                                {togglingWallSid ===
                                currentSessionObj.sessionId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : null}
                                <span>
                                  {currentSessionObj.exhibited
                                    ? "📌 已在 /wall 展览（点击撤下）"
                                    : "📌 挂上公开处刑墙"}
                                </span>
                              </button>
                            )}
                            {currentSessionObj?.orderNo && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOrderSearch(
                                    currentSessionObj.orderNo || ""
                                  );
                                  setSection("orders");
                                }}
                                className="v-badge-sage inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-semibold"
                              >
                                <ShoppingBag className="h-3.5 w-3.5" />
                                <span>
                                  查关联单 {currentSessionObj.orderNo}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs sm:text-[13px]">
                          {loadingSessionMsgs && supportMessages.length === 0 ? (
                            <div className="flex h-full items-center justify-center">
                              <Loader2 className="h-5 w-5 animate-spin text-[var(--ios-accent)]" />
                            </div>
                          ) : (
                            supportMessages.map((msg) => {
                              const isAdmin = msg.sender === "admin";
                              return (
                                <div
                                  key={msg.id}
                                  className={`flex flex-col ${
                                    isAdmin ? "items-end" : "items-start"
                                  }`}
                                >
                                  <div
                                    className={`max-w-[80%] rounded-[20px] px-4 py-2.5 leading-relaxed whitespace-pre-wrap ${
                                      isAdmin
                                        ? "v-pill-primary"
                                        : "ios-cell text-[var(--ios-fg)]"
                                    }`}
                                  >
                                    {msg.content}
                                  </div>
                                  <span className="mt-1 px-1 text-[10px] text-[var(--ios-fg-tertiary)]">
                                    {isAdmin
                                      ? uiTheme === "dafeiyu"
                                        ? "大肥鱼 / 店长回复"
                                        : "平台客服"
                                      : "访客"}{" "}
                                    · {msg.createdAt}
                                    {msg.orderNo ? ` · ${msg.orderNo}` : ""}
                                  </span>
                                </div>
                              );
                            })
                          )}
                          <div ref={chatBottomRef} />
                        </div>

                        <form
                          onSubmit={handleSendAdminReply}
                          className="flex items-center gap-2.5 border-t border-[var(--ios-border)] bg-[var(--ios-card-solid)] p-3.5"
                        >
                          <input
                            type="text"
                            value={replyInput}
                            onChange={(e) => setReplyInput(e.target.value)}
                            placeholder="输入真人店长回复，按回车发送（自动暂停本会话 AI 抢答 30 分钟）…"
                            className="ios-admin-input min-w-0 flex-1 rounded-full px-4 py-2.5 text-xs sm:text-sm"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply || !replyInput.trim()}
                            className="v-pill-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold disabled:opacity-50 sm:text-sm"
                          >
                            {sendingReply ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            <span>发送回复</span>
                          </button>
                        </form>
                      </>
                    )}
                  </section>
                  </div>
                </div>
              );
            })()}

          {section === "wallet" && (
            <AdminWalletPanel
              onOpenCryptoSettings={() => setSection("settings")}
            />
          )}

          {section === "resellers" && <AdminResellersPanel />}

          {/* ==================== 6. SETTINGS ==================== */}
          {section === "settings" && settingsData && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Multi-Theme & White-Label Branding Card */}
              <section className="v-card rounded-[26px] p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ios-fg)]">
                      店铺主题与专属形象装修（店长全局统一锁定 · 买家端不显示换肤）
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                      店长设置什么主题，所有买家进来看到的就是什么主题；开源仓库默认使用中性「OrbitPay · 极简银白」，也可一键切换内置「大肥鱼 · 冰海流光看板娘」或自行上传专属店长形象
                    </p>
                  </div>
                  {brandingHint && (
                    <span className="v-badge-ok rounded-full px-3 py-1 text-xs font-semibold">
                      {brandingHint}
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    {
                      id: "stone" as const,
                      title: "极简银白（开源默认）",
                      desc: "中性银灰无看板娘，适合通用白标独立站",
                      swatch: "#F5F5F7",
                      ring: "#1D1D1F",
                    },
                    {
                      id: "dafeiyu" as const,
                      title: "大肥鱼 · 冰海流光",
                      desc: "海洋冰蓝玻璃卡片 + 内置大肥鱼看板娘与店长客服",
                      swatch: "#E8F3FF",
                      ring: "#007AFF",
                    },
                    {
                      id: "emerald" as const,
                      title: "翡翠薄荷青",
                      desc: "清爽薄荷白绿配色，支持选配自定义看板娘",
                      swatch: "#EEF7F1",
                      ring: "#16A34A",
                    },
                    {
                      id: "obsidian" as const,
                      title: "曜石暗夜黑",
                      desc: "Apple 深色毛玻璃模式，夜间高对比观感",
                      swatch: "#1C1C1E",
                      ring: "#0A84FF",
                    },
                  ].map((item) => {
                    const active = defaultThemeDraft === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDefaultThemeDraft(item.id)}
                        className={`ios-cell flex flex-col items-start rounded-[18px] p-3.5 text-left transition ${
                          active
                            ? "ring-2 ring-[var(--ios-accent)]"
                            : "hover:border-[var(--ios-border-strong)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span
                            style={{
                              backgroundColor: item.swatch,
                              boxShadow: `inset 0 0 0 2.5px ${item.ring}`,
                            }}
                            className="h-4 w-4 rounded-full"
                          />
                          {active && (
                            <span className="v-badge-sage rounded-full px-2 py-0.5 text-[10px] font-bold">
                              当前选中
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-xs font-bold text-[var(--ios-fg)]">
                          {item.title}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-[var(--ios-fg-secondary)]">
                          {item.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      站点品牌名称
                    </label>
                    <input
                      type="text"
                      value={brandNameDraft}
                      onChange={(e) => setBrandNameDraft(e.target.value)}
                      placeholder="留空默认 OrbitPay（大肥鱼主题为大肥鱼代充）"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      自定义 Logo 路径 / URL（选填）
                    </label>
                    <input
                      type="text"
                      value={brandLogoDraft}
                      onChange={(e) => setBrandLogoDraft(e.target.value)}
                      placeholder="如 /brand/dafeiyu-avatar.webp"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      自定义看板娘立绘 URL（选填，其他店长自装用）
                    </label>
                    <input
                      type="text"
                      value={mascotUrlDraft}
                      onChange={(e) => setMascotUrlDraft(e.target.value)}
                      placeholder="大肥鱼主题已内置，其他主题填图即开启"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      自定义店长欢迎语（选填）
                    </label>
                    <input
                      type="text"
                      value={mascotGreetingDraft}
                      onChange={(e) => setMascotGreetingDraft(e.target.value)}
                      placeholder="留空则在大肥鱼主题下使用内置多句互动台词"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultThemeDraft("dafeiyu");
                        setBrandNameDraft("大肥鱼代充");
                        setBrandLogoDraft("/brand/dafeiyu-avatar.webp");
                        setMascotUrlDraft("");
                        setMascotGreetingDraft("");
                      }}
                      className="v-badge-sage rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-85"
                    >
                      一键套用「大肥鱼代充」专属主题
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultThemeDraft("stone");
                        setBrandNameDraft("");
                        setBrandLogoDraft("");
                        setMascotUrlDraft("");
                        setMascotGreetingDraft("");
                      }}
                      className="ios-cell rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                    >
                      恢复开源默认中性主题（OrbitPay）
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={savingBranding}
                    onClick={async () => {
                      setSavingBranding(true);
                      setBrandingHint(null);
                      try {
                        const res = await fetch("/api/admin/settings", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            branding: {
                              defaultTheme: defaultThemeDraft,
                              brandName: brandNameDraft.trim(),
                              logoUrl: brandLogoDraft.trim(),
                              mascotUrl: mascotUrlDraft.trim(),
                              mascotGreeting: mascotGreetingDraft.trim(),
                            },
                          }),
                        });
                        if (res.ok) {
                          applySiteThemeGlobally(defaultThemeDraft);
                          await loadSettings();
                          setBrandingHint("店铺主题与外观已保存，所有买家端与后台已实时统一生效");
                          setTimeout(() => setBrandingHint(null), 3000);
                        }
                      } finally {
                        setSavingBranding(false);
                      }
                    }}
                    className="v-pill-primary rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {savingBranding ? "保存中…" : "保存全站主题设置"}
                  </button>
                </div>
              </section>

              {/* AI Shopkeeper Auto-Reply & Marketing Assistant Card */}
              <section className="v-card rounded-[26px] p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-[var(--ios-fg)]">
                        AI 智能客服自动回复（可选开启 · 实时商品知识库）
                      </h2>
                      <p className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                        默认关闭，按需开启；兼容任意 OpenAI 格式接口并自动同步全站最新套餐价格；真人在后台手动回复会话后自动暂停该会话 AI 抢答 30 分钟
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {aiSupportHint && (
                      <span className="v-badge-ok rounded-full px-3 py-1 text-xs font-semibold">
                        {aiSupportHint}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        settingsData.aiSupport?.enabled
                          ? "v-badge-ok"
                          : "v-surface-muted text-[var(--ios-fg-secondary)]"
                      }`}
                    >
                      {settingsData.aiSupport?.enabled
                        ? "AI 自动回复已开启"
                        : "未开启"}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      内置店长人设预设
                    </label>
                    <select
                      value={aiPersonaPresetDraft}
                      onChange={(e) =>
                        setAiPersonaPresetDraft(
                          e.target.value as "dafeiyu" | "professional"
                        )
                      }
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 text-xs"
                    >
                      <option value="professional">
                        通用专业客服人设（开源默认）
                      </option>
                      <option value="dafeiyu">
                        大肥鱼店长人设（可选主题预设）
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      接口地址（HTTPS OpenAI Base URL）
                    </label>
                    <input
                      type="text"
                      value={aiBaseUrlDraft}
                      onChange={(e) => setAiBaseUrlDraft(e.target.value)}
                      placeholder="https://api.deepseek.com/v1"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      模型名称（Model）
                    </label>
                    <input
                      type="text"
                      value={aiModelDraft}
                      onChange={(e) => setAiModelDraft(e.target.value)}
                      placeholder="deepseek-flash 或 gpt-6.2-sol"
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                      API Key（留空保持已保存密钥）
                    </label>
                    <input
                      type="password"
                      value={aiApiKeyDraft}
                      onChange={(e) => setAiApiKeyDraft(e.target.value)}
                      placeholder={
                        settingsData.aiSupport?.hasKey
                          ? `已保存 (${settingsData.aiSupport.maskedKey})，留空不改`
                          : "填入 sk-... 密钥"
                      }
                      className="ios-admin-input w-full rounded-[12px] px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="mt-3">
                  <label className="mb-1 block text-xs font-medium text-[var(--ios-fg-secondary)]">
                    自定义补充人设（选填，留空则自动使用上方内置人设；实时商品价格表与安全红线会自动附加）
                  </label>
                  <textarea
                    rows={2}
                    value={aiCustomPersonaDraft}
                    onChange={(e) => setAiCustomPersonaDraft(e.target.value)}
                    placeholder="选填：自定义你的客服名称、说话风格或补充规则；留空则自动使用上方所选预设人设…"
                    className="ios-admin-input w-full rounded-[12px] px-3 py-2 text-xs"
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ios-fg)]">
                    <input
                      type="checkbox"
                      checked={aiEnabledDraft}
                      onChange={(e) => setAiEnabledDraft(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--ios-accent)]"
                    />
                    <span>开启前台聊天窗 AI 店长实时自动回复</span>
                  </label>

                  <button
                    type="button"
                    disabled={savingAiSupport}
                    onClick={async () => {
                      setSavingAiSupport(true);
                      setAiSupportHint(null);
                      try {
                        const res = await fetch("/api/admin/settings", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            aiSupport: {
                              enabled: aiEnabledDraft,
                              baseUrl: aiBaseUrlDraft.trim(),
                              apiKey: aiApiKeyDraft.trim() || undefined,
                              model: aiModelDraft.trim(),
                              personaPreset: aiPersonaPresetDraft,
                              customPersona: aiCustomPersonaDraft.trim(),
                            },
                          }),
                        });
                        const json = (await res.json().catch(() => ({}))) as {
                          error?: string;
                        };
                        if (!res.ok) {
                          setAiSupportHint(json.error || "保存失败");
                          return;
                        }
                        setAiApiKeyDraft("");
                        await loadSettings();
                        setAiSupportHint("AI 店长配置已保存并生效");
                        setTimeout(() => setAiSupportHint(null), 3000);
                      } finally {
                        setSavingAiSupport(false);
                      }
                    }}
                    className="v-pill-primary rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {savingAiSupport ? "保存中…" : "保存 AI 店长设置"}
                  </button>
                </div>
              </section>

              {/* PushPlus Card */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex items-center gap-3">
                  <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#141915]">
                      PushPlus 微信推送
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      接收人固定在服务端环境变量{" "}
                      <code className="font-mono">PUSHPLUS_TOKENS</code>
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-3 rounded-2xl bg-[#f8faf7] p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-600">当前接收人数</span>
                    <span className="font-semibold text-[#141915]">
                      {settingsData.pushPlus.recipients > 0
                        ? `${settingsData.pushPlus.recipients} 位接收人`
                        : "未配置 PUSHPLUS_TOKENS"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-600">触发事件</span>
                    <span className="text-neutral-700">
                      新付款/核销 · 客户留言 · 客服回复
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={savingPushPlus}
                    onClick={() => void handleTogglePushPlus()}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                      settingsData.pushPlus.enabled
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : "bg-neutral-200 text-neutral-700 hover:bg-neutral-300"
                    }`}
                  >
                    {settingsData.pushPlus.enabled
                      ? "推送已开启（点击关闭）"
                      : "推送已关闭（点击开启）"}
                  </button>

                  <div className="flex items-center gap-2">
                    {pushTestHint && (
                      <span className="text-[11px] text-emerald-700">
                        {pushTestHint}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={
                        testingPushPlus || settingsData.pushPlus.recipients === 0
                      }
                      onClick={() => void handleTestPushPlus()}
                      className="rounded-xl border border-[#dce4d9] bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                    >
                      {testingPushPlus ? "发送中…" : "发送测试推送"}
                    </button>
                  </div>
                </div>
              </section>

              {/* Accounting FX Rate */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex items-center gap-3">
                  <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#141915]">
                      财务记账汇率
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      用于将上游美元/USDT 成本折算为人民币，计算单笔毛利
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveFxRate} className="mt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-neutral-600">1 USD = ¥</span>
                    <input
                      type="number"
                      step="0.01"
                      min={1}
                      max={20}
                      value={fxRateDraft}
                      onChange={(e) => setFxRateDraft(e.target.value)}
                      className="w-32 rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-sm font-semibold tabular-nums text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={savingFxRate}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#141915] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>保存汇率</span>
                    </button>
                    {fxSavedHint && (
                      <span className="text-xs font-medium text-emerald-700">
                        {fxSavedHint}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-400">
                    保存后立即对新订单与定价页预估毛利生效。
                  </p>
                </form>
              </section>

              {/* EPay / MaPay / DuluPay Gateway Configuration */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#141915]">
                        易支付 / 码支付 / 嘟噜支付 配置
                      </h2>
                      <p className="text-[11px] text-neutral-500">
                        兼容所有标准易支付 MD5 协议，填完即开启支付宝/微信跳转支付与自动回调
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      settingsData.epay.configured
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    {settingsData.epay.configured ? "已配置" : "未配置"}
                  </span>
                </div>

                <form onSubmit={handleSaveEpay} className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="block font-medium text-neutral-700">
                      接口地址（API URL）
                    </label>
                    <input
                      type="text"
                      value={epayApiUrl}
                      onChange={(e) => setEpayApiUrl(e.target.value)}
                      placeholder="码支付填 https://pay.mapay.cn/xpay/epay/ ，嘟噜填对应易支付地址"
                      className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-neutral-700">
                        商户 PID
                      </label>
                      <input
                        type="text"
                        value={epayPid}
                        onChange={(e) => setEpayPid(e.target.value)}
                        placeholder="如：10001"
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700">
                        商户密钥 SECRET
                      </label>
                      <input
                        type="password"
                        value={epayKey}
                        onChange={(e) => setEpayKey(e.target.value)}
                        placeholder={
                          settingsData.epay.hasKey
                            ? `已保存 (${settingsData.epay.maskedKey})，留空不修改`
                            : "填入完整商户密钥"
                        }
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium text-neutral-700">
                      本站公网地址（用于接收异步回调 notify_url）
                    </label>
                    <input
                      type="text"
                      value={epaySiteBaseUrl}
                      onChange={(e) => setEpaySiteBaseUrl(e.target.value)}
                      placeholder="如：https://pay.yourdomain.com（留空则自动取当前访问域名）"
                      className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-neutral-700">
                      前台展示已开通收款渠道（未勾选渠道将自动隐藏，防止买家误扫）
                    </label>
                    <div className="mt-1.5 flex items-center gap-4">
                      {(
                        [
                          { id: "alipay", label: "支付宝" },
                          { id: "wxpay", label: "微信支付" },
                        ] as const
                      ).map((ch) => {
                        const checked = epayChannelsDraft.includes(ch.id);
                        return (
                          <label
                            key={ch.id}
                            className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#141915]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setEpayChannelsDraft((prev) => {
                                  if (prev.includes(ch.id)) {
                                    const next = prev.filter((x) => x !== ch.id);
                                    return next.length > 0 ? next : prev;
                                  }
                                  return [...prev, ch.id];
                                });
                              }}
                              className="h-3.5 w-3.5 rounded border-neutral-300 accent-emerald-600"
                            />
                            <span>{ch.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-neutral-400">
                      回调路径：<code className="font-mono">/api/payment/webhook</code>
                    </span>
                    <div className="flex items-center gap-2">
                      {epaySavedHint && (
                        <span className="text-xs font-medium text-emerald-700">
                          {epaySavedHint}
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={savingEpay}
                        className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>保存支付配置</span>
                      </button>
                    </div>
                  </div>
                </form>
              </section>

              {/* Multi-Chain EVM USDT/USDC Crypto Payment Gateway (evm-crypto-hook) */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-[#141915]">
                        USDT / USDC 多链加密收款（evm-crypto-hook）
                      </h2>
                      <p className="text-xs text-neutral-500">
                        支持 BSC / Arbitrum / Base / Polygon 等 8 链扫码自动入账；填 0x 地址即开免私钥直收，清空则前台自动隐藏
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSection("wallet")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#dce4d9] bg-white px-3 py-1 text-xs font-semibold text-[#141915] hover:bg-neutral-50"
                    >
                      <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                      <span>进入钱包管理</span>
                    </button>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        settingsData.cryptoPay?.configured
                          ? "bg-emerald-50 text-emerald-700"
                          : settingsData.cryptoPay?.connected
                          ? "bg-amber-50 text-amber-700"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {settingsData.cryptoPay?.configured
                        ? settingsData.cryptoPay.mode === "hd_xpub"
                          ? "已开启 · HD 一单一址"
                          : "已开启 · 单钱包直收"
                        : settingsData.cryptoPay?.connected
                        ? "服务在线 · 待填收款地址"
                        : "未连接本地网关"}
                    </span>
                  </div>
                </div>

                {settingsData.cryptoPay?.mode === "hd_xpub" &&
                  settingsData.cryptoPay.hotWalletAddress && (
                    <div
                      className={`mt-4 rounded-2xl border px-3.5 py-3 text-xs ${
                        settingsData.cryptoPay.hotWalletLowGas
                          ? "border-amber-200 bg-amber-50 text-amber-950"
                          : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                        <span>
                          Base 归集主热钱包（单链充 ETH · 全链自动跨链补 Gas）
                        </span>
                        <span className="font-mono">
                          Base ETH: {settingsData.cryptoPay.hotWalletBaseEth || "0.000000"} ETH
                          {typeof settingsData.cryptoPay.pendingSweepCount === "number" &&
                          settingsData.cryptoPay.pendingSweepCount > 0
                            ? ` · 待归集 ${settingsData.cryptoPay.pendingSweepCount} 桶`
                            : ""}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] break-all">
                        {settingsData.cryptoPay.hotWalletAddress}
                      </p>
                      <p className="mt-1 text-[11px] opacity-85">
                        只需在 Base (Chain 8453) 网络向上述热钱包转入少量原生 ETH（如 $5~$10），其他 7 条链无需存 Gas，系统按需自动跨链直补子钱包 Gas 并归集至主金库。
                      </p>
                    </div>
                  )}

                <form
                  onSubmit={handleSaveCryptoPay}
                  className="mt-4 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block font-medium text-neutral-700">
                        收款 EVM 钱包地址（0x...，支持冷钱包 / 卡台充币地址）
                      </label>
                      <input
                        type="text"
                        value={cryptoTreasuryDraft}
                        onChange={(e) => setCryptoTreasuryDraft(e.target.value)}
                        placeholder="0x...（填入后前台立即开启 USDT/USDC 收款）"
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700">
                        USDT 折算汇率（人民币售价 ÷ 该汇率 = 应付 USDT）
                      </label>
                      <input
                        type="text"
                        value={cryptoRateDraft}
                        onChange={(e) => setCryptoRateDraft(e.target.value)}
                        placeholder="7.20"
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block font-medium text-neutral-700">
                        启用 EVM 网络（英文逗号分隔）
                      </label>
                      <input
                        type="text"
                        value={cryptoChainsDraft}
                        onChange={(e) => setCryptoChainsDraft(e.target.value)}
                        placeholder="bsc,arbitrum,base,polygon"
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-neutral-700">
                        可选：BIP-32 扩展公钥 ACCOUNT_XPUB（每单派生独立地址）
                      </label>
                      <input
                        type="text"
                        value={cryptoXpubDraft}
                        onChange={(e) => setCryptoXpubDraft(e.target.value)}
                        placeholder="留空则使用上方 0x 单地址 4 位小数防撞直收"
                        className="mt-1 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-neutral-400">
                      回调路径：<code className="font-mono">/api/payment/crypto-webhook</code>
                    </span>
                    <div className="flex items-center gap-2">
                      {cryptoSavedHint && (
                        <span className="text-xs font-medium text-emerald-700">
                          {cryptoSavedHint}
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={savingCrypto}
                        className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>保存加密收款配置</span>
                      </button>
                    </div>
                  </div>
                </form>
              </section>

              {/* Fixed-Amount QR Code Mapping (Prevent Buyer Wrong-Amount Input) */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#141915]">
                        固额收款码映射（防买家输错金额）
                      </h2>
                      <p className="text-[11px] text-neutral-500">
                        码支付建单金额命中这里配置的金额（如 ¥104.00）时，前台自动弹出对应固额码锁死金额；并发浮动成 ¥104.01 时自动回退通用码
                      </p>
                    </div>
                  </div>
                  {fixedQrHint && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      {fixedQrHint}
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  {fixedQrDraft.length === 0 ? (
                    <div className="rounded-2xl bg-[#f8faf7] py-4 text-center text-xs text-neutral-400">
                      暂未配置固额码（在支付宝「收钱 → 设置金额」保存对应金额收款码，在此上传即可）
                    </div>
                  ) : (
                    fixedQrDraft.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#e4e9e1] bg-[#fafbf9] px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.qrValue.startsWith("data:image/") && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={item.qrValue}
                              alt={`¥${item.amount}`}
                              className="h-10 w-10 rounded-lg border border-[#dce4d9] bg-white object-contain"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                {item.channel === "wxpay" ? "微信" : "支付宝"}
                              </span>
                              <span className="font-mono text-sm font-bold text-[#141915]">
                                ¥{item.amount}
                              </span>
                              {item.note && (
                                <span className="text-[11px] text-neutral-500">
                                  {item.note}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] text-neutral-400">
                              {item.qrValue.startsWith("data:image/")
                                ? "已上传固额收款码图片"
                                : item.qrValue}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteFixedQr(item.id)}
                          disabled={savingFixedQr}
                          className="rounded-lg border border-[#e4e9e1] bg-white px-2.5 py-1 text-[11px] text-neutral-500 hover:border-red-200 hover:text-red-600"
                        >
                          删除
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleAddFixedQrAndSave}
                  className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12"
                >
                  <select
                    value={newFixedChannel}
                    onChange={(e) =>
                      setNewFixedChannel(e.target.value as "alipay" | "wxpay")
                    }
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs text-[#141915] outline-none focus:border-emerald-500 sm:col-span-2"
                  >
                    <option value="alipay">支付宝</option>
                    <option value="wxpay">微信</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={newFixedAmount}
                    onChange={(e) => setNewFixedAmount(e.target.value)}
                    placeholder="金额（如 104）"
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={
                      newFixedQrValue.startsWith("data:image/")
                        ? "已选择本地图片（可直接保存）"
                        : newFixedQrValue
                    }
                    onChange={(e) => setNewFixedQrValue(e.target.value)}
                    placeholder="粘贴固额码链接，或点右侧传图"
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 font-mono text-xs text-[#141915] outline-none focus:border-emerald-500 sm:col-span-4"
                  />
                  <label className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-[#dce4d9] bg-white px-3 py-2 text-xs font-medium text-[#141915] hover:bg-neutral-50 sm:col-span-2">
                    <span>上传二维码图</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFixedQrImageUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingFixedQr}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 sm:col-span-2"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>添加并保存</span>
                  </button>
                </form>
              </section>

              {/* Platform Contacts Display Manager */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                      <MessageSquare className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#141915]">
                        平台联系方式展示区
                      </h2>
                      <p className="text-[11px] text-neutral-500">
                        随便挂微信 / QQ群 / Telegram / 邮箱 / 链接，前台底部与客服窗实时展示
                      </p>
                    </div>
                  </div>
                  {contactsSavedHint && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      {contactsSavedHint}
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  {contactsDraft.length === 0 ? (
                    <div className="rounded-2xl bg-[#f8faf7] py-4 text-center text-xs text-neutral-400">
                      暂未挂联系方式，在下方添加后会立即显示在前台页面
                    </div>
                  ) : (
                    contactsDraft.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#e6ebe3] bg-[#fafcf9] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#141915]">
                            {item.label}：
                          </span>
                          <span className="font-mono text-neutral-700 break-all">
                            {item.value}
                          </span>
                          {item.note && (
                            <span className="ml-2 text-[11px] text-neutral-400">
                              ({item.note})
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={savingContacts}
                          onClick={() => void handleDeleteContact(item.id)}
                          className="shrink-0 rounded-lg border border-[#dce4d9] px-2 py-1 text-[11px] text-neutral-600 hover:bg-neutral-100"
                        >
                          删除
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleAddContactAndSave}
                  className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    value={newContactLabel}
                    onChange={(e) => setNewContactLabel(e.target.value)}
                    placeholder="名称（如 微信客服）"
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white sm:col-span-3"
                  />
                  <input
                    type="text"
                    value={newContactValue}
                    onChange={(e) => setNewContactValue(e.target.value)}
                    placeholder="账号 / 群号 / https://链接"
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white sm:col-span-5"
                  />
                  <input
                    type="text"
                    value={newContactNote}
                    onChange={(e) => setNewContactNote(e.target.value)}
                    placeholder="备注（可选）"
                    className="rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs outline-none focus:border-emerald-500 focus:bg-white sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={
                      savingContacts ||
                      !newContactLabel.trim() ||
                      !newContactValue.trim()
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#141915] px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>添加</span>
                  </button>
                </form>
              </section>

              {/* Orbitcard Upstream Status */}
              <section className="v-card rounded-[26px] p-5">
                <div className="flex items-center gap-3">
                  <div className="v-badge-sage flex h-10 w-10 items-center justify-center rounded-[13px]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#141915]">
                      Orbitcard 上游通道配置
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      在服务端环境变量中配置 API Key 与自动补卡策略
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2.5 rounded-2xl bg-[#f8faf7] p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">接口地址</span>
                    <span className="font-mono text-neutral-700">
                      {settingsData.orbitcard.baseUrl}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">API 密钥状态</span>
                    <span className="font-semibold text-[#141915]">
                      {settingsData.orbitcard.configured
                        ? "已配置"
                        : "未配置（演示模式）"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">无空闲卡自动开卡</span>
                    <span className="text-neutral-700">
                      {settingsData.orbitcard.autoCreateCard
                        ? `开启（卡池上限 ${settingsData.orbitcard.maxAutoCards} 张）`
                        : "关闭"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">补卡汇率缓冲</span>
                    <span className="font-mono text-neutral-700">
                      ×{settingsData.orbitcard.fxBuffer}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
