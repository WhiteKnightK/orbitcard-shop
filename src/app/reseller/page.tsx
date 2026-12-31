"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  Wallet,
} from "lucide-react";
import { SERVICE_META } from "@/lib/catalog";
import { ServiceCode, SubscriptionOrder } from "@/types/subscription";

interface ResellerProfile {
  id: number;
  username: string;
  displayName: string;
  contact: string;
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

// 【功能】分销商自助注册、钱包充值、独角数卡一键对接与批量提卡控制台
export default function ResellerPortalPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [defaultDiscount, setDefaultDiscount] = useState(95);

  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [contact, setContact] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [account, setAccount] = useState<ResellerProfile | null>(null);
  const [skus, setSkus] = useState<WholesaleSkuItem[]>([]);
  const [orders, setOrders] = useState<ResellerOrderItem[]>([]);
  const [ledger, setLedger] = useState<ResellerLedgerRow[]>([]);
  const [epayChannels, setEpayChannels] = useState<Array<"alipay" | "wxpay">>([]);
  const [cryptoReady, setCryptoReady] = useState(false);

  const [activeTab, setActiveTab] = useState<
    "dujiao" | "batch" | "catalog" | "orders" | "ledger"
  >("dujiao");

  const [apiSecret, setApiSecret] = useState<string>("");
  const [showSecret, setShowSecret] = useState(false);
  const [loadingSecret, setLoadingSecret] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [topupAmount, setTopupAmount] = useState("200");
  const [topupMethod, setTopupMethod] = useState<"alipay" | "wxpay" | "crypto">(
    "alipay"
  );
  const [creatingTopup, setCreatingTopup] = useState(false);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [topupOrder, setTopupOrder] = useState<SubscriptionOrder | null>(null);
  const [epayQrUrl, setEpayQrUrl] = useState<string | null>(null);
  const [epayPayLink, setEpayPayLink] = useState<string | null>(null);

