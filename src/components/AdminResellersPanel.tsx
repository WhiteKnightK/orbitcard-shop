"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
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
  ConsoleSwitch,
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
import { generateDownstreamAiPrompt } from "@/components/ResellerAiPromptCard";
import { SERVICE_META } from "@/lib/catalog";
import { ServiceCode } from "@/types/subscription";

interface ResellerAccount {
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
  updatedAt: string;
}

interface WholesaleSkuView {
  skuId: number;
  productId: number;
  skuCode: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  billingCycle: string;
  regionCode: string;
  regionName: string;
  estimatedCostCny: number;
  retailPriceCny: number;
  wholesalePriceCny: number;
  estimatedProfitCny: number;
  overridePriceCny?: number;
  wholesalePriceText: string;
  retailPriceText: string;
}

interface WholesaleOrderItem {
  id: number;
  orderNo: string;
  username?: string;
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
  deltaCents: number;
  deltaCny: string;
  balanceAfterCny: string;
  refNo?: string;
  note?: string;
  createdAt: string;
}

interface AdminResellersOverview {
  config: {
    registrationEnabled: boolean;
    defaultDiscountPercent: number;
    minProfitFloorCny: number;
    wholesaleSkuOverrides: Record<string, number>;
  };
  fxRate: number;
  summary: {
    totalResellers: number;
    activeResellers: number;
    totalBalanceCny: string;
    totalRechargedCny: string;
    totalSpentCny: string;
    totalWholesaleOrders: number;
    totalCardsSold: number;
  };
  skus: WholesaleSkuView[];
  resellers: ResellerAccount[];
  recentOrders: WholesaleOrderItem[];
}

interface ResellerDetailPayload {
  account: ResellerAccount;
  orders: WholesaleOrderItem[];
  ledger: ResellerLedgerRow[];
  topups: Array<{
    orderNo: string;
    amountCny: string;
    status: string;
    createdAt: string;
    creditedAt?: string;
  }>;
}

