"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ConsoleBadge,
  ConsoleButton,
  ConsoleCard,
  ConsoleCardBody,
  ConsoleCardHeader,
  ConsoleInput,
  ConsoleKpiCard,
  ConsoleModal,
  ConsoleSelect,
  ConsoleTabs,
  ConsoleTabsContent,
  ConsoleTabsList,
  ConsoleTabsTrigger,
} from "@/components/console-ui";
import {
  getRegionDisplayMeta,
  groupSkusIntoCategoryBlocks,
  resolveWholesaleCategoryKey,
  WHOLESALE_CATEGORIES,
  WholesaleBrandLogo,
  WholesaleCategoryKey,
} from "@/components/WholesaleBrandVisuals";
import {
  ResellerAiPromptCard,
  ResellerCardStatusInspector,
} from "@/components/ResellerAiPromptCard";
import { SERVICE_META } from "@/lib/catalog";
import { ServiceCode, SubscriptionOrder } from "@/types/subscription";

type PortalSection =
  | "overview"
  | "wallet"
  | "integration"
  | "catalog"
  | "purchase"
  | "orders"
  | "settings";

interface ResellerProfile {
  id: number;
  username: string;
  displayName: string;
  contact: string;
  ipWhitelist: string;
  balanceCents: number;
  balanceCny: string;
  totalRechargedCents: number;
  totalSpentCents: number;
  discountPercent: number;
  apiKey: string;
  status: "active" | "disabled";
  createdAt: string;
}

interface WholesaleSkuItem {
  skuId: number;
  productId: number;
  skuCode: string;
  serviceCode: ServiceCode;
  categoryId: number;
  planType: string;
  planName: string;
  billingCycle: string;
  regionCode: string;
  regionName: string;
  retailPriceCny: number;
  wholesalePriceCny: number;
  wholesalePriceText: string;
  retailPriceText: string;
}

interface ResellerOrderItem {
  id: number;
  orderNo: string;
  downstreamOrderNo?: string;
  skuId: number;
  serviceCode?: ServiceCode;
  planType?: string;
  planName: string;
  paymentRegion: string;
  quantity: number;
  unitPriceCny: string;
  totalPriceCny: string;
  cards: string[];
  payloadText: string;
  createdAt: string;
}

interface ResellerLedgerRow {
  id: number;
  type: string;
  deltaCny: string;
  deltaCents: number;
  balanceAfterCny: string;
  refNo?: string;
  note?: string;
  createdAt: string;
}

interface ResellerTopupRow {
  orderNo: string;
  amountCny: string;
  status: string;
  createdAt: string;
  creditedAt?: string;
}

const SECTION_TITLES: Record<
  PortalSection,
  { title: string; subtitle: string }
> = {
  overview: {
    title: "商户数据概览",
    subtitle: "实时查看预存拿货余额、代理折扣等级、API 供货状态与近期出卡动态",
  },
  wallet: {
    title: "钱包余额与在线充值",
    subtitle: "支持支付宝扫码与 8 链 USDT / USDC 24 小时全自动实时入账",
  },
  integration: {
    title: "独角数卡 & API 对接中心",
    subtitle: "原生兼容 Dujiao-Next 官方上游协议，同时提供经典版独角数卡与脚本 REST 接口",
  },
  catalog: {
    title: "官方品牌分类货源与批发价目表",
    subtitle: "按 ChatGPT 会员、点数包、xAI Grok、Google Gemini 四大板块分区展示全部区服规格",
  },
  purchase: {
    title: "在线分类批量提卡工作台",
    subtitle: "按品牌分类 → 套餐型号 → 区服规格三步快速选品，实时制卡并导出独角数卡一行一卡 TXT",
  },
  orders: {
    title: "采购订单与历史卡密库",
    subtitle: "检索全部 API 自动采购单与控制台批量提卡单，随时复查与下载卡密",
  },
  settings: {
    title: "资金账单与安全设置",
    subtitle: "核对每一笔充值与扣款流水，管理服务器严格闭锁 IP 白名单与登录密码",
  },
};