  const [selectedSkuId, setSelectedSkuId] = useState<number>(0);
  const [buyQty, setBuyQty] = useState<number>(5);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [latestBatch, setLatestBatch] = useState<ResellerOrderItem | null>(null);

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
        paymentChannels?: {
          epayChannels?: Array<"alipay" | "wxpay">;
          cryptoReady?: boolean;
        };
      };
      setRegistrationEnabled(data.registrationEnabled !== false);
      if (typeof data.defaultDiscountPercent === "number") {
        setDefaultDiscount(data.defaultDiscountPercent);
      }
      if (!data.authenticated || !data.account) {
        setAuthenticated(false);
        if (data.registrationEnabled === false) {
          setAuthMode("login");
        }
        return;
      }
      setAuthenticated(true);
      setAccount(data.account);
      setSkus(data.skus ?? []);
      setOrders(data.orders ?? []);
      setLedger(data.ledger ?? []);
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
    if (!topupOrder || topupOrder.status === "succeeded") return;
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
            void loadPortalData();
          }
        }
      } catch {}
    }, 3500);
    return () => clearInterval(timer);
  }, [topupOrder, loadPortalData]);

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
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
        setAuthError(data.error || "操作失败");
        return;
      }
      if (data.apiSecret) {
        setApiSecret(data.apiSecret);
        setShowSecret(true);
      }
      await loadPortalData();
    } catch {
      setAuthError("网络请求失败，请稍后重试");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRevealSecret = async () => {
    if (apiSecret) {
      setShowSecret((s) => !s);
      return;
    }
    setLoadingSecret(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reveal_secret" }),
      });
      const data = (await res.json()) as { apiSecret?: string };
      if (res.ok && data.apiSecret) {
        setApiSecret(data.apiSecret);
        setShowSecret(true);
      }
    } finally {
      setLoadingSecret(false);
    }
  };

  const handleRotateSecret = async () => {
    if (!window.confirm("重置后旧的 API Secret 将立即失效，确定要重置吗？")) {
      return;
    }
    setLoadingSecret(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_secret" }),
      });
      const data = (await res.json()) as { apiSecret?: string };
      if (res.ok && data.apiSecret) {
        setApiSecret(data.apiSecret);
        setShowSecret(true);
      }
    } finally {
      setLoadingSecret(false);
    }
  };

  const handleCreateTopup = async () => {
    const amt = Number(topupAmount);
    if (!Number.isFinite(amt) || amt < 20) {
      setTopupError("单次最低充值 ¥20");
      return;
    }
    setCreatingTopup(true);
    setTopupError(null);
    setEpayQrUrl(null);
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
      };
      if (!res.ok || !data.order) {
        setTopupError(data.error || "创建充值单失败");
        return;
      }
      setTopupOrder(data.order);

      if (topupMethod === "crypto") {
        window.open(
          `/pay/crypto?orderNo=${encodeURIComponent(data.order.orderNo)}`,
          "_blank"
        );
        return;
      }

      const qrRes = await fetch(
        `/api/orders/${encodeURIComponent(data.order.orderNo)}/epay`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: topupMethod }),
        }
      );
      const qrData = (await qrRes.json()) as {
        error?: string;
        qrCode?: string;
        payUrl?: string;
      };
      if (!qrRes.ok) {
        setTopupError(qrData.error || "拉取支付二维码失败");
        return;
      }
      setEpayQrUrl(qrData.qrCode || qrData.payUrl || null);
      setEpayPayLink(qrData.payUrl || null);
    } catch {
      setTopupError("网络异常，请重试");
    } finally {
      setCreatingTopup(false);
    }
  };

  const selectedSku = useMemo(
    () => skus.find((s) => s.skuId === selectedSkuId) ?? skus[0],
    [skus, selectedSkuId]
  );

  const handleBatchPurchase = async () => {
    if (!selectedSku) return;
    setBuying(true);
    setBuyError(null);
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
        setBuyError(data.error || "提卡失败");
        return;
      }
      setLatestBatch(data.order);
      await loadPortalData();
    } catch {
      setBuyError("网络异常，请稍后重试");
    } finally {
      setBuying(false);
    }
  };

  const downloadBatchTxt = (ord: ResellerOrderItem) => {
    const blob = new Blob([ord.payloadText], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ord.orderNo}_${ord.planName}_${ord.quantity}cards.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8] text-sm text-[#6b7280]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        正在加载分销供货控制台...
      </div>
    );
  }

  if (!authenticated || !account) {
    return (
      <div className="min-h-screen bg-[#f5f6f8] px-4 py-12 text-[#111827]">
        <div className="mx-auto max-w-md">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071e3] text-white shadow-sm">
              <Layers className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              独角数卡 / 分销商货源对接中心
            </h1>
            <p className="mt-1.5 text-xs text-[#6b7280]">
              注册即享 {defaultDiscount}% 批发拿货折扣 · 支持新版 Dujiao-Next 免开发直连 & 老版独角数卡一键导卡
            </p>
          </div>

          <div className="rounded-3xl border border-black/6 bg-white p-6 shadow-sm">
            {registrationEnabled && (
              <div className="mb-5 grid grid-cols-2 rounded-2xl bg-[#f3f4f6] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError(null);
                  }}
                  className={`cursor-pointer rounded-xl py-2 transition ${
                    authMode === "register"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-[#6b7280]"
                  }`}
                >
                  自助注册开户
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError(null);
                  }}
                  className={`cursor-pointer rounded-xl py-2 transition ${
                    authMode === "login"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-[#6b7280]"
                  }`}
                >
                  已有账号登录
                </button>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#374151]">
                  代理账号（字母/数字/邮箱）
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="例如 myfaka 或 boss@example.com"
                  className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] px-3.5 py-2.5 text-sm outline-none focus:border-[#0071e3] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#374151]">
                  登录密码（至少 8 位）
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入至少 8 位登录密码"
                  className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] px-3.5 py-2.5 text-sm outline-none focus:border-[#0071e3] focus:bg-white"
                />
              </div>

              {authMode === "register" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#374151]">
                    联系方式（选填，方便站长为您调低专属代理折扣）
                  </label>
                  <input
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="Telegram / QQ / 微信（选填）"
                    className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] px-3.5 py-2.5 text-sm outline-none focus:border-[#0071e3] focus:bg-white"
                  />
                </div>
              )}

              {authError && (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0071e3] py-3 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {authMode === "register"
                    ? "立即注册并获取独角数卡对接密钥"
                    : "登录分销控制台"}
                </span>
              </button>
            </form>
          </div>

          <div className="mt-5 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6b7280] hover:text-[#111827]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>返回零售商城首页</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] pb-16 text-[#111827]">
      <header className="sticky top-0 z-20 border-b border-black/6 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0071e3] text-white">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold">货源供货与独角数卡对接中心</div>
              <div className="text-[11px] text-[#6b7280]">
                账号：{account.username} · 当前批发折扣：{account.discountPercent}%
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/redeem"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#f9fafb] sm:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>预览买家无痕核销页</span>
            </a>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/reseller/auth", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "logout" }),
                });
                setAuthenticated(false);
                setAccount(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f3f4f6] px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#e5e7eb]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>退出</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-6xl space-y-6 px-4">
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-3xl border border-black/6 bg-white p-6 shadow-xs lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#6b7280]">
                可用预存拿货余额
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                {account.discountPercent}% 代理价实时扣款
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold tracking-tight text-[#111827]">
              ¥{account.balanceCny}
            </div>
            <div className="mt-2 flex gap-4 text-xs text-[#6b7280]">
              <span>
                累计充值：¥{(account.totalRechargedCents / 100).toFixed(2)}
              </span>
              <span>
                累计采购：¥{(account.totalSpentCents / 100).toFixed(2)}
              </span>
            </div>
            <p className="mt-4 rounded-2xl bg-[#f9fafb] p-3 text-xs leading-relaxed text-[#4b5563]">
              给客户发放的卡密自带{" "}
              <strong className="text-[#111827]">100% 无痕白标核销页 (/redeem)</strong>
              ：不显示任何上游店名、不显示零售价、无任何跳转主站入口，放心上架独角数卡。
            </p>
          </div>

          <div className="rounded-3xl border border-black/6 bg-white p-6 shadow-xs lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#0071e3]" />
                <h2 className="text-sm font-bold">在线秒充拿货余额（24h 自动入账）</h2>
              </div>
              <button
                type="button"
                onClick={() => void loadPortalData()}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#0071e3]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>刷新余额</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {["100", "300", "500", "1000", "3000"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTopupAmount(preset)}
                  className={`cursor-pointer rounded-xl border px-3.5 py-1.5 font-mono text-xs font-bold transition ${
                    topupAmount === preset
                      ? "border-[#0071e3] bg-blue-50 text-[#0071e3]"
                      : "border-[#e5e7eb] bg-[#f9fafb] text-[#374151]"
                  }`}
                >
                  ¥{preset}
                </button>
              ))}
              <input
                type="number"
                min={20}
                step="10"
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                placeholder="自定义金额 ≥20"
                className="w-32 rounded-xl border border-[#e5e7eb] bg-[#f9fafb] px-3 py-1.5 font-mono text-xs font-bold outline-none focus:border-[#0071e3]"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {epayChannels.includes("alipay") && (
                <button
                  type="button"
                  onClick={() => setTopupMethod("alipay")}
                  className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    topupMethod === "alipay"
                      ? "border-[#0071e3] bg-[#0071e3] text-white"
                      : "border-[#e5e7eb] bg-white text-[#374151]"
                  }`}
                >
                  支付宝扫码秒到
                </button>
              )}
              {epayChannels.includes("wxpay") && (
                <button
                  type="button"
                  onClick={() => setTopupMethod("wxpay")}
                  className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    topupMethod === "wxpay"
                      ? "border-[#0071e3] bg-[#0071e3] text-white"
                      : "border-[#e5e7eb] bg-white text-[#374151]"
                  }`}
                >
                  微信扫码
                </button>
              )}
              {cryptoReady && (
                <button
                  type="button"
                  onClick={() => setTopupMethod("crypto")}
                  className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    topupMethod === "crypto"
                      ? "border-[#0071e3] bg-[#0071e3] text-white"
                      : "border-[#e5e7eb] bg-white text-[#374151]"
                  }`}
                >
                  USDT / USDC (8 链自动入账)
                </button>
              )}

              <button
                type="button"
                disabled={creatingTopup}
                onClick={() => void handleCreateTopup()}
                className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#111827] px-4 py-2 text-xs font-bold text-white hover:bg-[#1f2937] disabled:opacity-50"
              >
                {creatingTopup ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5" />
                )}
                <span>立即充值 ¥{topupAmount || "0"}</span>
              </button>
            </div>

            {topupError && (
              <div className="mt-2.5 text-xs font-medium text-red-600">
                {topupError}
              </div>
            )}

            {topupOrder && (
              <div className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-3.5">
                {topupOrder.status === "succeeded" ? (
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <span>
                      充值单 {topupOrder.orderNo}（¥{topupOrder.amountCny}）已自动入账！
                    </span>
                  </div>
                ) : (
                  <>
                    {epayQrUrl && (
                      <div className="rounded-xl bg-white p-2 shadow-xs">
                        <QRCodeSVG value={epayQrUrl} size={108} />
                      </div>
                    )}
                    <div className="flex-1 space-y-1 text-xs">
                      <div className="font-bold text-[#111827]">
                        待支付充值单：{topupOrder.orderNo}（¥{topupOrder.amountCny.toFixed(2)}）
                      </div>
                      <div className="text-[#6b7280]">
                        付款完成后系统 3 秒自动到账，无需人工确认。
                      </div>
                      {epayPayLink && (
                        <a
                          href={epayPayLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block font-semibold text-[#0071e3] hover:underline"
                        >
                          手机端点击直接拉起支付 →
                        </a>
                      )}
                      {topupMethod === "crypto" && (
                        <a
                          href={`/pay/crypto?orderNo=${encodeURIComponent(
                            topupOrder.orderNo
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block font-semibold text-[#0071e3] hover:underline"
                        >
                          打开 8 链 USDT / USDC 收银台 →
                        </a>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "dujiao", label: "① 独角数卡 API 自动对接", icon: Code2 },
            { id: "batch", label: "② 在线批量提卡（导 TXT）", icon: ShoppingBag },
            { id: "catalog", label: "③ 批发供货价目表", icon: Layers },
            { id: "orders", label: `④ 提卡记录 (${orders.length})`, icon: KeyRound },
            { id: "ledger", label: "⑤ 资金流水", icon: Terminal },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setActiveTab(
                    t.id as "dujiao" | "batch" | "catalog" | "orders" | "ledger"
                  )
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[#0071e3] text-white shadow-xs"
                    : "bg-white text-[#4b5563] hover:bg-[#f3f4f6]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === "dujiao" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-3xl border border-black/6 bg-white p-6 shadow-xs">
              <div>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0071e3]">
                  方案 A · 新版 Dujiao-Next 原生免开发直连
                </span>
                <h3 className="mt-2 text-base font-bold">
                  你的 API 对接凭证（原生支持 Dujiao-Next 协议）
                </h3>
                <p className="mt-1 text-xs text-[#6b7280]">
                  如果你的网站是新版{" "}
                  <strong>Dujiao-Next</strong>，在你的后台「站点连接 / 上游对接」选择{" "}
                  <code>dujiao-next</code> 协议，粘贴以下 3 项即可一键测试连通、同步全部商品并全自动实时发卡：
                </p>
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl bg-[#f9fafb] p-3.5">
                  <div className="text-[11px] font-semibold text-[#6b7280]">
                    上游站点地址（Base URL，末尾不带斜杠）
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs font-bold text-[#111827]">
                      {siteOrigin}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText("origin", siteOrigin)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                    >
                      {copiedField === "origin" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>复制</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#f9fafb] p-3.5">
                  <div className="text-[11px] font-semibold text-[#6b7280]">
                    API Key (Dujiao-Next-Api-Key)
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs font-bold text-[#111827]">
                      {account.apiKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText("apikey", account.apiKey)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                    >
                      {copiedField === "apikey" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>复制</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#f9fafb] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#6b7280]">
                      API Secret（HMAC 签名密钥，请妥善保管）
                    </span>
                    <button
                      type="button"
                      disabled={loadingSecret}
                      onClick={() => void handleRotateSecret()}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>重置密钥</span>
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs font-bold text-[#111827]">
                      {showSecret && apiSecret
                        ? apiSecret
                        : "••••••••••••••••••••••••••••••••"}
                    </code>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={loadingSecret}
                        onClick={() => void handleRevealSecret()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                      >
                        {showSecret ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        <span>{showSecret ? "隐藏" : "查看"}</span>
                      </button>
                      {showSecret && apiSecret && (
                        <button
                          type="button"
                          onClick={() => copyText("apisecret", apiSecret)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                        >
                          {copiedField === "apisecret" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>复制</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <ol className="list-decimal space-y-1.5 rounded-2xl border border-[#e5e7eb] p-4 pl-7 text-xs text-[#4b5563]">
                <li>在你的 Dujiao-Next 后台打开「站点连接 / 上游管理」→ 新建连接。</li>
                <li>
                  协议选 <strong>Dujiao-Next</strong>，填入上方地址、API Key 与 API Secret，点击「测试连接」（实时显示你的当前余额）。
                </li>
                <li>
                  进入「上游商品同步」，勾选需要的套餐同步到本地并设置你的零售加价，买家在你站付款后将全自动秒扣余额并发放卡密+无痕核销链接！
                </li>
              </ol>
            </section>

            <section className="space-y-4 rounded-3xl border border-black/6 bg-white p-6 shadow-xs">
              <div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  方案 B · 经典版独角数卡（PHP dujiaoka）& 通用脚本对接
                </span>
                <h3 className="mt-2 text-base font-bold">
                  老版独角数卡怎么最快接上赚钱？
                </h3>
                <p className="mt-1 text-xs text-[#6b7280]">
                  老版 PHP 独角数卡（dujiaoka）原生没有上游拉货模块，给你准备了两种零门槛方式：
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs">
                <div className="font-bold text-emerald-950">
                  方式 1（零代码 1 分钟上架，最推荐）：批量提卡导入独角数卡
                </div>
                <p className="mt-1 text-emerald-800">
                  切换到上方「② 在线批量提卡」，选商品点生成，直接复制导出的「一行一卡（含卡密 + 无痕核销网址）」粘贴进你独角数卡后台「卡密管理 → 导入卡密」即可全自动售卖！
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("batch")}
                  className="mt-2.5 inline-flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>去在线批量提卡 →</span>
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#111827]">
                  方式 2（二开 / TG 机器人实时取卡 REST 接口）：
                </div>
                <pre className="overflow-x-auto rounded-2xl bg-[#111827] p-4 font-mono text-[11px] leading-relaxed text-emerald-300">
{`POST ${siteOrigin}/api/reseller/open
Headers:
  Content-Type: application/json
  X-Api-Key: ${account.apiKey}
  X-Api-Secret: <你的 API Secret>

// 1) 查询全部 SKU 与你的专属批发价
{"action": "products"}

// 2) 实时扣款拿卡（带 out_trade_no 幂等防重扣）
{
  "action": "purchase",
  "sku_id": ${skus[0]?.skuId ?? 10001},
  "quantity": 1,
  "out_trade_no": "DUJIAO_202612310001"
}`}
                </pre>
              </div>
            </section>
          </div>
        )}

        {activeTab === "batch" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="space-y-4 rounded-3xl border border-black/6 bg-white p-6 shadow-xs lg:col-span-5">
              <h3 className="text-base font-bold">
                在线扣余额批量提卡（独角数卡标准一行一卡）
              </h3>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#374151]">
                  选择要采购的商品与区服规格
                </label>
                <select
                  value={selectedSku?.skuId ?? ""}
                  onChange={(e) => setSelectedSkuId(Number(e.target.value))}
                  className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-[#0071e3]"
                >
                  {skus.map((s) => (
                    <option key={s.skuId} value={s.skuId}>
                      [{SERVICE_META[s.serviceCode]?.label}] {s.planName} (
                      {s.regionCode}区) — 拿货价 ¥{s.wholesalePriceText} (零售 ¥
                      {s.retailPriceText})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#374151]">
                  提卡数量（1 ~ 100 张）
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={buyQty}
                  onChange={(e) =>
                    setBuyQty(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] px-3.5 py-2.5 font-mono text-sm font-bold outline-none focus:border-[#0071e3]"
                />
              </div>

              {selectedSku && (
                <div className="rounded-2xl bg-[#f9fafb] p-4 text-xs">
                  <div className="flex justify-between py-1">
                    <span className="text-[#6b7280]">单张批发拿货价</span>
                    <span className="font-mono font-bold">
                      ¥{selectedSku.wholesalePriceText}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-[#6b7280]">建议零售参考价</span>
                    <span className="font-mono text-[#6b7280]">
                      ¥{selectedSku.retailPriceText}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-[#e5e7eb] pt-2 text-sm font-bold">
                    <span>本次扣款合计</span>
                    <span className="font-mono text-[#0071e3]">
                      ¥{(selectedSku.wholesalePriceCny * buyQty).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {buyError && (
                <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                  {buyError}
                </div>
              )}

              <button
                type="button"
                disabled={buying || !selectedSku}
                onClick={() => void handleBatchPurchase()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0071e3] py-3 text-sm font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                {buying && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>确认扣款并立即出卡</span>
              </button>
            </section>

            <section className="rounded-3xl border border-black/6 bg-white p-6 shadow-xs lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  导出结果（直接粘贴进独角数卡「卡密导入」）
                </h3>
                {latestBatch && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => copyText("batch", latestBatch.payloadText)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#0071e3] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      {copiedField === "batch" ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>一键复制全部</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBatchTxt(latestBatch)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#f3f4f6] px-3 py-1.5 text-xs font-bold text-[#374151]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>下载 .txt</span>
                    </button>
                  </div>
                )}
              </div>

              <textarea
                readOnly
                rows={12}
                value={
                  latestBatch
                    ? latestBatch.payloadText
                    : "左侧选择商品并点击出卡后，这里将按「一行一卡（卡密 + 无痕核销网址）」生成内容，可直接整段复制导入独角数卡。"
                }
                className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-4 font-mono text-xs leading-relaxed text-[#111827] outline-none"
              />
            </section>
          </div>
        )}

        {activeTab === "catalog" && (
          <section className="rounded-3xl border border-black/6 bg-white p-6 shadow-xs">
            <h3 className="mb-4 text-base font-bold">
              全部 SKU 实时供货价目表（含 Dujiao-Next / API 对接用 SKU ID）
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5e7eb] text-[#6b7280]">
                    <th className="py-2.5 pr-3">SKU ID</th>
                    <th className="py-2.5 pr-3">平台</th>
                    <th className="py-2.5 pr-3">套餐名称</th>
                    <th className="py-2.5 pr-3">区服</th>
                    <th className="py-2.5 pr-3">官方零售价</th>
                    <th className="py-2.5 pr-3">你的拿货价</th>
                    <th className="py-2.5">单张差价空间</th>
                  </tr>
                </thead>
                <tbody>
                  {skus.map((s) => (
                    <tr key={s.skuId} className="border-b border-[#f3f4f6]">
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#0071e3]">
                        {s.skuId}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {SERVICE_META[s.serviceCode]?.label}
                      </td>
                      <td className="py-2.5 pr-3 font-bold">{s.planName}</td>
                      <td className="py-2.5 pr-3">
                        {s.regionName} ({s.regionCode})
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#6b7280]">
                        ¥{s.retailPriceText}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-emerald-700">
                        ¥{s.wholesalePriceText}
                      </td>
                      <td className="py-2.5 font-mono text-[#111827]">
                        ¥{Math.max(0, s.retailPriceCny - s.wholesalePriceCny).toFixed(2)}+
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === "orders" && (
          <section className="space-y-3 rounded-3xl border border-black/6 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold">历史采购与 API 出卡记录</h3>
            {!orders.length ? (
              <div className="py-8 text-center text-xs text-[#6b7280]">
                暂无采购记录
              </div>
            ) : (
              orders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-mono font-bold">{o.orderNo}</span>
                      <span className="mx-2 text-[#9ca3af]">|</span>
                      <span className="font-bold">
                        {o.planName} ({o.paymentRegion}) × {o.quantity} 张
                      </span>
                      {o.downstreamOrderNo && (
                        <span className="ml-2 rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-[#0071e3]">
                          下游单号: {o.downstreamOrderNo}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#111827]">
                        -¥{o.totalPriceCny}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(`ord_${o.id}`, o.payloadText)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                      >
                        {copiedField === `ord_${o.id}` ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>复制卡密</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadBatchTxt(o)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-2xs"
                      >
                        <Download className="h-3 w-3" />
                        <span>TXT</span>
                      </button>
                    </div>
                  </div>
                  <pre className="mt-2.5 max-h-36 overflow-auto rounded-xl bg-white p-3 font-mono text-[11px] text-[#374151]">
                    {o.payloadText}
                  </pre>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === "ledger" && (
          <section className="rounded-3xl border border-black/6 bg-white p-6 shadow-xs">
            <h3 className="mb-4 text-base font-bold">钱包余额变动流水</h3>
            {!ledger.length ? (
              <div className="py-8 text-center text-xs text-[#6b7280]">
                暂无资金流水
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e5e7eb] text-[#6b7280]">
                      <th className="py-2 pr-3">时间</th>
                      <th className="py-2 pr-3">变动金额</th>
                      <th className="py-2 pr-3">变动后余额</th>
                      <th className="py-2 pr-3">关联单号</th>
                      <th className="py-2">说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((l) => (
                      <tr key={l.id} className="border-b border-[#f3f4f6]">
                        <td className="py-2.5 pr-3 text-[#6b7280]">{l.createdAt}</td>
                        <td
                          className={`py-2.5 pr-3 font-mono font-bold ${
                            l.deltaCents >= 0 ? "text-emerald-600" : "text-[#111827]"
                          }`}
                        >
                          {l.deltaCny}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">¥{l.balanceAfterCny}</td>
                        <td className="py-2.5 pr-3 font-mono text-[#6b7280]">
                          {l.refNo || "-"}
                        </td>
                        <td className="py-2.5">{l.note || l.type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