// 【功能】企业级“代理供货与独角数卡上游中心”管理组件（微彩企业视觉 + 四大官方品牌分块控价矩阵）
export function AdminResellersPanel() {
  const [data, setData] = useState<AdminResellersOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("accounts");

  const [accountQuery, setAccountQuery] = useState("");
  const [accountStatusFilter, setAccountStatusFilter] = useState<
    "all" | "active" | "disabled"
  >("all");

  const [skuCategoryFilter, setSkuCategoryFilter] = useState<
    WholesaleCategoryKey | "all"
  >("all");
  const [skuQuery, setSkuQuery] = useState("");
  const [skuOverridesDraft, setSkuOverridesDraft] = useState<
    Record<string, string>
  >({});
  const [savingSkuPricing, setSavingSkuPricing] = useState(false);

  const [orderQuery, setOrderQuery] = useState("");
  const [inspectOrder, setInspectOrder] = useState<WholesaleOrderItem | null>(
    null
  );

  const [regEnabled, setRegEnabled] = useState(true);
  const [defaultDiscount, setDefaultDiscount] = useState("95");
  const [minFloor, setMinFloor] = useState("2");
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newDiscount, setNewDiscount] = useState("95");
  const [newInitBalance, setNewInitBalance] = useState("0");
  const [newWhitelist, setNewWhitelist] = useState("");
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    username: string;
    apiKey: string;
    apiSecret: string;
  } | null>(null);

  const [editTarget, setEditTarget] = useState<ResellerAccount | null>(null);
  const [editDiscount, setEditDiscount] = useState("");
  const [editDeltaCny, setEditDeltaCny] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editWhitelist, setEditWhitelist] = useState("");
  const [editNewPassword, setEditNewPassword] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<ResellerDetailPayload | null>(
    null
  );

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const syncFromPayload = useCallback((json: AdminResellersOverview) => {
    setData(json);
    setRegEnabled(json.config.registrationEnabled);
    setDefaultDiscount(String(json.config.defaultDiscountPercent));
    setMinFloor(String(json.config.minProfitFloorCny));
    const nextDraft: Record<string, string> = {};
    for (const [k, v] of Object.entries(json.config.wholesaleSkuOverrides || {})) {
      nextDraft[k] = String(v);
    }
    setSkuOverridesDraft(nextDraft);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/resellers", { cache: "no-store" });
      if (!res.ok) {
        toast.error("加载分销供货数据失败");
        return;
      }
      const json = (await res.json()) as AdminResellersOverview;
      syncFromPayload(json);
    } finally {
      setLoading(false);
    }
  }, [syncFromPayload]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyToClipboard = (key: string, value: string, tip = "已复制到剪贴板") => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    toast.success(tip);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const filteredResellers = useMemo(() => {
    const list = data?.resellers ?? [];
    const q = accountQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (accountStatusFilter !== "all" && item.status !== accountStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.username.toLowerCase().includes(q) ||
        item.apiKey.toLowerCase().includes(q) ||
        item.contact.toLowerCase().includes(q) ||
        item.displayName.toLowerCase().includes(q)
      );
    });
  }, [data, accountQuery, accountStatusFilter]);

  const filteredSkus = useMemo(() => {
    const list = data?.skus ?? [];
    const q = skuQuery.trim().toLowerCase();
    return list.filter((s) => {
      const catKey = resolveWholesaleCategoryKey(s.serviceCode, s.planType);
      if (skuCategoryFilter !== "all" && catKey !== skuCategoryFilter) {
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
  }, [data, skuCategoryFilter, skuQuery]);

  const groupedPricingBlocks = useMemo(
    () => groupSkusIntoCategoryBlocks(filteredSkus),
    [filteredSkus]
  );

  const categorySkuCounts = useMemo(() => {
    const counts: Record<string, number> = { all: data?.skus.length ?? 0 };
    for (const c of WHOLESALE_CATEGORIES) counts[c.key] = 0;
    for (const s of data?.skus ?? []) {
      const k = resolveWholesaleCategoryKey(s.serviceCode, s.planType);
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [data]);

  const activeOverrideCount = useMemo(
    () =>
      Object.values(skuOverridesDraft).filter((v) => Boolean((v || "").trim()))
        .length,
    [skuOverridesDraft]
  );

  const filteredOrders = useMemo(() => {
    const list = data?.recentOrders ?? [];
    const q = orderQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(q) ||
        (o.username || "").toLowerCase().includes(q) ||
        (o.downstreamOrderNo || "").toLowerCase().includes(q) ||
        o.planName.toLowerCase().includes(q)
    );
  }, [data, orderQuery]);

  const handleCreateReseller = async () => {
    if (!newUsername.trim() || newPassword.length < 8) {
      toast.error("请填写合法账号并设置至少 8 位密码");
      return;
    }
    setCreatingAccount(true);
    try {
      const res = await fetch("/api/admin/resellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_reseller",
          username: newUsername.trim(),
          password: newPassword,
          contact: newContact.trim(),
          discountPercent: Number(newDiscount),
          initialBalanceCny: Number(newInitBalance || "0"),
          ipWhitelist: newWhitelist.trim(),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        account?: ResellerAccount;
        apiSecret?: string;
        overview?: AdminResellersOverview;
      };
      if (!res.ok || !json.account) {
        toast.error(json.error || "创建分销商失败");
        return;
      }
      if (json.overview) syncFromPayload(json.overview);
      setCreateOpen(false);
      setCreatedCredentials({
        username: json.account.username,
        apiKey: json.account.apiKey,
        apiSecret: json.apiSecret || "",
      });
      setNewUsername("");
      setNewPassword("");
      setNewContact("");
      setNewInitBalance("0");
      setNewWhitelist("");
      toast.success(`分销商 ${json.account.username} 开通成功`);
    } finally {
      setCreatingAccount(false);
    }
  };

  const openEditModal = (r: ResellerAccount) => {
    setEditTarget(r);
    setEditDiscount(String(r.discountPercent));
    setEditDeltaCny("");
    setEditNote("");
    setEditContact(r.contact);
    setEditWhitelist(r.ipWhitelist);
    setEditNewPassword("");
  };

  const handleSaveEditReseller = async () => {
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      const res = await fetch("/api/admin/resellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_reseller",
          resellerId: editTarget.id,
          discountPercent: Number(editDiscount),
          adjustBalanceCny: editDeltaCny.trim() ? Number(editDeltaCny) : undefined,
          note: editNote.trim() || undefined,
          contact: editContact,
          ipWhitelist: editWhitelist,
          newPassword: editNewPassword.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        overview?: AdminResellersOverview;
      };
      if (!res.ok) {
        toast.error(json.error || "保存失败");
        return;
      }
      if (json.overview) syncFromPayload(json.overview);
      toast.success(`分销商 ${editTarget.username} 配置已更新`);
      setEditTarget(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleResellerStatus = async (
    r: ResellerAccount,
    nextActive: boolean
  ) => {
    const res = await fetch("/api/admin/resellers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_reseller",
        resellerId: r.id,
        status: nextActive ? "active" : "disabled",
      }),
    });
    const json = (await res.json()) as {
      error?: string;
      overview?: AdminResellersOverview;
    };
    if (!res.ok) {
      toast.error(json.error || "切换状态失败");
      return;
    }
    if (json.overview) syncFromPayload(json.overview);
    toast.success(
      `${r.username} 已${nextActive ? "恢复正常供货" : "暂停 API 与提卡权限"}`
    );
  };

  const handleRotateSecretAdmin = async (r: ResellerAccount) => {
    const res = await fetch("/api/admin/resellers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rotate_reseller_secret",
        resellerId: r.id,
      }),
    });
    const json = (await res.json()) as {
      error?: string;
      apiKey?: string;
      apiSecret?: string;
    };
    if (!res.ok || !json.apiSecret) {
      toast.error(json.error || "重置密钥失败");
      return;
    }
    setCreatedCredentials({
      username: r.username,
      apiKey: json.apiKey || r.apiKey,
      apiSecret: json.apiSecret,
    });
    toast.success(`已重置 ${r.username} 的 API Secret`);
  };

  const openDetailModal = async (r: ResellerAccount) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await fetch(`/api/admin/resellers?resellerId=${r.id}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        toast.error("读取代理档案失败");
        return;
      }
      const json = (await res.json()) as ResellerDetailPayload;
      setDetailData(json);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      const res = await fetch("/api/admin/resellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_config",
          registrationEnabled: regEnabled,
          defaultDiscountPercent: Number(defaultDiscount),
          minProfitFloorCny: Number(minFloor),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        overview?: AdminResellersOverview;
      };
      if (!res.ok) {
        toast.error(json.error || "保存策略失败");
        return;
      }
      if (json.overview) syncFromPayload(json.overview);
      toast.success("全局供货策略已保存生效");
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveSkuOverrides = async () => {
    if (!data) return;
    setSavingSkuPricing(true);
    try {
      const patch: Record<string, number | null> = {};
      for (const s of data.skus) {
        const key = String(s.skuId);
        const raw = (skuOverridesDraft[key] ?? "").trim();
        if (!raw) {
          patch[key] = null;
        } else {
          const n = Number(raw);
          if (Number.isFinite(n) && n > 0) {
            patch[key] = Number(n.toFixed(2));
          }
        }
      }
      const res = await fetch("/api/admin/resellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_config",
          skuPricePatch: patch,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        overview?: AdminResellersOverview;
      };
      if (!res.ok) {
        toast.error(json.error || "保存单品控价失败");
        return;
      }
      if (json.overview) syncFromPayload(json.overview);
      toast.success("品牌分类批发控价已保存并实时同步下游接口");
    } finally {
      setSavingSkuPricing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ConsoleKpiCard
          accent="blue"
          label="合作分销商 (活跃 / 总计)"
          value={`${data?.summary.activeResellers ?? 0} / ${
            data?.summary.totalResellers ?? 0
          }`}
          hint={
            regEnabled
              ? "代理门户 /reseller 已开放自助注册"
              : "当前仅限管理员手动开户"
          }
          icon={<Users className="h-4 w-4" />}
        />
        <ConsoleKpiCard
          accent="indigo"
          label="代理预存可用资金池"
          value={`¥${data?.summary.totalBalanceCny ?? "0.00"}`}
          hint={`历史累计预充入账 ¥${data?.summary.totalRechargedCny ?? "0.00"}`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <ConsoleKpiCard
          accent="emerald"
          label="累计批发供货成交"
          value={`¥${data?.summary.totalSpentCny ?? "0.00"}`}
          valueClassName="text-emerald-700"
          hint={`共 ${data?.summary.totalWholesaleOrders ?? 0} 笔采购单 · 出卡 ${
            data?.summary.totalCardsSold ?? 0
          } 张`}
          icon={<Layers className="h-4 w-4" />}
        />
        <ConsoleKpiCard
          accent="amber"
          label="防亏本保护与协议状态"
          value={`+¥${data?.config.minProfitFloorCny.toFixed(2) ?? "2.00"} 保底`}
          hint={`默认 ${
            data?.config.defaultDiscountPercent ?? 95
          }% 折扣 · Dujiao-Next 协议在线`}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      <ConsoleTabs value={activeTab} onValueChange={setActiveTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ConsoleTabsList>
            <ConsoleTabsTrigger value="accounts">
              <Users className="h-3.5 w-3.5" />
              <span>分销商管理 ({data?.resellers.length ?? 0})</span>
            </ConsoleTabsTrigger>
            <ConsoleTabsTrigger value="pricing">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>品牌分类控价矩阵 ({data?.skus.length ?? 0})</span>
            </ConsoleTabsTrigger>
            <ConsoleTabsTrigger value="orders">
              <KeyRound className="h-3.5 w-3.5" />
              <span>下游提卡流水 ({data?.recentOrders.length ?? 0})</span>
            </ConsoleTabsTrigger>
            <ConsoleTabsTrigger value="policy">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>全局规则与接口文档</span>
            </ConsoleTabsTrigger>
          </ConsoleTabsList>

          <div className="flex flex-wrap items-center gap-2">
            <a href="/reseller" target="_blank" rel="noreferrer">
              <ConsoleButton tone="outline" scale="sm">
                <span>代理自助门户</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </ConsoleButton>
            </a>
            <a href="/redeem" target="_blank" rel="noreferrer">
              <ConsoleButton tone="outline" scale="sm">
                <span>无痕白标核销页</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </ConsoleButton>
            </a>
            <ConsoleButton
              tone="outline"
              scale="sm"
              onClick={() => void loadOverview()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </ConsoleButton>
            <ConsoleButton
              tone="primary"
              scale="sm"
              onClick={() => {
                setNewDiscount(String(data?.config.defaultDiscountPercent ?? 95));
                setCreateOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>手动开通代理商</span>
            </ConsoleButton>
          </div>
        </div>

        <ConsoleTabsContent value="accounts">
          <ConsoleCard>
            <ConsoleCardHeader
              title="分销商商户列表"
              description="管理全部下游独角数卡商户账号、预存钱包余额、专属批发折扣、服务器严格闭锁 IP 白名单与启停权限"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-56">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <ConsoleInput
                      value={accountQuery}
                      onChange={(e) => setAccountQuery(e.target.value)}
                      placeholder="搜账号 / API Key / 联系方式"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <ConsoleSelect
                    value={accountStatusFilter}
                    onChange={(e) =>
                      setAccountStatusFilter(
                        e.target.value as "all" | "active" | "disabled"
                      )
                    }
                    className="h-8 w-28 text-xs"
                  >
                    <option value="all">全部状态</option>
                    <option value="active">正常供货</option>
                    <option value="disabled">已停用</option>
                  </ConsoleSelect>
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">代理账号 / 联系方式</th>
                    <th className="px-4 py-3">API Key & 白名单</th>
                    <th className="px-4 py-3">拿货折扣</th>
                    <th className="px-4 py-3 text-right">可用余额</th>
                    <th className="px-4 py-3 text-right">累计充值 / 消耗</th>
                    <th className="px-4 py-3 text-center">供货状态</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredResellers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        暂无匹配的分销商账号。可直接点击右上角「手动开通代理商」，或将{" "}
                        <code className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-indigo-700">
                          /reseller
                        </code>{" "}
                        发给下游自助注册充值。
                      </td>
                    </tr>
                  ) : (
                    filteredResellers.map((r) => (
                      <tr
                        key={r.id}
                        className="transition-colors hover:bg-indigo-50/30"
                      >
                        <td className="px-4 py-3 font-mono text-slate-500">
                          #{r.id}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {r.username}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {r.contact || "未留联系方式"} · {r.createdAt.slice(0, 10)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                              {r.apiKey.slice(0, 14)}...
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(
                                  `ak_${r.id}`,
                                  r.apiKey,
                                  "已复制 API Key"
                                )
                              }
                              className="cursor-pointer text-slate-400 hover:text-indigo-600"
                            >
                              {copiedKey === `ak_${r.id}` ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {r.ipWhitelist
                              ? `白名单: ${r.ipWhitelist}`
                              : "不限调用服务器 IP"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <ConsoleBadge tone="indigo">
                            {r.discountPercent}% 折扣
                          </ConsoleBadge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                          ¥{r.balanceCny}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          <div>+¥{(r.totalRechargedCents / 100).toFixed(2)}</div>
                          <div className="text-[11px] text-emerald-700">
                            消耗 ¥{(r.totalSpentCents / 100).toFixed(2)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex items-center gap-2">
                            <ConsoleSwitch
                              checked={r.status === "active"}
                              onCheckedChange={(next) =>
                                void handleToggleResellerStatus(r, next)
                              }
                            />
                            <ConsoleBadge
                              tone={r.status === "active" ? "success" : "danger"}
                            >
                              {r.status === "active" ? "正常" : "停用"}
                            </ConsoleBadge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <ConsoleButton
                              tone="outline"
                              scale="xs"
                              onClick={() => openEditModal(r)}
                            >
                              <Settings2 className="h-3 w-3" />
                              <span>调账 / 编辑</span>
                            </ConsoleButton>
                            <ConsoleButton
                              tone="outline"
                              scale="xs"
                              onClick={() => void openDetailModal(r)}
                            >
                              <Eye className="h-3 w-3" />
                              <span>账单档案</span>
                            </ConsoleButton>
                            <ConsoleButton
                              tone="ghost"
                              scale="xs"
                              onClick={() => void handleRotateSecretAdmin(r)}
                              title="强制重置该代理的 API Secret"
                            >
                              <RotateCcw className="h-3 w-3 text-red-600" />
                            </ConsoleButton>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </ConsoleCard>
        </ConsoleTabsContent>

        <ConsoleTabsContent value="pricing">
          <div className="space-y-5">
            <ConsoleCard className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSkuCategoryFilter("all")}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                      skuCategoryFilter === "all"
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <Layers className="h-4 w-4 text-indigo-600" />
                    <span>全部四大品类</span>
                    <span className="rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200/80">
                      {categorySkuCounts.all ?? 0}
                    </span>
                  </button>

                  {WHOLESALE_CATEGORIES.map((cat) => {
                    const active = skuCategoryFilter === cat.key;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setSkuCategoryFilter(cat.key)}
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

                <div className="flex flex-wrap items-center gap-2">
                  {activeOverrideCount > 0 && (
                    <ConsoleBadge tone="indigo">
                      已单独锁价 {activeOverrideCount} 个 SKU
                    </ConsoleBadge>
                  )}
                  <div className="relative w-48">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <ConsoleInput
                      value={skuQuery}
                      onChange={(e) => setSkuQuery(e.target.value)}
                      placeholder="搜套餐 / 区服 / SKU ID"
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <ConsoleButton
                    tone="primary"
                    scale="sm"
                    disabled={savingSkuPricing}
                    onClick={() => void handleSaveSkuOverrides()}
                  >
                    {savingSkuPricing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>保存全部控价</span>
                  </ConsoleButton>
                </div>
              </div>
              <div className="mt-2.5 text-[11px] text-slate-500">
                记账汇率{" "}
                <strong className="font-mono text-slate-700">
                  {data?.fxRate ?? 6.63}
                </strong>{" "}
                · 未填独立锁价的商品自动按「零售价 × 代理折扣」计算，且全部规格均受「实时美元成本 + 保底毛利 ¥
                {data?.config.minProfitFloorCny.toFixed(2) ?? "2.00"}」硬托底保护。
              </div>
            </ConsoleCard>

            {groupedPricingBlocks.length === 0 ? (
              <ConsoleCard className="p-12 text-center text-xs text-slate-500">
                没有找到匹配的商品规格
              </ConsoleCard>
            ) : (
              groupedPricingBlocks.map((block) => (
                <div key={block.meta.key} className="space-y-3">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 ${block.meta.headerBgClass}`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        style={{ background: block.meta.iconBgStyle }}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs ring-1 ring-black/10"
                      >
                        <img
                          src={block.meta.logoSrc}
                          alt={block.meta.vendor}
                          className="h-5.5 w-5.5 select-none"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {block.meta.title}
                          </h3>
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
                  </div>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    {block.products.map((prod) => (
                      <ConsoleCard
                        key={prod.productId}
                        className={`overflow-hidden transition ${block.meta.borderAccentClass}`}
                      >
                        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-3">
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
                                商品 ID #{prod.productId} · 代码 {prod.planType}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">
                              最低供货价
                            </div>
                            <div
                              className={`font-mono text-base font-bold ${block.meta.priceTextClass}`}
                            >
                              ¥{prod.minWholesaleCny.toFixed(2)}
                            </div>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {prod.skus.map((s) => {
                            const key = String(s.skuId);
                            const hasOverride = Boolean(
                              (skuOverridesDraft[key] ?? "").trim()
                            );
                            const regMeta = getRegionDisplayMeta(s.regionCode);
                            return (
                              <div
                                key={s.skuId}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50/80"
                              >
                                <div className="min-w-[140px]">
                                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                                    <span>{regMeta.flag}</span>
                                    <span>{regMeta.cnName}</span>
                                    <span className="font-mono text-[11px] text-slate-400">
                                      ({s.regionCode})
                                    </span>
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-400">
                                    SKU #{s.skuId}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-4 font-mono">
                                  <div className="text-right">
                                    <div className="text-[10px] text-slate-400">
                                      成本 / 零售
                                    </div>
                                    <div className="text-slate-600">
                                      {s.estimatedCostCny > 0
                                        ? `¥${s.estimatedCostCny.toFixed(2)}`
                                        : "-"}{" "}
                                      / ¥{s.retailPriceText}
                                    </div>
                                  </div>

                                  <div className="text-right">
                                    <div className="text-[10px] text-slate-400">
                                      生效批发 / 净利
                                    </div>
                                    <div>
                                      <strong className="text-slate-900">
                                        ¥{s.wholesalePriceText}
                                      </strong>{" "}
                                      <span className="font-semibold text-emerald-600">
                                        (+¥{s.estimatedProfitCny.toFixed(2)})
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <ConsoleInput
                                      type="number"
                                      step="0.1"
                                      min={0}
                                      value={skuOverridesDraft[key] ?? ""}
                                      onChange={(e) =>
                                        setSkuOverridesDraft((prev) => ({
                                          ...prev,
                                          [key]: e.target.value,
                                        }))
                                      }
                                      placeholder={`默认 ¥${s.wholesalePriceText}`}
                                      className={`h-7 w-28 font-mono text-xs ${
                                        hasOverride
                                          ? "border-indigo-400 bg-indigo-50/50 font-semibold text-indigo-800"
                                          : ""
                                      }`}
                                    />
                                    {hasOverride && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSkuOverridesDraft((prev) => ({
                                            ...prev,
                                            [key]: "",
                                          }))
                                        }
                                        className="cursor-pointer text-[11px] text-slate-400 hover:text-indigo-700"
                                      >
                                        重置
                                      </button>
                                    )}
                                  </div>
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
        </ConsoleTabsContent>

        <ConsoleTabsContent value="orders">
          <ConsoleCard>
            <ConsoleCardHeader
              title="下游独角数卡 & 批量提卡订单流水"
              description="实时记录所有 API 自动采购单与代理商网页批量提卡单，点击「查看卡密」可核查发出的全部卡密"
              action={
                <div className="relative w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <ConsoleInput
                    value={orderQuery}
                    onChange={(e) => setOrderQuery(e.target.value)}
                    placeholder="搜批发单号 / 代理 / 下游单号"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 font-medium text-slate-500">
                    <th className="px-4 py-3">批发单号</th>
                    <th className="px-4 py-3">代理商</th>
                    <th className="px-4 py-3">品牌商品与区服</th>
                    <th className="px-4 py-3 text-right">单价 × 数量</th>
                    <th className="px-4 py-3 text-right">扣款金额</th>
                    <th className="px-4 py-3">下游关联单号</th>
                    <th className="px-4 py-3">成交时间</th>
                    <th className="px-4 py-3 text-right">交付内容</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        暂无批发采购订单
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
                          <td className="px-4 py-3 font-medium text-indigo-700">
                            {o.username}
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
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                            ¥{o.unitPriceCny} × {o.quantity}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                            ¥{o.totalPriceCny}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500">
                            {o.downstreamOrderNo || "控制台手动提卡"}
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {o.createdAt}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <ConsoleButton
                              tone="outline"
                              scale="xs"
                              onClick={() => setInspectOrder(o)}
                            >
                              <Eye className="h-3 w-3" />
                              <span>查看卡密 ({o.cards.length})</span>
                            </ConsoleButton>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </ConsoleCard>
        </ConsoleTabsContent>

        <ConsoleTabsContent value="policy">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <ConsoleCard className="lg:col-span-7">
              <ConsoleCardHeader
                title="全局分销开户与防亏本底线设置"
                description="所有 API 下单与网页提卡均强制经过实时成本核算、同源防伪、防重放与整数分原子扣款，杜绝并发透支与汇率倒挂亏钱"
              />
              <ConsoleCardBody className="space-y-5">
                <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      允许代理商在 /reseller 自助注册开户
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      关闭后外部人员无法自行注册，仅可由你在后台点击「手动开通代理商」创建账号
                    </div>
                  </div>
                  <ConsoleSwitch
                    checked={regEnabled}
                    onCheckedChange={setRegEnabled}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      新注册代理默认折扣率 (%)
                    </label>
                    <ConsoleInput
                      type="number"
                      min={50}
                      max={100}
                      step="0.5"
                      value={defaultDiscount}
                      onChange={(e) => setDefaultDiscount(e.target.value)}
                    />
                    <p className="text-[11px] text-slate-500">
                      填 95 代表按本店零售价的 95% 计算基础批发价
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      单张卡密最低保底净利 (¥ 人民币)
                    </label>
                    <ConsoleInput
                      type="number"
                      min={0}
                      max={200}
                      step="0.5"
                      value={minFloor}
                      onChange={(e) => setMinFloor(e.target.value)}
                    />
                    <p className="text-[11px] text-slate-500">
                      批发价绝不会低于「上游实时美元成本 + 通道损耗 + 保底净利」
                    </p>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <ConsoleButton
                    tone="primary"
                    disabled={savingPolicy}
                    onClick={() => void handleSavePolicy()}
                  >
                    {savingPolicy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>保存全局供货策略</span>
                  </ConsoleButton>
                </div>
              </ConsoleCardBody>
            </ConsoleCard>

            <ConsoleCard className="lg:col-span-5">
              <ConsoleCardHeader
                title="已开放的标准上游协议端点"
                description="同时兼容新版 Dujiao-Next 官方协议与老版 PHP 独角数卡"
              />
              <ConsoleCardBody className="space-y-2.5 text-xs">
                {[
                  ["POST", "/api/v1/upstream/ping", "Dujiao-Next 连通性与余额校验"],
                  ["GET", "/api/v1/upstream/categories", "同步商品分类目录"],
                  ["GET", "/api/v1/upstream/products", "同步全量商品、官方Logo与SKU"],
                  ["POST", "/api/v1/upstream/orders", "防重放幂等扣余额 + 签名回调"],
                  ["GET", "/api/v1/upstream/orders/:id", "采购单状态与卡密回查"],
                  ["POST", "/api/reseller/open", "老版独角数卡 / 脚本极简 JSON 取卡"],
                ].map(([m, path, desc]) => (
                  <div
                    key={path}
                    className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <ConsoleBadge tone={m === "POST" ? "dark" : "info"}>
                        {m}
                      </ConsoleBadge>
                      <code className="font-mono text-[11px] font-semibold text-slate-900">
                        {path}
                      </code>
                    </div>
                    <span className="text-[11px] text-slate-500">{desc}</span>
                  </div>
                ))}
              </ConsoleCardBody>
            </ConsoleCard>
          </div>
        </ConsoleTabsContent>
      </ConsoleTabs>

      <ConsoleModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="手动开通分销商 / 代理账号"
        description="创建后系统将自动分配该代理专属的 Dujiao-Next API Key 与 HMAC 签名密钥"
        footer={
          <>
            <ConsoleButton tone="outline" onClick={() => setCreateOpen(false)}>
              取消
            </ConsoleButton>
            <ConsoleButton
              tone="primary"
              disabled={creatingAccount}
              onClick={() => void handleCreateReseller()}
            >
              {creatingAccount && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>确认开通账号</span>
            </ConsoleButton>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                登录账号 (3~48位字母/数字/邮箱)
              </label>
              <ConsoleInput
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="如 dujiao_vip01"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                初始登录密码 (至少 8 位)
              </label>
              <ConsoleInput
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="设置至少 8 位密码"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                专属拿货折扣 (%)
              </label>
              <ConsoleInput
                type="number"
                min={50}
                max={100}
                step="0.5"
                value={newDiscount}
                onChange={(e) => setNewDiscount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                初始预存余额加款 (¥)
              </label>
              <ConsoleInput
                type="number"
                min={0}
                step="0.01"
                value={newInitBalance}
                onChange={(e) => setNewInitBalance(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">
              备注 / 联系方式 (选填)
            </label>
            <ConsoleInput
              value={newContact}
              onChange={(e) => setNewContact(e.target.value)}
              placeholder="如 TG @xxx / 某发卡网站长"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">
              API 服务器 IP 白名单 (选填，留空不限制，配置后严格闭锁拦截非白名单 IP)
            </label>
            <ConsoleInput
              value={newWhitelist}
              onChange={(e) => setNewWhitelist(e.target.value)}
              placeholder="例如 203.0.113.10, 198.51.100.22"
            />
          </div>
        </div>
      </ConsoleModal>

      <ConsoleModal
        open={Boolean(createdCredentials)}
        onOpenChange={(open) => {
          if (!open) setCreatedCredentials(null);
        }}
        title="代理商 API 凭证已生成"
        description="API Secret 已使用 AES-256-GCM 加密存储，可一键复制整段对接信息发给下游站长"
        footer={
          <>
            {createdCredentials && (
              <>
                <ConsoleButton
                  tone="secondary"
                  onClick={() => {
                    const origin =
                      typeof window !== "undefined" ? window.location.origin : "";
                    const aiPrompt = generateDownstreamAiPrompt({
                      scenario: "universal_json",
                      siteOrigin: origin,
                      apiKey: createdCredentials.apiKey,
                      apiSecret: createdCredentials.apiSecret,
                      embedRealSecret: false,
                      skus: data?.skus ?? [],
                    });
                    const fullPack = [
                      `【代理商控制台与接口凭证】`,
                      `分销控制台（登录查单/充值/复制各平台 AI 提示词）：${origin}/reseller`,
                      `代理账号：${createdCredentials.username}`,
                      `Dujiao-Next 上游地址：${origin}`,
                      `API Key：${createdCredentials.apiKey}`,
                      `API Secret：${createdCredentials.apiSecret}`,
                      ``,
                      `--- 以下整段可直接复制粘给您的 Cursor / Claude Code / ChatGPT 自动完成对接 ---`,
                      aiPrompt,
                    ].join("\n");
                    copyToClipboard(
                      "cred_ai_pack",
                      fullPack,
                      "已复制「凭证 + AI 自动对接提示词」完整开户包"
                    );
                  }}
                >
                  <Copy className="h-4 w-4" />
                  <span>复制凭证 + AI 对接提示词</span>
                </ConsoleButton>
                <ConsoleButton
                  tone="primary"
                  onClick={() => {
                    const origin =
                      typeof window !== "undefined" ? window.location.origin : "";
                    const bundle = [
                      `分销后台登录地址：${origin}/reseller`,
                      `代理账号：${createdCredentials.username}`,
                      `Dujiao-Next 上游地址：${origin}`,
                      `API Key：${createdCredentials.apiKey}`,
                      `API Secret：${createdCredentials.apiSecret}`,
                    ].join("\n");
                    copyToClipboard("cred_bundle", bundle, "已复制完整对接凭证");
                  }}
                >
                  <Copy className="h-4 w-4" />
                  <span>仅复制凭证</span>
                </ConsoleButton>
              </>
            )}
            <ConsoleButton
              tone="outline"
              onClick={() => setCreatedCredentials(null)}
            >
              关闭
            </ConsoleButton>
          </>
        }
      >
        {createdCredentials && (
          <div className="space-y-3 text-xs">
            <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 font-mono">
              <div>
                <span className="text-slate-500">账号：</span>
                <strong className="text-slate-900">
                  {createdCredentials.username}
                </strong>
              </div>
              <div className="break-all">
                <span className="text-slate-500">API Key：</span>
                <strong className="text-slate-900">
                  {createdCredentials.apiKey}
                </strong>
              </div>
              <div className="break-all">
                <span className="text-slate-500">API Secret：</span>
                <strong className="text-indigo-700">
                  {createdCredentials.apiSecret}
                </strong>
              </div>
            </div>
          </div>
        )}
      </ConsoleModal>

      <ConsoleModal
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
        title={editTarget ? `调账与编辑代理商：${editTarget.username}` : ""}
        description={
          editTarget
            ? `当前可用余额 ¥${editTarget.balanceCny} · 累计消耗 ¥${(
                editTarget.totalSpentCents / 100
              ).toFixed(2)}`
            : ""
        }
        footer={
          <>
            <ConsoleButton tone="outline" onClick={() => setEditTarget(null)}>
              取消
            </ConsoleButton>
            <ConsoleButton
              tone="primary"
              disabled={savingEdit}
              onClick={() => void handleSaveEditReseller()}
            >
              {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>保存更改</span>
            </ConsoleButton>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                余额增减调账 (¥，正数加款 / 负数扣款)
              </label>
              <ConsoleInput
                type="number"
                step="0.01"
                value={editDeltaCny}
                onChange={(e) => setEditDeltaCny(e.target.value)}
                placeholder="如 500 或 -100，不调账留空"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                调账备注说明
              </label>
              <ConsoleInput
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="如 线下 USDT 转账加款"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                专属拿货折扣 (%)
              </label>
              <ConsoleInput
                type="number"
                min={50}
                max={100}
                step="0.5"
                value={editDiscount}
                onChange={(e) => setEditDiscount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                重置登录密码 (重置后旧会话自动吊销)
              </label>
              <ConsoleInput
                type="text"
                value={editNewPassword}
                onChange={(e) => setEditNewPassword(e.target.value)}
                placeholder="输入至少 8 位新密码"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">联系方式备注</label>
            <ConsoleInput
              value={editContact}
              onChange={(e) => setEditContact(e.target.value)}
              placeholder="Telegram / QQ / 微信"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">
              API 调用服务器 IP 白名单 (留空不限制)
            </label>
            <ConsoleInput
              value={editWhitelist}
              onChange={(e) => setEditWhitelist(e.target.value)}
              placeholder="多个 IP 用英文逗号分隔"
            />
          </div>
        </div>
      </ConsoleModal>

      <ConsoleModal
        open={detailOpen}
        onOpenChange={setDetailOpen}
        maxWidthClass="max-w-3xl"
        title={
          detailData
            ? `代理商完整财务与提卡档案：${detailData.account.username}`
            : "正在读取代理商档案..."
        }
        description={
          detailData
            ? `当前余额 ¥${detailData.account.balanceCny} ｜ 累计充值 ¥${(
                detailData.account.totalRechargedCents / 100
              ).toFixed(2)} ｜ 累计采购 ¥${(
                detailData.account.totalSpentCents / 100
              ).toFixed(2)}`
            : ""
        }
        footer={
          <ConsoleButton tone="outline" onClick={() => setDetailOpen(false)}>
            关闭
          </ConsoleButton>
        }
      >
        {detailLoading || !detailData ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            正在读取流水明细...
          </div>
        ) : (
          <ConsoleTabs defaultValue="ledger">
            <ConsoleTabsList>
              <ConsoleTabsTrigger value="ledger">
                资金变动账单 ({detailData.ledger.length})
              </ConsoleTabsTrigger>
              <ConsoleTabsTrigger value="topups">
                在线充值单 ({detailData.topups.length})
              </ConsoleTabsTrigger>
              <ConsoleTabsTrigger value="orders">
                采购提卡单 ({detailData.orders.length})
              </ConsoleTabsTrigger>
            </ConsoleTabsList>

            <ConsoleTabsContent value="ledger">
              <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">时间</th>
                      <th className="px-3 py-2 text-right">变动金额</th>
                      <th className="px-3 py-2 text-right">结余</th>
                      <th className="px-3 py-2">关联单号</th>
                      <th className="px-3 py-2">说明</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailData.ledger.map((l) => (
                      <tr key={l.id}>
                        <td className="px-3 py-2 text-slate-500">
                          {l.createdAt}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            l.deltaCents >= 0
                              ? "text-emerald-700"
                              : "text-slate-900"
                          }`}
                        >
                          {l.deltaCny}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          ¥{l.balanceAfterCny}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {l.refNo || "-"}
                        </td>
                        <td className="px-3 py-2">{l.note || l.type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ConsoleTabsContent>

            <ConsoleTabsContent value="topups">
              <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">充值单号</th>
                      <th className="px-3 py-2 text-right">金额</th>
                      <th className="px-3 py-2">状态</th>
                      <th className="px-3 py-2">创建时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailData.topups.map((t) => (
                      <tr key={t.orderNo}>
                        <td className="px-3 py-2 font-mono">{t.orderNo}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          ¥{t.amountCny}
                        </td>
                        <td className="px-3 py-2">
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
                        <td className="px-3 py-2 text-slate-500">
                          {t.createdAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ConsoleTabsContent>

            <ConsoleTabsContent value="orders">
              <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">批发单号</th>
                      <th className="px-3 py-2">商品</th>
                      <th className="px-3 py-2 text-right">数量</th>
                      <th className="px-3 py-2 text-right">扣款</th>
                      <th className="px-3 py-2">时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailData.orders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-3 py-2 font-mono">{o.orderNo}</td>
                        <td className="px-3 py-2">
                          {o.planName} ({o.paymentRegion})
                        </td>
                        <td className="px-3 py-2 text-right">
                          {o.quantity} 张
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          ¥{o.totalPriceCny}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {o.createdAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ConsoleTabsContent>
          </ConsoleTabs>
        )}
      </ConsoleModal>

      <ConsoleModal
        open={Boolean(inspectOrder)}
        onOpenChange={(open) => {
          if (!open) setInspectOrder(null);
        }}
        maxWidthClass="max-w-2xl"
        title={inspectOrder ? `批发采购单交付详情：${inspectOrder.orderNo}` : ""}
        description={
          inspectOrder
            ? `${inspectOrder.planName} (${inspectOrder.paymentRegion}) × ${inspectOrder.quantity} 张 · 扣款 ¥${inspectOrder.totalPriceCny}`
            : ""
        }
        footer={
          <>
            {inspectOrder && (
              <ConsoleButton
                tone="primary"
                onClick={() =>
                  copyToClipboard(
                    "ord_payload",
                    inspectOrder.payloadText,
                    "已复制整批卡密"
                  )
                }
              >
                <Copy className="h-4 w-4" />
                <span>复制全部卡密</span>
              </ConsoleButton>
            )}
            <ConsoleButton
              tone="outline"
              onClick={() => setInspectOrder(null)}
            >
              关闭
            </ConsoleButton>
          </>
        }
      >
        {inspectOrder && (
          <pre className="max-h-80 overflow-auto rounded-xl border border-slate-800 bg-[#0f172a] p-4 font-mono text-xs leading-relaxed text-sky-200">
            {inspectOrder.payloadText}
          </pre>
        )}
      </ConsoleModal>
    </div>
  );
}