// 【功能】企业级微彩 SaaS 分销商商户控制台主页面（含官方品牌 Logo 四大分类分块货源大厅）
export default function ResellerPortalPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [defaultDiscount, setDefaultDiscount] = useState(95);

  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [contact, setContact] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [section, setSection] = useState<PortalSection>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);

  const [account, setAccount] = useState<ResellerProfile | null>(null);
  const [skus, setSkus] = useState<WholesaleSkuItem[]>([]);
  const [orders, setOrders] = useState<ResellerOrderItem[]>([]);
  const [ledger, setLedger] = useState<ResellerLedgerRow[]>([]);
  const [topups, setTopups] = useState<ResellerTopupRow[]>([]);
  const [epayChannels, setEpayChannels] = useState<Array<"alipay" | "wxpay">>([]);
  const [cryptoReady, setCryptoReady] = useState(false);

  const [apiSecret, setApiSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [loadingSecret, setLoadingSecret] = useState(false);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [testingProtocol, setTestingProtocol] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState<{
    latencyMs: number;
    headersSample: Record<string, string>;
    pingResponse: Record<string, unknown>;
    skuCount: number;
  } | null>(null);

  const [topupAmount, setTopupAmount] = useState("300");
  const [topupMethod, setTopupMethod] = useState<"alipay" | "wxpay" | "crypto">(
    "alipay"
  );
  const [creatingTopup, setCreatingTopup] = useState(false);
  const [topupModalOpen, setTopupModalOpen] = useState(false);
  const [topupOrder, setTopupOrder] = useState<SubscriptionOrder | null>(null);
  const [topupClaimToken, setTopupClaimToken] = useState<string>("");
  const [epayQrUrl, setEpayQrUrl] = useState<string | null>(null);
  const [epayQrDataUrl, setEpayQrDataUrl] = useState<string | null>(null);
  const [epayQrMoney, setEpayQrMoney] = useState<string | null>(null);
  const [epayFixedMatched, setEpayFixedMatched] = useState(true);
  const [epayQrError, setEpayQrError] = useState<string | null>(null);
  const [epayPayLink, setEpayPayLink] = useState<string | null>(null);

  const [catalogCategory, setCatalogCategory] = useState<
    WholesaleCategoryKey | "all"
  >("all");
  const [catalogSearch, setCatalogSearch] = useState("");

  const [purchaseCatKey, setPurchaseCatKey] =
    useState<WholesaleCategoryKey>("chatgpt-sub");
  const [selectedSkuId, setSelectedSkuId] = useState<number>(0);
  const [buyQty, setBuyQty] = useState<number>(5);
  const [buying, setBuying] = useState(false);
  const [exportMode, setExportMode] = useState<"full" | "code_only">("full");
  const [latestBatch, setLatestBatch] = useState<ResellerOrderItem | null>(null);

  const [orderSearch, setOrderSearch] = useState("");
  const [inspectOrder, setInspectOrder] = useState<ResellerOrderItem | null>(
    null
  );

  const [ledgerFilter, setLedgerFilter] = useState<
    "all" | "topup" | "purchase" | "admin_adjust"
  >("all");
  const [profileContact, setProfileContact] = useState("");
  const [profileWhitelist, setProfileWhitelist] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const [siteOrigin, setSiteOrigin] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSiteOrigin(window.location.origin);
    }
  }, []);

  const loadPortalData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reseller/auth", { cache: "no-store" });
      const data = (await res.json()) as {
        authenticated?: boolean;
        registrationEnabled?: boolean;
        defaultDiscountPercent?: number;
        account?: ResellerProfile;
        skus?: WholesaleSkuItem[];
        orders?: ResellerOrderItem[];
        ledger?: ResellerLedgerRow[];
        topups?: ResellerTopupRow[];
        paymentChannels?: {
          epayChannels?: Array<"alipay" | "wxpay">;
          cryptoReady?: boolean;
        };
      };
      const regOk = data.registrationEnabled !== false;
      setRegistrationEnabled(regOk);
      if (typeof data.defaultDiscountPercent === "number") {
        setDefaultDiscount(data.defaultDiscountPercent);
      }
      if (!data.authenticated || !data.account) {
        setAuthenticated(false);
        if (!regOk) setAuthMode("login");
        return;
      }
      setAuthenticated(true);
      setAccount(data.account);
      setProfileContact(data.account.contact || "");
      setProfileWhitelist(data.account.ipWhitelist || "");
      setSkus(data.skus ?? []);
      setOrders(data.orders ?? []);
      setLedger(data.ledger ?? []);
      setTopups(data.topups ?? []);
      const chs = data.paymentChannels?.epayChannels ?? [];
      setEpayChannels(chs);
      const cr = Boolean(data.paymentChannels?.cryptoReady);
      setCryptoReady(cr);
      if (chs.includes("alipay")) setTopupMethod("alipay");
      else if (chs.includes("wxpay")) setTopupMethod("wxpay");
      else if (cr) setTopupMethod("crypto");
      if (data.skus && data.skus.length > 0) {
        setSelectedSkuId((prev) => prev || data.skus![0].skuId);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

  useEffect(() => {
    if (!topupModalOpen || !topupOrder || topupOrder.status === "succeeded") {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(topupOrder.orderNo)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { order?: SubscriptionOrder };
        if (data.order) {
          setTopupOrder(data.order);
          if (data.order.status === "succeeded") {
            toast.success(`充值 ¥${data.order.amountCny.toFixed(2)} 已自动到账`);
            void loadPortalData();
          }
        }
      } catch {}
    }, 3200);
    return () => clearInterval(timer);
  }, [topupModalOpen, topupOrder, loadPortalData]);

  const copyText = (key: string, val: string, label = "已复制") => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    toast.success(label);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: authMode,
          username: username.trim(),
          password,
          contact: contact.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        apiSecret?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "认证失败");
        return;
      }
      if (data.apiSecret) {
        setApiSecret(data.apiSecret);
        setShowSecret(true);
        setSection("integration");
      }
      toast.success(authMode === "register" ? "开户成功，欢迎接入" : "登录成功");
      await loadPortalData();
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const ensureSecretLoaded = useCallback(async (): Promise<string | null> => {
    if (apiSecret) return apiSecret;
    setLoadingSecret(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reveal_secret" }),
      });
      const data = (await res.json()) as { apiSecret?: string; error?: string };
      if (!res.ok || !data.apiSecret) {
        toast.error(data.error || "读取密钥失败");
        return null;
      }
      setApiSecret(data.apiSecret);
      return data.apiSecret;
    } finally {
      setLoadingSecret(false);
    }
  }, [apiSecret]);

  const handleRevealSecret = async () => {
    if (apiSecret) {
      setShowSecret((prev) => !prev);
      return;
    }
    const loaded = await ensureSecretLoaded();
    if (loaded) {
      setShowSecret(true);
    }
  };

  const handleRotateSecret = async () => {
    setLoadingSecret(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_secret" }),
      });
      const data = (await res.json()) as { apiSecret?: string; error?: string };
      if (!res.ok || !data.apiSecret) {
        toast.error(data.error || "重置密钥失败");
        return;
      }
      setApiSecret(data.apiSecret);
      setShowSecret(true);
      setRotateConfirmOpen(false);
      toast.success("API Secret 已重置，请同步更新您的独角数卡后台配置");
    } finally {
      setLoadingSecret(false);
    }
  };

  const handleRunSelfTest = async () => {
    setTestingProtocol(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "self_test_dujiao" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        latencyMs?: number;
        headersSample?: Record<string, string>;
        pingResponse?: Record<string, unknown>;
        skuCount?: number;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || "协议自检未通过");
        return;
      }
      setSelfTestResult({
        latencyMs: data.latencyMs ?? 1,
        headersSample: data.headersSample ?? {},
        pingResponse: data.pingResponse ?? {},
        skuCount: data.skuCount ?? 0,
      });
      toast.success(`Dujiao-Next 签名自检通过（耗时 ${data.latencyMs ?? 1}ms）`);
    } finally {
      setTestingProtocol(false);
    }
  };

  const fetchTopupEpayQr = async (
    orderNo: string,
    method: "alipay" | "wxpay"
  ) => {
    setEpayQrUrl(null);
    setEpayQrDataUrl(null);
    setEpayQrMoney(null);
    setEpayFixedMatched(true);
    setEpayQrError(null);
    setEpayPayLink(null);
    try {
      const qrRes = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}/epay`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: method }),
        }
      );
      const qrData = (await qrRes.json()) as {
        error?: string;
        qrcode?: string;
        qrCode?: string;
        qrcodeDataUrl?: string;
        money?: string;
        fixedAmountMatched?: boolean;
        mobileWakeupUrl?: string;
        payUrl?: string;
      };
      if (!qrRes.ok) {
        const msg = qrData.error || "获取支付二维码失败";
        setEpayQrError(msg);
        toast.error(msg);
        return;
      }
      const rawQr = qrData.qrcode || qrData.qrCode || qrData.payUrl || null;
      setEpayQrDataUrl(qrData.qrcodeDataUrl || null);
      setEpayQrUrl(rawQr);
      setEpayQrMoney(qrData.money || null);
      setEpayFixedMatched(Boolean(qrData.fixedAmountMatched));
      setEpayPayLink(qrData.mobileWakeupUrl || qrData.payUrl || null);
      if (!qrData.qrcodeDataUrl && !rawQr) {
        setEpayQrError("支付网关未返回有效二维码，请点击重试");
      }
    } catch {
      setEpayQrError("拉取支付二维码网络超时，请点击重试");
      toast.error("网络异常，请稍后重试");
    }
  };

  const handleCreateTopup = async () => {
    const amt = Number(topupAmount);
    if (!Number.isFinite(amt) || amt < 20) {
      toast.error("单次最低预充金额为 ¥20");
      return;
    }
    setCreatingTopup(true);
    setEpayQrUrl(null);
    setEpayQrDataUrl(null);
    setEpayQrMoney(null);
    setEpayQrError(null);
    setEpayPayLink(null);
    try {
      const res = await fetch("/api/reseller/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCny: amt }),
      });
      const data = (await res.json()) as {
        error?: string;
        order?: SubscriptionOrder;
        claimToken?: string;
      };
      if (!res.ok || !data.order) {
        toast.error(data.error || "创建充值单失败");
        return;
      }
      const claim =
        typeof data.claimToken === "string" ? data.claimToken.trim() : "";
      setTopupOrder(data.order);
      setTopupClaimToken(claim);
      setTopupModalOpen(true);

      if (topupMethod === "crypto") {
        window.open(
          `/pay/crypto?orderNo=${encodeURIComponent(data.order.orderNo)}${
            claim ? `&claim=${encodeURIComponent(claim)}` : ""
          }`,
          "_blank"
        );
        return;
      }

      await fetchTopupEpayQr(data.order.orderNo, topupMethod);
    } catch {
      toast.error("网络异常，请稍后重试");
    } finally {
      setCreatingTopup(false);
    }
  };

  const allCategoryBlocks = useMemo(
    () => groupSkusIntoCategoryBlocks(skus),
    [skus]
  );

  const selectedSku = useMemo(
    () => skus.find((s) => s.skuId === selectedSkuId) ?? skus[0],
    [skus, selectedSkuId]
  );

  const jumpToPurchaseSku = (sku: WholesaleSkuItem) => {
    const cat = resolveWholesaleCategoryKey(sku.serviceCode, sku.planType);
    setPurchaseCatKey(cat);
    setSelectedSkuId(sku.skuId);
    setSection("purchase");
  };

  const filteredCatalogSkus = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return skus.filter((s) => {
      const catKey = resolveWholesaleCategoryKey(s.serviceCode, s.planType);
      if (catalogCategory !== "all" && catKey !== catalogCategory) {
        return false;
      }
      if (!q) return true;
      const regMeta = getRegionDisplayMeta(s.regionCode);
      return (
        String(s.skuId).includes(q) ||
        s.skuCode.toLowerCase().includes(q) ||
        s.planName.toLowerCase().includes(q) ||
        s.regionCode.toLowerCase().includes(q) ||
        regMeta.cnName.toLowerCase().includes(q)
      );
    });
  }, [skus, catalogCategory, catalogSearch]);

  const filteredCatalogBlocks = useMemo(
    () => groupSkusIntoCategoryBlocks(filteredCatalogSkus),
    [filteredCatalogSkus]
  );

  const categorySkuCounts = useMemo(() => {
    const counts: Record<string, number> = { all: skus.length };
    for (const c of WHOLESALE_CATEGORIES) counts[c.key] = 0;
    for (const s of skus) {
      const k = resolveWholesaleCategoryKey(s.serviceCode, s.planType);
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [skus]);

  const activePurchaseBlock = useMemo(
    () =>
      allCategoryBlocks.find((b) => b.meta.key === purchaseCatKey) ??
      allCategoryBlocks[0],
    [allCategoryBlocks, purchaseCatKey]
  );

  const activePurchaseProduct = useMemo(() => {
    if (!activePurchaseBlock) return undefined;
    return (
      activePurchaseBlock.products.find((p) =>
        p.skus.some((s) => s.skuId === selectedSkuId)
      ) ?? activePurchaseBlock.products[0]
    );
  }, [activePurchaseBlock, selectedSkuId]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(q) ||
        (o.downstreamOrderNo || "").toLowerCase().includes(q) ||
        o.planName.toLowerCase().includes(q)
    );
  }, [orders, orderSearch]);

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === "all") return ledger;
    return ledger.filter((l) => l.type === ledgerFilter);
  }, [ledger, ledgerFilter]);

  const totalCardsPurchased = useMemo(
    () => orders.reduce((acc, item) => acc + item.quantity, 0),
    [orders]
  );

  const formatOrderExportText = (ord: ResellerOrderItem): string => {
    if (exportMode === "code_only") {
      return ord.cards.join("\n");
    }
    return ord.payloadText;
  };

  const handleBatchPurchase = async () => {
    if (!selectedSku) return;
    setBuying(true);
    try {
      const res = await fetch("/api/reseller/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skuId: selectedSku.skuId,
          quantity: buyQty,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        order?: ResellerOrderItem;
      };
      if (!res.ok || !data.order) {
        toast.error(data.error || "余额不足或提卡失败");
        return;
      }
      setLatestBatch(data.order);
      toast.success(`成功提取 ${data.order.quantity} 张卡密`);
      await loadPortalData();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setBuying(false);
    }
  };

  const downloadBatchTxt = (ord: ResellerOrderItem) => {
    const content = formatOrderExportText(ord);
    const blob = new Blob([content], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ord.orderNo}_${ord.planName}_${ord.quantity}cards.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_profile",
          contact: profileContact,
          ipWhitelist: profileWhitelist,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        account?: ResellerProfile;
      };
      if (!res.ok || !data.account) {
        toast.error(data.error || "保存失败");
        return;
      }
      setAccount(data.account);
      setProfileWhitelist(data.account.ipWhitelist);
      toast.success("资料与 API 白名单已保存生效");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPwd || newPwd.length < 8) {
      toast.error("请填写旧密码，且新密码不少于 8 位");
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_password",
          currentPassword: oldPwd,
          newPassword: newPwd,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "修改密码失败");
        return;
      }
      setOldPwd("");
      setNewPwd("");
      toast.success("登录密码已更新，其他设备旧会话已自动吊销");
    } finally {
      setSavingPwd(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f7fb] text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600" />
        正在加载企业供货工作台...
      </div>
    );
  }

  if (!authenticated || !account) {
    return (
      <div className="grid min-h-screen grid-cols-1 bg-[#f4f7fb] lg:grid-cols-12">
        <div
          style={{
            background:
              "linear-gradient(155deg, #0f172a 0%, #1e3a8a 52%, #312e81 100%)",
          }}
          className="relative flex flex-col justify-between overflow-hidden p-8 text-white lg:col-span-5 lg:p-12"
        >
          <div
            style={{
              background:
                "radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.25), transparent 55%)",
            }}
            className="pointer-events-none absolute inset-0"
          />
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white shadow-md shadow-indigo-950/40">
                <Layers className="h-5 w-5" />
              </div>
              <span className="text-base font-semibold tracking-tight">
                AI 会员供应链开放平台
              </span>
            </div>

            <h1 className="mt-8 text-2xl font-bold tracking-tight sm:text-3xl">
              独角数卡 & 发卡网全自动上游供货中心
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-blue-100/85">
              官方正版卡段 24 小时无人值守自动直充供货，支持预存钱包秒级结算，终端客户全程无痕白标核销。
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs backdrop-blur-xs">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#10a37f]">
                  <img
                    src="/brand/models/openai-white.svg"
                    alt="OpenAI"
                    className="h-3.5 w-3.5"
                  />
                </span>
                <span>ChatGPT 全系</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs backdrop-blur-xs">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-900">
                  <img
                    src="/brand/models/grok-white.svg"
                    alt="Grok"
                    className="h-3.5 w-3.5"
                  />
                </span>
                <span>xAI Grok</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs backdrop-blur-xs">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-white">
                  <img
                    src="/brand/models/gemini-color.svg"
                    alt="Gemini"
                    className="h-3.5 w-3.5"
                  />
                </span>
                <span>Google Gemini</span>
              </div>
            </div>

            <div className="mt-7 space-y-3.5 text-xs">
              <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <div className="font-semibold text-white">
                  1. 原生兼容新版 Dujiao-Next 官方协议
                </div>
                <p className="mt-1 text-blue-100/80">
                  实现完整 /api/v1/upstream/* HMAC-SHA256 签名接口，填入 API Key 一键同步分类、官方图标与区服库存并自动发卡。
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <div className="font-semibold text-white">
                  2. 经典版 PHP 独角数卡一键批量导卡
                </div>
                <p className="mt-1 text-blue-100/80">
                  支持按四大官方品牌分类选品，在线提取 1~100 张标准「一行一卡」TXT，亦提供 5 行代码接入的极简 JSON 取卡接口。
                </p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <div className="font-semibold text-white">
                  3. 100% 无痕白标买家核销页 (/redeem)
                </div>
                <p className="mt-1 text-blue-100/80">
                  终端核销页面零上游品牌露出、零价格展示、无主站回跳链接，卡密核销失败自动退回可重兑，彻底保护下游私域客源。
                </p>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 flex items-center justify-between border-t border-white/15 pt-5 text-xs text-blue-200/75">
            <span>Supply Protocol v1.0 · 24/7 Automated</span>
            <Link href="/" className="text-white/90 hover:text-white">
              返回零售前台 →
            </Link>
          </div>
        </div>

        <div className="flex items-center justify-center p-6 sm:p-12 lg:col-span-7">
          <div className="w-full max-w-md space-y-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Wholesale Partner Console</span>
              </span>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
                {authMode === "login" ? "登录分销商控制台" : "自助开通分销供货账号"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {registrationEnabled
                  ? `新注册商户默认享 ${defaultDiscount}% 批发拿货折扣，支持支付宝与 8 链 USDT 自助充值`
                  : "请输入站长为您开通的分销商账号与密码"}
              </p>
            </div>

            <ConsoleCard>
              <ConsoleCardBody className="space-y-5">
                {registrationEnabled && (
                  <ConsoleTabs
                    value={authMode}
                    onValueChange={(v) => setAuthMode(v as "login" | "register")}
                  >
                    <ConsoleTabsList className="grid w-full grid-cols-2">
                      <ConsoleTabsTrigger value="login">
                        账号登录
                      </ConsoleTabsTrigger>
                      <ConsoleTabsTrigger value="register">
                        自助注册开户
                      </ConsoleTabsTrigger>
                    </ConsoleTabsList>
                  </ConsoleTabs>
                )}

                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      分销商账号
                    </label>
                    <ConsoleInput
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="3~48 位字母、数字或邮箱"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      登录密码
                    </label>
                    <ConsoleInput
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="请输入至少 8 位密码"
                    />
                  </div>

                  {authMode === "register" && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        联系方式（选填，量大联系站长调低专属折扣）
                      </label>
                      <ConsoleInput
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="Telegram / QQ / 微信"
                      />
                    </div>
                  )}

                  <ConsoleButton
                    type="submit"
                    tone="primary"
                    scale="lg"
                    disabled={authSubmitting}
                    className="w-full"
                  >
                    {authSubmitting && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    <span>
                      {authMode === "register"
                        ? "立即开户并生成对接密钥"
                        : "进入分销商控制台"}
                    </span>
                  </ConsoleButton>
                </form>
              </ConsoleCardBody>
            </ConsoleCard>
          </div>
        </div>
      </div>
    );
  }

  const navGroups: Array<{
    group: string;
    items: Array<{
      id: PortalSection;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
    }>;
  }> = [
    {
      group: "工作台与财务",
      items: [
        { id: "overview", label: "数据概览", icon: LayoutDashboard },
        {
          id: "wallet",
          label: "钱包预充值",
          icon: Wallet,
          badge: `¥${account.balanceCny}`,
        },
      ],
    },
    {
      group: "品牌货源与采购",
      items: [
        { id: "integration", label: "独角数卡 API 对接", icon: Code2 },
        {
          id: "catalog",
          label: "品牌分类价目表",
          icon: Layers,
          badge: String(skus.length),
        },
        { id: "purchase", label: "在线批量提卡", icon: ShoppingBag },
        {
          id: "orders",
          label: "采购订单与卡密",
          icon: KeyRound,
          badge: orders.length ? String(orders.length) : undefined,
        },
      ],
    },
    {
      group: "审计与安全",
      items: [{ id: "settings", label: "资金账单与安全", icon: Settings }],
    },
  ];

  const renderSidebar = () => (
    <div className="flex h-full flex-col border-r border-slate-200/90 bg-white">
      <div className="flex h-15 items-center justify-between border-b border-slate-100 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs shadow-indigo-500/25">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">
              供货商户中心
            </div>
            <div className="text-[11px] text-indigo-600 font-medium">
              ID #{account.id} · {account.discountPercent}% 折扣
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {navGroups.map((g) => (
          <div key={g.group}>
            <div className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {g.group}
            </div>
            <div className="space-y-1">
              {g.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                      active
                        ? "bg-indigo-50/95 font-semibold text-indigo-700 ring-1 ring-indigo-200/80 shadow-2xs"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-indigo-600" : "text-slate-400"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                          active
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-600"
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

      <div className="border-t border-slate-100 bg-slate-50/40 p-4">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="truncate font-semibold text-slate-900">
            {account.username}
          </span>
          <ConsoleBadge tone="success">供货正常</ConsoleBadge>
        </div>
        <ConsoleButton
          tone="outline"
          scale="sm"
          className="w-full"
          onClick={async () => {
            await fetch("/api/reseller/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "logout" }),
            });
            setAuthenticated(false);
            setAccount(null);
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出登录</span>
        </ConsoleButton>
      </div>
    </div>
  );

  const meta = SECTION_TITLES[section];

  return (
    <div
      style={{
        backgroundImage:
          "radial-gradient(ellipse 60% 320px at 20% -5%, rgba(59, 130, 246, 0.08), transparent 70%), radial-gradient(ellipse 50% 280px at 85% -5%, rgba(99, 102, 241, 0.07), transparent 70%)",
      }}
      className="flex min-h-screen bg-[#f4f7fb] text-slate-900"
    >
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        {renderSidebar()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64">{renderSidebar()}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between border-b border-slate-200/85 bg-white/92 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900">{meta.title}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a href="/redeem" target="_blank" rel="noreferrer">
              <ConsoleButton tone="outline" scale="sm">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">买家无痕核销页</span>
              </ConsoleButton>
            </a>
            <ConsoleButton
              tone="outline"
              scale="sm"
              onClick={() => void loadPortalData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>刷新</span>
            </ConsoleButton>
            <ConsoleButton
              tone="primary"
              scale="sm"
              onClick={() => setSection("wallet")}
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>充值余额</span>
            </ConsoleButton>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 sm:p-6">
          {account.balanceCents < 11000 && section !== "wallet" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/95 via-orange-50/40 to-white px-5 py-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-900">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 font-bold text-amber-700">
                  !
                </span>
                <span>
                  当前可用预存余额为{" "}
                  <strong className="font-mono">¥{account.balanceCny}</strong>
                  ，若已绑定独角数卡自动拉货，建议保持余额充足以免买家下单触发余额不足中断。
                </span>
              </div>
              <ConsoleButton
                tone="secondary"
                scale="xs"
                onClick={() => setSection("wallet")}
              >
                <span>立即补充余额 →</span>
              </ConsoleButton>
            </div>
          )}

          {section === "overview" && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <ConsoleKpiCard
                  accent="blue"
                  label="可用预存拿货余额"
                  value={`¥${account.balanceCny}`}
                  hint={`累计已充值 ¥${(
                    account.totalRechargedCents / 100
                  ).toFixed(2)}`}
                  icon={<Wallet className="h-4 w-4" />}
                />
                <ConsoleKpiCard
                  accent="indigo"
                  label="当前代理折扣等级"
                  value={`${account.discountPercent}%`}
                  hint="按实时供货价单笔秒扣"
                  icon={<Activity className="h-4 w-4" />}
                />
                <ConsoleKpiCard
                  accent="amber"
                  label="累计采购订单 / 出卡数"
                  value={`${orders.length} 单 / ${totalCardsPurchased} 张`}
                  hint="全部卡密附带无痕 /redeem 链接"
                  icon={<KeyRound className="h-4 w-4" />}
                />
                <ConsoleKpiCard
                  accent="emerald"
                  label="累计采购总消耗"
                  value={`¥${(account.totalSpentCents / 100).toFixed(2)}`}
                  valueClassName="text-emerald-700"
                  hint={`在线供应 ${skus.length} 个地区规格 SKU`}
                  icon={<Layers className="h-4 w-4" />}
                />
              </div>

              <ConsoleCard>
                <ConsoleCardHeader
                  title="四大官方品牌货源直供总览"
                  description="点击任意品牌板块可直接查看该品牌全系套餐与各区服实时批发拿货价"
                />
                <ConsoleCardBody className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  {WHOLESALE_CATEGORIES.map((cat) => {
                    const block = allCategoryBlocks.find(
                      (b) => b.meta.key === cat.key
                    );
                    const minPrice = block
                      ? Math.min(...block.products.map((p) => p.minWholesaleCny))
                      : 0;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => {
                          setCatalogCategory(cat.key);
                          setSection("catalog");
                        }}
                        className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${cat.headerBgClass}`}
                      >
                        <div className="flex items-center justify-between">
                          <div
                            style={{ background: cat.iconBgStyle }}
                            className="flex h-10 w-10 items-center justify-center rounded-xl shadow-xs ring-1 ring-black/10"
                          >
                            <img
                              src={cat.logoSrc}
                              alt={cat.vendor}
                              className="h-5.5 w-5.5"
                            />
                          </div>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cat.badgeClass}`}
                          >
                            {block?.products.length ?? 0} 款 ·{" "}
                            {block?.totalSkus ?? 0} SKU
                          </span>
                        </div>
                        <div className="mt-3.5">
                          <div className="text-sm font-bold text-slate-900">
                            {cat.shortLabel}
                          </div>
                          <div className="mt-1 flex items-baseline justify-between">
                            <span className="text-[11px] text-slate-500">
                              批发拿货低至
                            </span>
                            <span
                              className={`font-mono text-base font-bold ${cat.priceTextClass}`}
                            >
                              ¥{minPrice.toFixed(2)} 起
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </ConsoleCardBody>
              </ConsoleCard>

              <ConsoleCard>
                <ConsoleCardHeader
                  title="快速接入向导"
                  description="3 步完成您的独角数卡或发卡网自动供货配置"
                />
                <ConsoleCardBody className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-xl border border-blue-100 bg-blue-50/35 p-4">
                    <div className="text-xs font-bold text-blue-950">
                      第一步 · 充值预存钱包
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      支持支付宝扫码与 8 链 USDT / USDC，付款后 3 秒自动到账，供下游 API 7×24 小时自动扣款出卡。
                    </p>
                    <ConsoleButton
                      tone="outline"
                      scale="sm"
                      className="mt-3"
                      onClick={() => setSection("wallet")}
                    >
                      去充值余额 →
                    </ConsoleButton>
                  </div>
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/35 p-4">
                    <div className="text-xs font-bold text-indigo-950">
                      第二步 · 绑定新版 Dujiao-Next
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      复制您的 API Key 与 Secret 填入 Dujiao-Next 后台「站点连接」，一键同步全部商品、官方图标与规格。
                    </p>
                    <ConsoleButton
                      tone="outline"
                      scale="sm"
                      className="mt-3"
                      onClick={() => setSection("integration")}
                    >
                      查看 API 密钥 →
                    </ConsoleButton>
                  </div>
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/35 p-4">
                    <div className="text-xs font-bold text-emerald-950">
                      或 · 老版独角数卡批量提卡
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      经典版 PHP 独角数卡可按品牌分类在线提取「一行一卡」TXT，粘贴导入卡密库即可开售。
                    </p>
                    <ConsoleButton
                      tone="outline"
                      scale="sm"
                      className="mt-3"
                      onClick={() => setSection("purchase")}
                    >
                      在线批量提卡 →
                    </ConsoleButton>
                  </div>
                </ConsoleCardBody>
              </ConsoleCard>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <ConsoleCard>
                  <ConsoleCardHeader
                    title="最近采购出卡记录"
                    action={
                      <ConsoleButton
                        tone="ghost"
                        scale="xs"
                        onClick={() => setSection("orders")}
                      >
                        查看全部 →
                      </ConsoleButton>
                    }
                  />
                  <div className="divide-y divide-slate-100 text-xs">
                    {orders.length === 0 ? (
                      <div className="py-10 text-center text-slate-400">
                        暂无采购出卡记录
                      </div>
                    ) : (
                      orders.slice(0, 5).map((o) => {
                        const reg = getRegionDisplayMeta(o.paymentRegion);
                        return (
                          <div
                            key={o.id}
                            className="flex items-center justify-between px-5 py-3 hover:bg-slate-50/60"
                          >
                            <div className="flex items-center gap-3">
                              <WholesaleBrandLogo
                                serviceCode={o.serviceCode || "chatgpt"}
                                planType={o.planType}
                                size="sm"
                              />
                              <div>
                                <div className="font-semibold text-slate-900">
                                  {o.planName} ({reg.flag} {reg.code}) ×{" "}
                                  {o.quantity} 张
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                                  {o.orderNo} · {o.createdAt}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-800">
                                -¥{o.totalPriceCny}
                              </span>
                              <ConsoleButton
                                tone="outline"
                                scale="xs"
                                onClick={() => setInspectOrder(o)}
                              >
                                提取
                              </ConsoleButton>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </ConsoleCard>

                <ConsoleCard>
                  <ConsoleCardHeader
                    title="最近钱包资金变动"
                    action={
                      <ConsoleButton
                        tone="ghost"
                        scale="xs"
                        onClick={() => setSection("settings")}
                      >
                        全部账单 →
                      </ConsoleButton>
                    }
                  />
                  <div className="divide-y divide-slate-100 text-xs">
                    {ledger.length === 0 ? (
                      <div className="py-10 text-center text-slate-400">
                        暂无资金变动记录
                      </div>
                    ) : (
                      ledger.slice(0, 5).map((l) => (
                        <div
                          key={l.id}
                          className="flex items-center justify-between px-5 py-3 hover:bg-slate-50/60"
                        >
                          <div>
                            <div className="font-medium text-slate-900">
                              {l.note || l.type}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {l.createdAt}
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div
                              className={`font-bold ${
                                l.deltaCents >= 0
                                  ? "text-emerald-700"
                                  : "text-slate-900"
                              }`}
                            >
                              {l.deltaCny}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              结余 ¥{l.balanceAfterCny}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </ConsoleCard>
              </div>
            </>
          )}

          {section === "wallet" && (
            <div className="space-y-6">
              <ConsoleCard>
                <ConsoleCardHeader
                  title="发起在线余额预充值"
                  description={`当前可用余额 ¥${account.balanceCny} · 单次最低充值 ¥20，到账后自动计入您的拿货资金池`}
                />
                <ConsoleCardBody className="space-y-5">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700">
                      选择或输入充值金额（人民币 ¥）
                    </label>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {["100", "300", "500", "1000", "3000", "5000"].map(
                        (amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setTopupAmount(amt)}
                            className={`h-9 cursor-pointer rounded-xl border px-4 font-mono text-xs font-bold transition ${
                              topupAmount === amt
                                ? "border-indigo-600 bg-gradient-to-b from-blue-600 to-indigo-600 text-white shadow-xs shadow-indigo-500/20"
                                : "border-slate-200 bg-white text-slate-800 hover:border-indigo-200 hover:bg-indigo-50/40"
                            }`}
                          >
                            ¥{amt}
                          </button>
                        )
                      )}
                      <ConsoleInput
                        type="number"
                        min={20}
                        step="10"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                        placeholder="自定义金额"
                        className="w-36 font-mono font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700">
                      选择支付通道
                    </label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {epayChannels.includes("alipay") && (
                        <button
                          type="button"
                          onClick={() => setTopupMethod("alipay")}
                          className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left text-xs transition ${
                            topupMethod === "alipay"
                              ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20"
                              : "border-slate-200 hover:border-blue-200 hover:bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1677ff] font-bold text-white shadow-xs">
                              支
                            </span>
                            <div>
                              <div className="font-bold text-slate-900">
                                支付宝当面付
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                扫码支付，3 秒自动入账
                              </div>
                            </div>
                          </div>
                          <ConsoleBadge tone="info">推荐</ConsoleBadge>
                        </button>
                      )}
                      {epayChannels.includes("wxpay") && (
                        <button
                          type="button"
                          onClick={() => setTopupMethod("wxpay")}
                          className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left text-xs transition ${
                            topupMethod === "wxpay"
                              ? "border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20"
                              : "border-slate-200 hover:border-emerald-200 hover:bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#16a34a] font-bold text-white shadow-xs">
                              微
                            </span>
                            <div>
                              <div className="font-bold text-slate-900">
                                微信扫码支付
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                实时回调自动入账
                              </div>
                            </div>
                          </div>
                        </button>
                      )}
                      {cryptoReady && (
                        <button
                          type="button"
                          onClick={() => setTopupMethod("crypto")}
                          className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left text-xs transition ${
                            topupMethod === "crypto"
                              ? "border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/20"
                              : "border-slate-200 hover:border-indigo-200 hover:bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="flex -space-x-1.5">
                              <img
                                src="/brand/payout/usdt.svg"
                                alt="USDT"
                                className="h-7 w-7 rounded-full bg-white ring-2 ring-white"
                              />
                              <img
                                src="/brand/payout/usdc.svg"
                                alt="USDC"
                                className="h-7 w-7 rounded-full bg-white ring-2 ring-white"
                              />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">
                                USDT / USDC 链上直充
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                支持 Base / Arbitrum / BSC / Polygon 等 8 条 EVM 链
                              </div>
                            </div>
                          </div>
                          <ConsoleBadge tone="success">0 手续费</ConsoleBadge>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end border-t border-slate-100 pt-4">
                    <ConsoleButton
                      tone="primary"
                      scale="lg"
                      disabled={creatingTopup}
                      onClick={() => void handleCreateTopup()}
                    >
                      {creatingTopup ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CreditCard className="h-4 w-4" />
                      )}
                      <span>创建充值单并扫码支付 (¥{topupAmount || "0"})</span>
                    </ConsoleButton>
                  </div>
                </ConsoleCardBody>
              </ConsoleCard>

              <ConsoleCard>
                <ConsoleCardHeader
                  title="历史在线充值订单"
                  description="展示您发起的全部预充值记录与入账时间"
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                      <tr>
                        <th className="px-4 py-3">充值单号</th>
                        <th className="px-4 py-3 text-right">充值金额</th>
                        <th className="px-4 py-3">入账状态</th>
                        <th className="px-4 py-3">创建时间</th>
                        <th className="px-4 py-3">入账时间</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topups.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-4 py-10 text-center text-slate-400"
                          >
                            暂无在线充值记录
                          </td>
                        </tr>
                      ) : (
                        topups.map((t) => (
                          <tr key={t.orderNo} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 font-mono font-medium">
                              {t.orderNo}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold">
                              ¥{t.amountCny}
                            </td>
                            <td className="px-4 py-3">
                              <ConsoleBadge
                                tone={
                                  t.status === "credited"
                                    ? "success"
                                    : t.status === "cancelled"
                                    ? "neutral"
                                    : "warning"
                                }
                              >
                                {t.status === "credited"
                                  ? "已入账"
                                  : t.status === "cancelled"
                                  ? "已取消"
                                  : "待支付"}
                              </ConsoleBadge>
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {t.createdAt}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {t.creditedAt || "-"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </ConsoleCard>
            </div>
          )}

          {section === "integration" && (
            <div className="space-y-6">
              <ResellerAiPromptCard
                siteOrigin={siteOrigin}
                apiKey={account.apiKey}
                apiSecret={apiSecret}
                onEnsureSecret={ensureSecretLoaded}
                skus={skus}
              />

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <ConsoleCard className="lg:col-span-7">
                  <ConsoleCardHeader
                    title="API 供货凭证与签名密钥"
                    description="同时用于新版 Dujiao-Next 官方上游协议与经典版独角数卡 REST 接口"
                    action={
                      <ConsoleButton
                        tone="outline"
                        scale="xs"
                        onClick={() => setRotateConfirmOpen(true)}
                      >
                        <RotateCcw className="h-3 w-3 text-red-600" />
                        <span>重置密钥</span>
                      </ConsoleButton>
                    }
                  />
                  <ConsoleCardBody className="space-y-4 text-xs">
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">
                        上游站点地址 (Base URL，末尾勿加斜杠)
                      </label>
                      <div className="flex items-center gap-2">
                        <ConsoleInput
                          readOnly
                          value={siteOrigin}
                          className="bg-slate-50 font-mono text-xs"
                        />
                        <ConsoleButton
                          tone="outline"
                          scale="md"
                          onClick={() =>
                            copyText("origin", siteOrigin, "已复制上游地址")
                          }
                        >
                          {copiedKey === "origin" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>复制</span>
                        </ConsoleButton>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">
                        API Key (Dujiao-Next-Api-Key)
                      </label>
                      <div className="flex items-center gap-2">
                        <ConsoleInput
                          readOnly
                          value={account.apiKey}
                          className="bg-slate-50 font-mono text-xs"
                        />
                        <ConsoleButton
                          tone="outline"
                          scale="md"
                          onClick={() =>
                            copyText("ak", account.apiKey, "已复制 API Key")
                          }
                        >
                          {copiedKey === "ak" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>复制</span>
                        </ConsoleButton>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-600">
                        API Secret (HMAC-SHA256 签名密钥)
                      </label>
                      <div className="flex items-center gap-2">
                        <ConsoleInput
                          readOnly
                          value={
                            showSecret && apiSecret
                              ? apiSecret
                              : "••••••••••••••••••••••••••••••••••••••••"
                          }
                          className="bg-slate-50 font-mono text-xs"
                        />
                        <ConsoleButton
                          tone="outline"
                          scale="md"
                          disabled={loadingSecret}
                          onClick={() => void handleRevealSecret()}
                        >
                          {showSecret ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          <span>{showSecret ? "隐藏" : "查看"}</span>
                        </ConsoleButton>
                        {showSecret && apiSecret && (
                          <ConsoleButton
                            tone="primary"
                            scale="md"
                            onClick={() =>
                              copyText("as", apiSecret, "已复制 API Secret")
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制</span>
                          </ConsoleButton>
                        )}
                      </div>
                    </div>
                  </ConsoleCardBody>
                </ConsoleCard>

                <ConsoleCard className="lg:col-span-5">
                  <ConsoleCardHeader
                    title="在线签名连通性自检器"
                    description="一键模拟下游 Dujiao-Next 发起真实 HMAC-SHA256 签名握手验证"
                    action={
                      <ConsoleButton
                        tone="primary"
                        scale="xs"
                        disabled={testingProtocol}
                        onClick={() => void handleRunSelfTest()}
                      >
                        {testingProtocol ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>运行联调自检</span>
                      </ConsoleButton>
                    }
                  />
                  <ConsoleCardBody>
                    {!selfTestResult ? (
                      <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/25 py-10 text-center text-xs text-slate-500">
                        点击右上角「运行联调自检」实时校验您的 API 密钥、余额读取与可同步商品数
                      </div>
                    ) : (
                      <div className="space-y-3 text-xs">
                        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
                          <span className="font-semibold">
                            POST /api/v1/upstream/ping 验签通过
                          </span>
                          <span className="font-mono font-bold">
                            {selfTestResult.latencyMs}ms · {selfTestResult.skuCount} SKUs
                          </span>
                        </div>
                        <pre className="max-h-44 overflow-auto rounded-xl border border-slate-800 bg-[#0f172a] p-3 font-mono text-[11px] text-sky-200">
                          {JSON.stringify(
                            {
                              headers: selfTestResult.headersSample,
                              response: selfTestResult.pingResponse,
                            },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                    )}
                  </ConsoleCardBody>
                </ConsoleCard>
              </div>

              <ConsoleCard>
                <ConsoleCardHeader
                  title="对接配置文档"
                  description="根据您使用的发卡程序选择对应接入方式"
                />
                <ConsoleCardBody>
                  <ConsoleTabs defaultValue="dujiao_next">
                    <ConsoleTabsList>
                      <ConsoleTabsTrigger value="dujiao_next">
                        方案一 · 新版 Dujiao-Next 免开发直连
                      </ConsoleTabsTrigger>
                      <ConsoleTabsTrigger value="dujiaoka_php">
                        方案二 · 经典版 PHP 独角数卡导卡
                      </ConsoleTabsTrigger>
                      <ConsoleTabsTrigger value="rest_api">
                        方案三 · 极简 JSON 取卡 API (二开/Bot)
                      </ConsoleTabsTrigger>
                    </ConsoleTabsList>

                    <ConsoleTabsContent value="dujiao_next">
                      <ol className="list-decimal space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/35 p-5 pl-9 text-xs leading-relaxed text-slate-700">
                        <li>
                          登录您的 <strong>Dujiao-Next</strong> 管理后台，进入{" "}
                          <strong>「站点连接 / 上游管理」</strong> → 点击新建连接。
                        </li>
                        <li>
                          连接协议选择 <strong>Dujiao-Next</strong>，将上方的{" "}
                          <code>Base URL</code>、<code>API Key</code> 与{" "}
                          <code>API Secret</code> 粘贴保存，点击「测试连接」（返回{" "}
                          <code>ok: true</code> 并展示您的当前预存余额即成功）。
                        </li>
                        <li>
                          进入 <strong>「上游商品同步」</strong>，一键拉取本站全部分类、官方模型图标与地区规格，设置您的零售加价策略即可上架售卖。终端买家付款后系统将全自动秒扣余额并发放「卡密 + 无痕白标核销地址」！
                        </li>
                      </ol>
                    </ConsoleTabsContent>

                    <ConsoleTabsContent value="dujiaoka_php">
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-indigo-100 bg-indigo-50/35 p-5 text-xs text-slate-700">
                        <div className="max-w-2xl space-y-1.5">
                          <div className="font-bold text-slate-900">
                            老版 PHP 独角数卡 (dujiaoka) 零代码 1 分钟上架流程
                          </div>
                          <p>
                            经典版 PHP 独角数卡后台本身无上游同步模块，您只需在左侧菜单进入「在线批量提卡」，按品牌分类选择套餐提取 5~50 张卡密，一键复制生成的「一行一卡（卡密 + 无痕核销网址）」粘贴至您独角数卡后台「卡密管理 → 导入卡密」即可全自动发货。
                          </p>
                        </div>
                        <ConsoleButton
                          tone="primary"
                          onClick={() => setSection("purchase")}
                        >
                          前往在线批量提卡 →
                        </ConsoleButton>
                      </div>
                    </ConsoleTabsContent>

                    <ConsoleTabsContent value="rest_api">
                      <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0f172a] p-4 font-mono text-xs leading-relaxed text-sky-200">
{`curl -X POST "${siteOrigin}/api/reseller/open" \\
  -H "Content-Type: application/json" \\
  -H "X-Api-Key: ${account.apiKey}" \\
  -H "X-Api-Secret: <您的 API Secret>" \\
  -d '{
    "action": "purchase",
    "sku_id": ${skus[0]?.skuId ?? 10001},
    "quantity": 1,
    "out_trade_no": "ORDER_20261231_001"
  }'`}
                      </pre>
                    </ConsoleTabsContent>
                  </ConsoleTabs>
                </ConsoleCardBody>
              </ConsoleCard>
            </div>
          )}

          {section === "catalog" && (
            <div className="space-y-5">
              <ConsoleCard className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCatalogCategory("all")}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                        catalogCategory === "all"
                          ? "border-indigo-300 bg-indigo-50 text-indigo-700 shadow-2xs"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <Layers className="h-4 w-4 text-indigo-600" />
                      <span>全部品牌货源</span>
                      <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200/80">
                        {categorySkuCounts.all ?? 0}
                      </span>
                    </button>

                    {WHOLESALE_CATEGORIES.map((cat) => {
                      const active = catalogCategory === cat.key;
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => setCatalogCategory(cat.key)}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-indigo-300 bg-indigo-50/90 text-indigo-800 shadow-2xs"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            style={{ background: cat.iconBgStyle }}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md ring-1 ring-black/10"
                          >
                            <img
                              src={cat.logoSrc}
                              alt={cat.vendor}
                              className="h-3.5 w-3.5 select-none"
                            />
                          </span>
                          <span>{cat.shortLabel}</span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {categorySkuCounts[cat.key] ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-56">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <ConsoleInput
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="搜套餐 / 区服 / SKU ID"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>
              </ConsoleCard>

              {filteredCatalogBlocks.length === 0 ? (
                <ConsoleCard className="p-12 text-center text-xs text-slate-500">
                  暂无匹配的商品规格
                </ConsoleCard>
              ) : (
                filteredCatalogBlocks.map((block) => (
                  <div key={block.meta.key} className="space-y-3.5">
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 ${block.meta.headerBgClass}`}
                    >
                      <div className="flex items-center gap-3.5">
                        <div
                          style={{ background: block.meta.iconBgStyle }}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-xs ring-1 ring-black/10"
                        >
                          <img
                            src={block.meta.logoSrc}
                            alt={block.meta.vendor}
                            className="h-6 w-6 select-none"
                          />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-slate-900">
                              {block.meta.title}
                            </h2>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${block.meta.badgeClass}`}
                            >
                              {block.products.length} 款商品 · {block.totalSkus} 个区服规格
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {block.meta.subtitle}
                          </p>
                        </div>
                      </div>
                      <ConsoleBadge tone="success">
                        24h 实时制卡 · 库存充足
                      </ConsoleBadge>
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      {block.products.map((prod) => (
                        <ConsoleCard
                          key={prod.productId}
                          className={`overflow-hidden transition hover:shadow-md ${block.meta.borderAccentClass}`}
                        >
                          <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/55 px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <WholesaleBrandLogo
                                serviceCode={prod.serviceCode}
                                planType={prod.planType}
                                size="md"
                              />
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-slate-900">
                                    {SERVICE_META[prod.serviceCode]?.label} ·{" "}
                                    {prod.planName}
                                  </span>
                                  <ConsoleBadge tone="neutral">
                                    {prod.billingCycle}
                                  </ConsoleBadge>
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                                  Product #{prod.productId} · {prod.skus.length} 个可选区服
                                </div>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] text-slate-500">
                                专属拿货价
                              </div>
                              <div
                                className={`font-mono text-base font-bold ${block.meta.priceTextClass}`}
                              >
                                ¥{prod.minWholesaleCny.toFixed(2)}
                                {prod.skus.length > 1 ? " 起" : ""}
                              </div>
                            </div>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {prod.skus.map((s) => {
                              const regMeta = getRegionDisplayMeta(s.regionCode);
                              const spread = Number(
                                (s.retailPriceCny - s.wholesalePriceCny).toFixed(2)
                              );
                              return (
                                <div
                                  key={s.skuId}
                                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs transition hover:bg-indigo-50/30"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className="text-base leading-none">
                                      {regMeta.flag}
                                    </span>
                                    <div>
                                      <div className="font-semibold text-slate-800">
                                        {regMeta.cnName}{" "}
                                        <span className="font-mono text-[11px] text-slate-400">
                                          ({s.regionCode})
                                        </span>
                                      </div>
                                      <div className="font-mono text-[10px] text-slate-400">
                                        SKU #{s.skuId} · {s.skuCode}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-4">
                                    <div className="text-right font-mono">
                                      <div className="text-[11px] text-slate-400 line-through">
                                        零售 ¥{s.retailPriceText}
                                      </div>
                                      <div className="text-sm font-bold text-emerald-700">
                                        ¥{s.wholesalePriceText}
                                      </div>
                                    </div>
                                    {spread > 0 && (
                                      <span className="hidden rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 sm:inline-block">
                                        省 ¥{spread.toFixed(2)}
                                      </span>
                                    )}
                                    <ConsoleButton
                                      tone="secondary"
                                      scale="xs"
                                      onClick={() => jumpToPurchaseSku(s)}
                                    >
                                      <span>提卡</span>
                                    </ConsoleButton>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </ConsoleCard>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {section === "purchase" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <ConsoleCard className="lg:col-span-6">
                <ConsoleCardHeader
                  title="分类可视化选品与批量提卡"
                  description={`当前可用预存余额 ¥${account.balanceCny}`}
                />
                <ConsoleCardBody className="space-y-5 text-xs">
                  <div className="space-y-2">
                    <label className="block font-semibold text-slate-700">
                      1. 选择品牌分类
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {WHOLESALE_CATEGORIES.map((cat) => {
                        const active = activePurchaseBlock?.meta.key === cat.key;
                        return (
                          <button
                            key={cat.key}
                            type="button"
                            onClick={() => {
                              setPurchaseCatKey(cat.key);
                              const blk = allCategoryBlocks.find(
                                (b) => b.meta.key === cat.key
                              );
                              const firstSku = blk?.products[0]?.skus[0];
                              if (firstSku) setSelectedSkuId(firstSku.skuId);
                            }}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-500/15"
                                : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            <span
                              style={{ background: cat.iconBgStyle }}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-2xs ring-1 ring-black/10"
                            >
                              <img
                                src={cat.logoSrc}
                                alt={cat.vendor}
                                className="h-4.5 w-4.5"
                              />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-bold text-slate-900">
                                {cat.shortLabel}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {categorySkuCounts[cat.key] ?? 0} 个规格
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activePurchaseBlock && (
                    <div className="space-y-2">
                      <label className="block font-semibold text-slate-700">
                        2. 选择套餐型号
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {activePurchaseBlock.products.map((prod) => {
                          const active =
                            activePurchaseProduct?.productId === prod.productId;
                          return (
                            <button
                              key={prod.productId}
                              type="button"
                              onClick={() => {
                                if (prod.skus[0]) {
                                  setSelectedSkuId(prod.skus[0].skuId);
                                }
                              }}
                              className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                                active
                                  ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15"
                                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <WholesaleBrandLogo
                                  serviceCode={prod.serviceCode}
                                  planType={prod.planType}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-bold text-slate-900">
                                    {prod.planName}
                                  </div>
                                  <div className="font-mono text-[10px] text-emerald-700 font-semibold">
                                    ¥{prod.minWholesaleCny.toFixed(2)} 起
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activePurchaseProduct && (
                    <div className="space-y-2">
                      <label className="block font-semibold text-slate-700">
                        3. 选择充值区服规格 (SKU)
                      </label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {activePurchaseProduct.skus.map((s) => {
                          const regMeta = getRegionDisplayMeta(s.regionCode);
                          const active = selectedSku?.skuId === s.skuId;
                          return (
                            <button
                              key={s.skuId}
                              type="button"
                              onClick={() => setSelectedSkuId(s.skuId)}
                              className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                                active
                                  ? "border-indigo-500 bg-indigo-50/90 ring-2 ring-indigo-500/15"
                                  : "border-slate-200 bg-white hover:border-slate-300"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-900">
                                  {regMeta.flag} {s.regionCode}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400">
                                  #{s.skuId}
                                </span>
                              </div>
                              <div className="mt-1 font-mono text-xs font-bold text-emerald-700">
                                ¥{s.wholesalePriceText}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-700">
                      4. 提卡数量 (1 ~ 100 张)
                    </label>
                    <div className="flex gap-2">
                      {[1, 5, 10, 20, 50].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBuyQty(n)}
                          className={`h-8 flex-1 cursor-pointer rounded-lg border font-mono text-xs font-semibold transition ${
                            buyQty === n
                              ? "border-indigo-600 bg-indigo-600 text-white shadow-2xs"
                              : "border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/40"
                          }`}
                        >
                          {n}张
                        </button>
                      ))}
                    </div>
                    <ConsoleInput
                      type="number"
                      min={1}
                      max={100}
                      value={buyQty}
                      onChange={(e) =>
                        setBuyQty(
                          Math.max(1, Math.min(100, Number(e.target.value) || 1))
                        )
                      }
                      className="mt-2 font-mono font-bold"
                    />
                  </div>

                  {selectedSku && (
                    <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/45 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">已选商品规格</span>
                        <span className="font-semibold text-slate-900">
                          {SERVICE_META[selectedSku.serviceCode]?.label} ·{" "}
                          {selectedSku.planName} ({selectedSku.regionCode})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">单张拿货价 × 张数</span>
                        <span className="font-mono font-semibold text-slate-800">
                          ¥{selectedSku.wholesalePriceText} × {buyQty} 张
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-indigo-200/60 pt-2 text-sm font-bold">
                        <span className="text-slate-900">应付扣款总额</span>
                        <span className="font-mono text-indigo-700">
                          ¥{(selectedSku.wholesalePriceCny * buyQty).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}

                  <ConsoleButton
                    tone="primary"
                    scale="lg"
                    disabled={buying || !selectedSku}
                    onClick={() => void handleBatchPurchase()}
                    className="w-full"
                  >
                    {buying && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>确认扣款并立即生成卡密</span>
                  </ConsoleButton>
                </ConsoleCardBody>
              </ConsoleCard>

              <ConsoleCard className="lg:col-span-6">
                <ConsoleCardHeader
                  title="出卡导出工作区"
                  description="支持一键切换「含无痕核销网址」或「纯卡密」格式，直接粘贴进独角数卡"
                  action={
                    <div className="flex items-center gap-2">
                      <ConsoleSelect
                        value={exportMode}
                        onChange={(e) =>
                          setExportMode(e.target.value as "full" | "code_only")
                        }
                        className="h-8 w-44 text-xs"
                      >
                        <option value="full">标准：卡密 + 无痕核销网址</option>
                        <option value="code_only">极简：仅纯卡密一行一卡</option>
                      </ConsoleSelect>
                      {latestBatch && (
                        <>
                          <ConsoleButton
                            tone="primary"
                            scale="sm"
                            onClick={() =>
                              copyText(
                                "batch",
                                formatOrderExportText(latestBatch),
                                "已复制整批卡密"
                              )
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制</span>
                          </ConsoleButton>
                          <ConsoleButton
                            tone="outline"
                            scale="sm"
                            onClick={() => downloadBatchTxt(latestBatch)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>TXT</span>
                          </ConsoleButton>
                        </>
                      )}
                    </div>
                  }
                />
                <ConsoleCardBody>
                  <textarea
                    readOnly
                    rows={18}
                    value={
                      latestBatch
                        ? formatOrderExportText(latestBatch)
                        : "在左侧选好品牌套餐与区服并确认提卡后，此处将实时输出生成的全部卡密（历史批次也可随时在「采购订单与卡密」中重新提取）。"
                    }
                    className="w-full rounded-xl border border-slate-800 bg-[#0f172a] p-4 font-mono text-xs leading-relaxed text-sky-200 focus:outline-none"
                  />
                </ConsoleCardBody>
              </ConsoleCard>
            </div>
          )}

          {section === "orders" && (
            <div className="space-y-6">
              <ResellerCardStatusInspector />

              <ConsoleCard>
              <ConsoleCardHeader
                title="历史采购订单与卡密库"
                description="包含所有 Dujiao-Next API 自动采购订单与网页批量提卡订单"
                action={
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <ConsoleInput
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="搜单号 / 下游订单号 / 商品"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                    <tr>
                      <th className="px-4 py-3">采购单号</th>
                      <th className="px-4 py-3">品牌商品与区服</th>
                      <th className="px-4 py-3 text-right">单价 × 数量</th>
                      <th className="px-4 py-3 text-right">扣款金额</th>
                      <th className="px-4 py-3">下游订单号</th>
                      <th className="px-4 py-3">出卡时间</th>
                      <th className="px-4 py-3 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-12 text-center text-slate-400"
                        >
                          暂无匹配的采购订单
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => {
                        const reg = getRegionDisplayMeta(o.paymentRegion);
                        return (
                          <tr key={o.id} className="hover:bg-indigo-50/25">
                            <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                              {o.orderNo}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <WholesaleBrandLogo
                                  serviceCode={o.serviceCode || "chatgpt"}
                                  planType={o.planType}
                                  size="xs"
                                />
                                <span className="font-semibold text-slate-900">
                                  {o.planName}
                                </span>
                                <ConsoleBadge tone="neutral">
                                  {reg.flag} {reg.code}
                                </ConsoleBadge>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-600">
                              ¥{o.unitPriceCny} × {o.quantity}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                              ¥{o.totalPriceCny}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-500">
                              {o.downstreamOrderNo || "网页控制台"}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {o.createdAt}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1.5">
                                <ConsoleButton
                                  tone="outline"
                                  scale="xs"
                                  onClick={() => setInspectOrder(o)}
                                >
                                  <FileText className="h-3 w-3" />
                                  <span>查看卡密</span>
                                </ConsoleButton>
                                <ConsoleButton
                                  tone="ghost"
                                  scale="xs"
                                  onClick={() => downloadBatchTxt(o)}
                                >
                                  <Download className="h-3 w-3" />
                                </ConsoleButton>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </ConsoleCard>
            </div>
          )}

          {section === "settings" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <ConsoleCard>
                  <ConsoleCardHeader
                    title="API 服务器严格闭锁 IP 白名单与联系方式"
                    description="配置您独角数卡服务器的公网 IP 后，其他任何未授权 IP 即使拿到密钥也无法调用取卡 API"
                  />
                  <ConsoleCardBody className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">
                        调用服务器 IP 白名单（留空则不限制，多个 IP 用英文逗号分隔）
                      </label>
                      <ConsoleInput
                        value={profileWhitelist}
                        onChange={(e) => setProfileWhitelist(e.target.value)}
                        placeholder="如 203.0.113.8, 198.51.100.16"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">
                        联系方式备注
                      </label>
                      <ConsoleInput
                        value={profileContact}
                        onChange={(e) => setProfileContact(e.target.value)}
                        placeholder="Telegram / QQ / 微信"
                      />
                    </div>
                    <div className="flex justify-end">
                      <ConsoleButton
                        tone="primary"
                        scale="sm"
                        disabled={savingProfile}
                        onClick={() => void handleSaveProfile()}
                      >
                        {savingProfile ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        <span>保存白名单与资料</span>
                      </ConsoleButton>
                    </div>
                  </ConsoleCardBody>
                </ConsoleCard>

                <ConsoleCard>
                  <ConsoleCardHeader
                    title="修改控制台登录密码"
                    description="修改密码后，此前在其他设备上签发的旧登录会话将立即自动失效"
                  />
                  <ConsoleCardBody className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">
                        当前旧密码
                      </label>
                      <ConsoleInput
                        type="password"
                        value={oldPwd}
                        onChange={(e) => setOldPwd(e.target.value)}
                        placeholder="输入当前登录密码"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">
                        新登录密码（不少于 8 位）
                      </label>
                      <ConsoleInput
                        type="password"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="输入新登录密码"
                      />
                    </div>
                    <div className="flex justify-end">
                      <ConsoleButton
                        tone="primary"
                        scale="sm"
                        disabled={savingPwd}
                        onClick={() => void handleChangePassword()}
                      >
                        {savingPwd ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                        <span>更新登录密码</span>
                      </ConsoleButton>
                    </div>
                  </ConsoleCardBody>
                </ConsoleCard>
              </div>

              <ConsoleCard>
                <ConsoleCardHeader
                  title="钱包资金账单流水"
                  description="完整记录每一笔在线预充值、API 自动扣款与管理员调账"
                  action={
                    <ConsoleSelect
                      value={ledgerFilter}
                      onChange={(e) =>
                        setLedgerFilter(
                          e.target.value as
                            | "all"
                            | "topup"
                            | "purchase"
                            | "admin_adjust"
                        )
                      }
                      className="h-8 w-36 text-xs"
                    >
                      <option value="all">全部变动类型</option>
                      <option value="topup">在线充值入账</option>
                      <option value="purchase">采购提卡扣款</option>
                      <option value="admin_adjust">站长手动调账</option>
                    </ConsoleSelect>
                  }
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                      <tr>
                        <th className="px-4 py-3">发生时间</th>
                        <th className="px-4 py-3">类型</th>
                        <th className="px-4 py-3 text-right">变动金额</th>
                        <th className="px-4 py-3 text-right">变动后余额</th>
                        <th className="px-4 py-3">关联单号</th>
                        <th className="px-4 py-3">明细说明</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLedger.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-10 text-center text-slate-400"
                          >
                            暂无匹配的资金流水
                          </td>
                        </tr>
                      ) : (
                        filteredLedger.map((l) => (
                          <tr key={l.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 text-slate-500">
                              {l.createdAt}
                            </td>
                            <td className="px-4 py-3">
                              <ConsoleBadge
                                tone={l.deltaCents >= 0 ? "success" : "neutral"}
                              >
                                {l.type === "topup"
                                  ? "充值"
                                  : l.type === "purchase"
                                  ? "扣款"
                                  : "调账"}
                              </ConsoleBadge>
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-bold ${
                                l.deltaCents >= 0
                                  ? "text-emerald-700"
                                  : "text-slate-900"
                              }`}
                            >
                              {l.deltaCny}
                            </td>
                            <td className="px-4 py-3 text-right font-mono">
                              ¥{l.balanceAfterCny}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-500">
                              {l.refNo || "-"}
                            </td>
                            <td className="px-4 py-3">{l.note || "-"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </ConsoleCard>
            </div>
          )}
        </main>
      </div>

      <ConsoleModal
        open={topupModalOpen}
        onOpenChange={setTopupModalOpen}
        title="预存余额在线收银台"
        description={
          topupOrder
            ? `充值单号：${topupOrder.orderNo} · 金额 ¥${topupOrder.amountCny.toFixed(
                2
              )}`
            : ""
        }
        footer={
          <ConsoleButton
            tone="outline"
            onClick={() => setTopupModalOpen(false)}
          >
            关闭窗口
          </ConsoleButton>
        }
      >
        {topupOrder && (
          <div className="space-y-4 py-2 text-center text-xs">
            {topupOrder.status === "succeeded" ? (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-6">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <div className="text-base font-bold text-emerald-950">
                  充值已成功入账！
                </div>
                <p className="text-emerald-700">
                  当前可用余额已更新为 ¥{account.balanceCny}
                </p>
              </div>
            ) : (
              <>
                {epayQrDataUrl ? (
                  <div className="mx-auto inline-block space-y-2 rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
                    <img
                      src={epayQrDataUrl}
                      alt="支付收款二维码"
                      className="mx-auto h-48 w-48 rounded-lg"
                    />
                    {epayQrMoney && !epayFixedMatched && (
                      <div className="rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                        扫码后请准确输入：{epayQrMoney} 元
                      </div>
                    )}
                  </div>
                ) : epayQrUrl ? (
                  <div className="mx-auto inline-block rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
                    <QRCodeSVG value={epayQrUrl} size={188} />
                  </div>
                ) : epayQrError ? (
                  <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">
                    <div>{epayQrError}</div>
                    {topupMethod !== "crypto" && (
                      <ConsoleButton
                        tone="outline"
                        onClick={() =>
                          void fetchTopupEpayQr(
                            topupOrder.orderNo,
                            topupMethod
                          )
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>重新获取二维码</span>
                      </ConsoleButton>
                    )}
                  </div>
                ) : topupMethod !== "crypto" ? (
                  <div className="flex items-center justify-center py-8 text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600" />
                    正在拉取支付网关二维码...
                  </div>
                ) : null}

                <div className="text-slate-600">
                  付款完成后无需手动确认，系统每 3 秒自动核实并实时入账。
                </div>

                {epayPayLink && (
                  <div>
                    <a
                      href={epayPayLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700 underline"
                    >
                      <span>在浏览器新窗口打开收银链接</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}

                {topupMethod === "crypto" && (
                  <div>
                    <a
                      href={`/pay/crypto?orderNo=${encodeURIComponent(
                        topupOrder.orderNo
                      )}${
                        topupClaimToken
                          ? `&claim=${encodeURIComponent(topupClaimToken)}`
                          : ""
                      }`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ConsoleButton tone="primary">
                        <span>打开 8 链 USDT / USDC 扫码页面</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </ConsoleButton>
                    </a>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ConsoleModal>

      <ConsoleModal
        open={rotateConfirmOpen}
        onOpenChange={setRotateConfirmOpen}
        title="确认重置 API Secret？"
        description="重置后旧的签名密钥将立即作废，您需要在下游 Dujiao-Next 后台同步更新新密钥才能继续自动拉货。"
        footer={
          <>
            <ConsoleButton
              tone="outline"
              onClick={() => setRotateConfirmOpen(false)}
            >
              取消
            </ConsoleButton>
            <ConsoleButton
              tone="danger"
              disabled={loadingSecret}
              onClick={() => void handleRotateSecret()}
            >
              {loadingSecret && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>确认立即重置</span>
            </ConsoleButton>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          如果您怀疑密钥不慎泄露，请立即执行重置；同时建议在「资金账单与安全」中配置您独角数卡服务器的固定公网 IP 白名单以获得双重保护。
        </p>
      </ConsoleModal>

      <ConsoleModal
        open={Boolean(inspectOrder)}
        onOpenChange={(open) => {
          if (!open) setInspectOrder(null);
        }}
        maxWidthClass="max-w-2xl"
        title={inspectOrder ? `提取订单卡密：${inspectOrder.orderNo}` : ""}
        description={
          inspectOrder
            ? `${inspectOrder.planName} (${inspectOrder.paymentRegion}) × ${inspectOrder.quantity} 张`
            : ""
        }
        footer={
          <>
            {inspectOrder && (
              <>
                <ConsoleButton
                  tone="outline"
                  onClick={() => downloadBatchTxt(inspectOrder)}
                >
                  <Download className="h-4 w-4" />
                  <span>下载 TXT</span>
                </ConsoleButton>
                <ConsoleButton
                  tone="primary"
                  onClick={() =>
                    copyText(
                      "modal_ord",
                      formatOrderExportText(inspectOrder),
                      "已复制订单全部卡密"
                    )
                  }
                >
                  <Copy className="h-4 w-4" />
                  <span>一键复制全部</span>
                </ConsoleButton>
              </>
            )}
          </>
        }
      >
        {inspectOrder && (
          <pre className="max-h-80 overflow-auto rounded-xl border border-slate-800 bg-[#0f172a] p-4 font-mono text-xs leading-relaxed text-sky-200">
            {formatOrderExportText(inspectOrder)}
          </pre>
        )}
      </ConsoleModal>
    </div>
  );
}
