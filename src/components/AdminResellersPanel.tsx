"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PlusCircle,
  RefreshCw,
  Save,
  Users,
  Wallet,
} from "lucide-react";

interface ResellerItem {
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

interface WholesaleOrderItem {
  id: number;
  orderNo: string;
  username: string;
  downstreamOrderNo?: string;
  planName: string;
  paymentRegion: string;
  quantity: number;
  unitPriceCny: string;
  totalPriceCny: string;
  createdAt: string;
}

interface AdminResellersOverview {
  config: {
    registrationEnabled: boolean;
    defaultDiscountPercent: number;
    minProfitFloorCny: number;
  };
  summary: {
    totalResellers: number;
    totalBalanceCny: string;
    totalRechargedCny: string;
    totalSpentCny: string;
    totalWholesaleOrders: number;
  };
  resellers: ResellerItem[];
  recentOrders: WholesaleOrderItem[];
}

// 【功能】管理后台“代理供货”模块面板（配置默认批发折扣/保底利润、管理分销商余额与专属折扣、查看独角数卡对接流水）
export function AdminResellersPanel() {
  const [data, setData] = useState<AdminResellersOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [regEnabled, setRegEnabled] = useState(true);
  const [defaultDiscount, setDefaultDiscount] = useState("95");
  const [minFloor, setMinFloor] = useState("2");
  const [savingCfg, setSavingCfg] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const [adjustId, setAdjustId] = useState<number | null>(null);
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustDisc, setAdjustDisc] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [submittingAdjust, setSubmittingAdjust] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/resellers", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as AdminResellersOverview;
      setData(json);
      setRegEnabled(json.config.registrationEnabled);
      setDefaultDiscount(String(json.config.defaultDiscountPercent));
      setMinFloor(String(json.config.minProfitFloorCny));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async () => {
    setSavingCfg(true);
    setHint(null);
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
        setHint(json.error || "保存失败");
        return;
      }
      if (json.overview) setData(json.overview);
      setHint("供货策略已保存并实时对全部下游接口生效");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleUpdateReseller = async (
    item: ResellerItem,
    extra?: { status?: "active" | "disabled" }
  ) => {
    setSubmittingAdjust(true);
    setHint(null);
    try {
      const deltaNum = adjustId === item.id && adjustDelta.trim() ? Number(adjustDelta) : undefined;
      const discNum = adjustId === item.id && adjustDisc.trim() ? Number(adjustDisc) : undefined;
      const res = await fetch("/api/admin/resellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_reseller",
          resellerId: item.id,
          discountPercent: discNum,
          adjustBalanceCny: deltaNum,
          note: adjustNote.trim() || undefined,
          status: extra?.status,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        overview?: AdminResellersOverview;
      };
      if (!res.ok) {
        setHint(json.error || "更新分销商失败");
        return;
      }
      if (json.overview) setData(json.overview);
      setAdjustId(null);
      setAdjustDelta("");
      setAdjustNote("");
      setHint(`分销商 ${item.username} 已更新`);
    } finally {
      setSubmittingAdjust(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="v-card rounded-[22px] p-4">
          <div className="text-xs text-[var(--ios-fg-secondary)]">注册代理商数</div>
          <div className="mt-1 text-2xl font-bold text-[var(--ios-fg)]">
            {data?.summary.totalResellers ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ios-fg-tertiary)]">
            自助门户：/reseller
          </div>
        </div>
        <div className="v-card rounded-[22px] p-4">
          <div className="text-xs text-[var(--ios-fg-secondary)]">代理池可用余额</div>
          <div className="mt-1 text-2xl font-bold text-[var(--ios-accent)]">
            ¥{data?.summary.totalBalanceCny ?? "0.00"}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ios-fg-tertiary)]">
            累计充值 ¥{data?.summary.totalRechargedCny ?? "0.00"}
          </div>
        </div>
        <div className="v-card rounded-[22px] p-4">
          <div className="text-xs text-[var(--ios-fg-secondary)]">累计批发消耗</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">
            ¥{data?.summary.totalSpentCny ?? "0.00"}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ios-fg-tertiary)]">
            共 {data?.summary.totalWholesaleOrders ?? 0} 笔批发提卡单
          </div>
        </div>
        <div className="v-card flex flex-col justify-between rounded-[22px] p-4">
          <div className="text-xs text-[var(--ios-fg-secondary)]">快捷入口</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <a
              href="/reseller"
              target="_blank"
              rel="noreferrer"
              className="v-pill-primary inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
            >
              <span>打开代理商后台</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="/redeem"
              target="_blank"
              rel="noreferrer"
              className="v-surface-muted inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ios-fg)]"
            >
              <span>无痕核销页</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      <section className="v-card rounded-[24px] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--ios-fg)]">
              独角数卡 / 分销供货定价与防亏本策略
            </h3>
            <p className="text-xs text-[var(--ios-fg-secondary)]">
              原生兼容新版 Dujiao-Next 上游协议（/api/v1/upstream/*）与老版独角数卡批量导卡；每单自动执行「上游美元成本 + 保底毛利」硬保护，绝不倒挂亏钱
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="v-surface-muted inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ios-fg)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>刷新</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="v-surface-muted rounded-2xl p-3.5">
            <label className="flex cursor-pointer items-center justify-between">
              <div>
                <div className="text-xs font-bold text-[var(--ios-fg)]">
                  开放代理自助注册
                </div>
                <div className="text-[11px] text-[var(--ios-fg-secondary)]">
                  允许代理在 /reseller 自助注册充值对接
                </div>
              </div>
              <input
                type="checkbox"
                checked={regEnabled}
                onChange={(e) => setRegEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--ios-accent)]"
              />
            </label>
          </div>

          <div className="v-surface-muted rounded-2xl p-3.5">
            <label className="block text-xs font-bold text-[var(--ios-fg)]">
              新代理默认拿货折扣（%）
            </label>
            <input
              type="number"
              min={50}
              max={100}
              step="0.5"
              value={defaultDiscount}
              onChange={(e) => setDefaultDiscount(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--ios-border)] bg-[var(--ios-card)] px-3 py-1.5 text-sm font-semibold text-[var(--ios-fg)]"
            />
            <div className="mt-1 text-[11px] text-[var(--ios-fg-secondary)]">
              如填 95 代表零售价 ¥108 的商品按 ¥102.60 供货
            </div>
          </div>

          <div className="v-surface-muted rounded-2xl p-3.5">
            <label className="block text-xs font-bold text-[var(--ios-fg)]">
              单卡最低保底净利（¥ 人民币）
            </label>
            <input
              type="number"
              min={0}
              max={200}
              step="0.5"
              value={minFloor}
              onChange={(e) => setMinFloor(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--ios-border)] bg-[var(--ios-card)] px-3 py-1.5 text-sm font-semibold text-[var(--ios-fg)]"
            />
            <div className="mt-1 text-[11px] text-[var(--ios-fg-secondary)]">
              即使折扣设低，供货价也绝不低于「实时成本 + 保底净利」
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <div className="text-xs font-medium text-emerald-600">{hint || ""}</div>
          <button
            type="button"
            disabled={savingCfg}
            onClick={() => void handleSaveConfig()}
            className="v-pill-primary inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
          >
            {savingCfg ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>保存供货策略</span>
          </button>
        </div>
      </section>

      <section className="v-card rounded-[24px] p-5">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-[var(--ios-accent)]" />
          <h3 className="text-sm font-bold text-[var(--ios-fg)]">
            已注册分销商 / 代理账号（{data?.resellers.length ?? 0}）
          </h3>
        </div>

        {!data?.resellers.length ? (
          <div className="py-8 text-center text-xs text-[var(--ios-fg-secondary)]">
            暂无代理注册，把 <code className="font-mono">/reseller</code>{" "}
            发给想对接独角数卡的代理即可自助注册充值对接
          </div>
        ) : (
          <div className="space-y-3">
            {data.resellers.map((r) => (
              <div
                key={r.id}
                className="v-surface-muted rounded-2xl border border-[var(--ios-border)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[var(--ios-fg)]">
                        {r.username}
                      </span>
                      <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ios-accent)]">
                        {r.discountPercent}% 折扣
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          r.status === "active"
                            ? "bg-emerald-500/12 text-emerald-600"
                            : "bg-red-500/12 text-red-600"
                        }`}
                      >
                        {r.status === "active" ? "正常供货" : "已停用"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[var(--ios-fg-secondary)]">
                      API Key：<code className="font-mono">{r.apiKey}</code>
                      {r.contact ? ` ｜ 联系方式：${r.contact}` : ""} ｜ 注册于 {r.createdAt}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xs text-[var(--ios-fg-secondary)]">可用余额</div>
                      <div className="font-mono text-base font-bold text-[var(--ios-fg)]">
                        ¥{r.balanceCny}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (adjustId === r.id) {
                          setAdjustId(null);
                        } else {
                          setAdjustId(r.id);
                          setAdjustDisc(String(r.discountPercent));
                          setAdjustDelta("");
                          setAdjustNote("");
                        }
                      }}
                      className="v-card inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ios-fg)]"
                    >
                      <Wallet className="h-3.5 w-3.5 text-[var(--ios-accent)]" />
                      <span>调账 / 改折扣</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingAdjust}
                      onClick={() =>
                        void handleUpdateReseller(r, {
                          status: r.status === "active" ? "disabled" : "active",
                        })
                      }
                      className="v-card inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ios-fg-secondary)]"
                    >
                      {r.status === "active" ? (
                        <>
                          <Ban className="h-3.5 w-3.5 text-red-500" />
                          <span>停用</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          <span>启用</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {adjustId === r.id && (
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--ios-border)] pt-3 md:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                        专属折扣（50~100%）
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        step="0.5"
                        value={adjustDisc}
                        onChange={(e) => setAdjustDisc(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--ios-border)] bg-[var(--ios-card)] px-3 py-1.5 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                        加/扣余额（正数加款，负数扣款）
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="如 100 或 -50，不改留空"
                        value={adjustDelta}
                        onChange={(e) => setAdjustDelta(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--ios-border)] bg-[var(--ios-card)] px-3 py-1.5 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                        调账备注
                      </label>
                      <input
                        type="text"
                        placeholder="如 线下转账加款"
                        value={adjustNote}
                        onChange={(e) => setAdjustNote(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[var(--ios-border)] bg-[var(--ios-card)] px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={submittingAdjust}
                        onClick={() => void handleUpdateReseller(r)}
                        className="v-pill-primary inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        <span>确认保存修改</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="v-card rounded-[24px] p-5">
        <h3 className="mb-3 text-sm font-bold text-[var(--ios-fg)]">
          近期批发采购 / 下游 API 提卡流水（{data?.recentOrders.length ?? 0}）
        </h3>
        {!data?.recentOrders.length ? (
          <div className="py-6 text-center text-xs text-[var(--ios-fg-secondary)]">
            暂无下游提卡记录
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ios-border)] text-[var(--ios-fg-secondary)]">
                  <th className="py-2 pr-3">批发单号</th>
                  <th className="py-2 pr-3">代理账号</th>
                  <th className="py-2 pr-3">商品规格</th>
                  <th className="py-2 pr-3">数量</th>
                  <th className="py-2 pr-3">扣款总额</th>
                  <th className="py-2 pr-3">下游单号</th>
                  <th className="py-2">时间</th>
                </tr>
              </thead>
              <tbody>
                {data.recentOrders.map((o) => (
                  <tr key={o.id} className="border-b border-[var(--ios-border)]/60">
                    <td className="py-2.5 pr-3 font-mono font-semibold">{o.orderNo}</td>
                    <td className="py-2.5 pr-3 font-semibold">{o.username}</td>
                    <td className="py-2.5 pr-3">
                      {o.planName} ({o.paymentRegion})
                    </td>
                    <td className="py-2.5 pr-3">{o.quantity} 张</td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-emerald-600">
                      ¥{o.totalPriceCny}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--ios-fg-secondary)]">
                      {o.downstreamOrderNo || "控制台提卡"}
                    </td>
                    <td className="py-2.5 text-[var(--ios-fg-secondary)]">{o.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
