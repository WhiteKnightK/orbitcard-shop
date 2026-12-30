"use client";

import React, { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import type {
  CryptoAdminWalletOverview,
  CryptoChainAssetBalanceView,
  CryptoLiveChildWalletHit,
} from "@/lib/crypto-pay";

type MonitorTab = "deposits" | "children";

// 【功能】缩短展示长十六进制地址或交易哈希
function shortHex(val?: string) {
  if (!val) return "—";
  if (val.length <= 16) return val;
  return `${val.slice(0, 8)}…${val.slice(-6)}`;
}

// 【功能】将秒级 Unix 时间戳格式化为简短月日时分
function formatUnixTime(sec?: number) {
  if (!sec || sec <= 0) return "—";
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

// 【功能】渲染主收款金库与归集热钱包的二维码卡片、一键复制按钮与区块浏览器外链
function WalletAddressQRBlock({
  label,
  address,
  explorerUrl,
}: {
  label: string;
  address: string;
  explorerUrl?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!address) return;
    void navigator.clipboard?.writeText(address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="mt-4 flex items-start gap-4 rounded-2xl border border-[#e4e9e1] bg-[#f8faf7] p-3.5">
      <div className="shrink-0 rounded-xl border border-[#e4e9e1] bg-white p-2">
        {address ? (
          <QRCodeSVG
            value={address}
            size={92}
            level="M"
            fgColor="#141915"
            bgColor="#ffffff"
          />
        ) : (
          <div className="flex h-[92px] w-[92px] items-center justify-center text-[11px] text-neutral-400">
            未配置
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-500">{label}</span>
          {address ? (
            <div className="flex items-center gap-1.5">
              <a
                href={explorerUrl || `https://basescan.org/address/${address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2 py-1 text-[11px] font-medium text-neutral-600 hover:bg-neutral-50 hover:text-[#141915]"
              >
                <span>BaseScan</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141915] hover:bg-neutral-50"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copied ? "已复制" : "复制地址"}</span>
              </button>
            </div>
          ) : null}
        </div>
        <p className="mt-2.5 break-all font-mono text-xs leading-relaxed text-[#141915] select-all">
          {address || "尚未在系统设置中配置钱包地址"}
        </p>
      </div>
    </div>
  );
}

// 【功能】表格行内缩略地址复制与浮动扫码二维码小组件
function TableAddressPopover({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);

  if (!address) {
    return <span className="text-xs text-neutral-400">—</span>;
  }

  const handleCopy = () => {
    void navigator.clipboard?.writeText(address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleCopy}
        title={address}
        className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-neutral-700 hover:text-[#141915]"
      >
        <span>{shortHex(address)}</span>
        {copied ? (
          <Check className="h-3 w-3 text-emerald-600" />
        ) : (
          <Copy className="h-3 w-3 opacity-60" />
        )}
      </button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="查看地址二维码"
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-neutral-500 hover:bg-[#f0f3ee] hover:text-[#141915]"
      >
        <QrCode className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute top-7 left-0 z-30 rounded-xl border border-[#dce4d9] bg-white p-2.5 text-[#141915] shadow-lg">
          <QRCodeSVG value={address} size={116} level="M" />
          <p className="mt-1.5 w-[116px] break-all font-mono text-[9.5px] leading-tight text-neutral-600">
            {address}
          </p>
        </div>
      )}
    </div>
  );
}

// 【功能】映射存款记录的归集与风控状态为中文状态标签与样式
function resolveSweepBadge(row: {
  status: string;
  risk_status: string;
  sweep_status: string;
  last_error?: string;
}): {
  label: string;
  cls: string;
  canRetry: boolean;
  canForceSweep: boolean;
  isRiskHold: boolean;
} {
  const risk = (row.risk_status || "").toLowerCase();
  const st = (row.status || "").toLowerCase();
  const sw = (row.sweep_status || "").toLowerCase();

  if (risk !== "allow" || st === "risk_blocked" || sw === "blocked") {
    return {
      label: "风控拦截",
      cls: "bg-red-600 text-white",
      canRetry: false,
      canForceSweep: false,
      isRiskHold: true,
    };
  }
  if (sw === "swept") {
    return {
      label: "已归集",
      cls: "border border-emerald-500/40 bg-emerald-50 text-emerald-700",
      canRetry: false,
      canForceSweep: false,
      isRiskHold: false,
    };
  }
  if (sw === "sweep_failed" || (row.last_error && sw !== "swept")) {
    return {
      label: "归集失败",
      cls: "bg-red-600 text-white",
      canRetry: st === "settled",
      canForceSweep: st !== "settled",
      isRiskHold: false,
    };
  }
  if (sw === "sweeping_gas" || sw === "gas_topped_up") {
    return {
      label: "补 Gas 中",
      cls: "border border-sky-500/40 bg-sky-50 text-sky-700",
      canRetry: true,
      canForceSweep: false,
      isRiskHold: false,
    };
  }
  if (sw === "sweeping_transfer") {
    return {
      label: "归集上链中",
      cls: "border border-sky-500/40 bg-sky-50 text-sky-700",
      canRetry: true,
      canForceSweep: false,
      isRiskHold: false,
    };
  }
  if (st === "settled" || sw === "ready_to_sweep") {
    return {
      label: "待归集",
      cls: "border border-amber-500/40 bg-amber-50 text-amber-800",
      canRetry: true,
      canForceSweep: false,
      isRiskHold: false,
    };
  }
  if (st === "confirmed") {
    return {
      label: "少付暂存",
      cls: "border border-amber-500/40 bg-amber-50 text-amber-800",
      canRetry: false,
      canForceSweep: true,
      isRiskHold: false,
    };
  }
  return {
    label: "区块确认中",
    cls: "bg-neutral-100 text-neutral-700",
    canRetry: false,
    canForceSweep: false,
    isRiskHold: false,
  };
}

// 【功能】管理端多链加密钱包管理面板（主金库、Base 归集热钱包 8 链 Gas、全量扫链核实、闲置 Gas 回收与子钱包归集监控）
export function AdminWalletPanel({
  onOpenCryptoSettings,
}: {
  onOpenCryptoSettings: () => void;
}) {
  const [data, setData] = useState<CryptoAdminWalletOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MonitorTab>("deposits");
  const [depositFilter, setDepositFilter] = useState<"all" | "attention">(
    "all"
  );
  const [onlyNonZero, setOnlyNonZero] = useState(false);
  const [query, setQuery] = useState("");

  const [scanningAll, setScanningAll] = useState(false);
  const [sweepingNow, setSweepingNow] = useState(false);
  const [reclaimingGas, setReclaimingGas] = useState(false);
  const [busyDepositId, setBusyDepositId] = useState<number | null>(null);
  const [refreshingChildIdx, setRefreshingChildIdx] = useState<number | null>(
    null
  );

  const [liveBalances, setLiveBalances] = useState<
    Record<number, CryptoChainAssetBalanceView[]>
  >({});
  const [liveScanReport, setLiveScanReport] = useState<{
    scanned_addresses: number;
    total_live_usd: string;
    non_zero_wallets: CryptoLiveChildWalletHit[];
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/wallet?limit=200", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = (await res.json()) as CryptoAdminWalletOverview;
      setData(payload);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "加载加密钱包监控数据失败"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleScanAllLive = async () => {
    setScanningAll(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "scan_live" }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        scanned_addresses?: number;
        total_live_usd?: string;
        non_zero_wallets?: CryptoLiveChildWalletHit[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "全量扫链失败");
      }
      const hits = Array.isArray(payload.non_zero_wallets)
        ? payload.non_zero_wallets
        : [];
      setLiveScanReport({
        scanned_addresses: payload.scanned_addresses ?? 0,
        total_live_usd: payload.total_live_usd || "0.00",
        non_zero_wallets: hits,
      });
      const mapped: Record<number, CryptoChainAssetBalanceView[]> = {};
      for (const h of hits) {
        mapped[h.derivation_index] = h.assets || [];
      }
      setLiveBalances((prev) => ({ ...prev, ...mapped }));
      flashToast(
        `已完成 ${payload.scanned_addresses ?? 0} 个子钱包 8 链实扫，链上实存 $${
          payload.total_live_usd || "0.00"
        }`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "全量扫链失败");
    } finally {
      setScanningAll(false);
    }
  };

  const handleTriggerSweep = async () => {
    setSweepingNow(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trigger_sweep" }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        swept_count?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "触发归集失败");
      }
      flashToast(
        `已触发全链自动归集任务（本轮即时完成 ${payload.swept_count ?? 0} 笔，在途补 Gas 任务后台持续推进）`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "触发归集失败");
    } finally {
      setSweepingNow(false);
    }
  };

  const handleReclaimIdleGas = async () => {
    if (
      !window.confirm(
        "确认一键回收所有无待归集稳定币的闲置子钱包残留原生 Gas 回热钱包？"
      )
    ) {
      return;
    }
    setReclaimingGas(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reclaim_gas" }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        reclaimed_count?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "回收闲置 Gas 失败");
      }
      flashToast(`已成功回收 ${payload.reclaimed_count ?? 0} 笔子钱包残留 Gas`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "回收闲置 Gas 失败");
    } finally {
      setReclaimingGas(false);
    }
  };

  const handleInspectSingleChild = async (derivationIndex: number) => {
    setRefreshingChildIdx(derivationIndex);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/wallet?childIndex=${derivationIndex}`,
        { cache: "no-store" }
      );
      const payload = (await res.json().catch(() => ({}))) as {
        balances?: CryptoChainAssetBalanceView[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "查询子钱包链上余额失败");
      }
      const list = Array.isArray(payload.balances) ? payload.balances : [];
      setLiveBalances((prev) => ({ ...prev, [derivationIndex]: list }));
      flashToast(
        list.length > 0
          ? `子钱包 #${derivationIndex} 链上查到 ${list.length} 项非零资产`
          : `子钱包 #${derivationIndex} 当前 8 条链上余额均为 0`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "查询子钱包链上余额失败"
      );
    } finally {
      setRefreshingChildIdx(null);
    }
  };

  const handleRetrySweep = async (depositId: number, force = false) => {
    if (
      force &&
      !window.confirm(
        "该笔存款所属订单尚未付满（少付暂存）。确认强制将该子钱包内的这笔资金直接归集入主收款金库？"
      )
    ) {
      return;
    }
    setBusyDepositId(depositId);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "retry_sweep",
          depositId,
          force,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "归集重试失败");
      }
      flashToast(
        force
          ? `已将存款 #${depositId} 加入强制归集队列`
          : `已触发存款 #${depositId} 重新归集`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "归集重试失败");
    } finally {
      setBusyDepositId(null);
    }
  };

  const handleRiskDecision = async (
    depositId: number,
    decision: "allow" | "block"
  ) => {
    const promptMsg =
      decision === "allow"
        ? "确认人工放行该笔风控拦截资金并计入订单结算与自动归集？"
        : "确认永久拦截冻结该笔高危资金？";
    if (!window.confirm(promptMsg)) return;

    setBusyDepositId(depositId);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "risk_action",
          depositId,
          decision,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        just_paid?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || "风控处理失败");
      }
      flashToast(
        decision === "allow"
          ? payload.just_paid
            ? `已放行存款 #${depositId}，订单已足额自动触发代充履约与归集`
            : `已放行存款 #${depositId}`
          : `已拦截存款 #${depositId}`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "风控处理失败");
    } finally {
      setBusyDepositId(null);
    }
  };

  const treasuryUsdc = Number(data?.treasury.base_usdc_balance || 0);
  const treasuryUsdt = Number(data?.treasury.base_usdt_balance || 0);
  const hotBaseEth = data?.hot_wallet.base_eth_balance || "0.000000";
  const hotBaseUsdc = Number(data?.hot_wallet.base_usdc_balance || 0);
  const otherChains = (data?.hot_wallet.chains || []).filter(
    (c) => !c.is_primary_pool
  );

  const uncollectedUsd = Number(data?.stats.total_uncollected_usd || 0);
  const riskHeldUsd = Number(data?.stats.total_risk_held_usd || 0);
  const sweptUsd = Number(data?.stats.total_swept_usd || 0);
  const paidUsd = Number(data?.stats.total_paid_usd || 0);
  const overpaidUsd = Number(data?.stats.total_overpaid_usd || 0);

  const allDeposits = data?.recent_deposits || [];
  const allChildren = data?.child_wallets || [];

  const attentionCount = allDeposits.filter((d) => {
    const b = resolveSweepBadge(d);
    const overpaid = Number(d.order_overpaid_usd || 0) > 0.01;
    return b.label !== "已归集" || overpaid;
  }).length;

  const q = query.trim().toLowerCase();

  const visibleDeposits = allDeposits.filter((d) => {
    const badge = resolveSweepBadge(d);
    const overpaid = Number(d.order_overpaid_usd || 0) > 0.01;
    if (
      depositFilter === "attention" &&
      badge.label === "已归集" &&
      !overpaid
    ) {
      return false;
    }
    if (q) {
      const hay = `${d.id} ${d.merchant_order_no} ${d.customer_account || ""} ${
        d.deposit_address
      } ${d.network} ${d.token_symbol} ${d.tx_hash} ${
        d.last_error || ""
      }`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const visibleChildren = allChildren.filter((w) => {
    const uncol = Number(w.uncollected_usd || 0);
    const risk = Number(w.risk_held_usd || 0);
    if (onlyNonZero && uncol < 0.01 && risk < 0.01) return false;
    if (q) {
      const hay = `${w.merchant_order_no} ${w.customer_account || ""} ${
        w.deposit_address
      } #${w.derivation_index} ${w.uncollected_breakdown || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-2xl bg-[#141915] px-4 py-2.5 text-xs font-medium text-white shadow-xs">
          {toast}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="flex flex-col justify-between rounded-3xl border border-[#e4e9e1] bg-white p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#141915]">
                  主收款金库
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    data?.configured
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-neutral-100 text-neutral-600"
                  }`}
                >
                  {data?.mode === "hd_xpub"
                    ? "HD 一单一址自动归集"
                    : data?.mode === "single_wallet"
                    ? "单地址直收"
                    : "未配置"}
                </span>
              </div>
              <span className="rounded-lg border border-[#e4e9e1] bg-[#f8faf7] px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                Base · USDC / USDT
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-mono text-3xl font-bold tracking-tight text-[#141915] tabular-nums">
                ${(treasuryUsdc + treasuryUsdt).toFixed(2)}{" "}
                <span className="text-xs font-normal text-neutral-500">
                  Base 链上余额
                </span>
              </p>
              <span className="font-mono text-xs text-neutral-500">
                USDC ${treasuryUsdc.toFixed(2)}
                {treasuryUsdt > 0 ? ` · USDT $${treasuryUsdt.toFixed(2)}` : ""}
              </span>
            </div>

            <WalletAddressQRBlock
              label="主收款金库地址（8 链子钱包归集终点）"
              address={data?.treasury.address || ""}
              explorerUrl={data?.treasury.explorer_url}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2ec] pt-4 text-xs">
            <div className="text-neutral-500">
              累计已结算订单总额{" "}
              <span className="font-mono font-semibold text-[#141915]">
                ${paidUsd.toFixed(2)}
              </span>
              {" · "}已归集入库{" "}
              <span className="font-mono font-semibold text-emerald-700">
                ${sweptUsd.toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenCryptoSettings}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dce4d9] bg-white px-3 py-1.5 text-xs font-medium text-[#141915] hover:bg-neutral-50"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>金库 / 汇率设置</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#e4e9e1] bg-white p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#141915]">
                  归集热钱包（Base 主 Gas 池）
                </span>
                {data?.hot_wallet.low_gas_warning ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <AlertTriangle className="h-3 w-3" />
                    <span>需补 Base ETH</span>
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Gas 充足
                  </span>
                )}
              </div>
              <span className="rounded-lg border border-[#e4e9e1] bg-[#f8faf7] px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                唯一需充 Gas 链 · Base
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-mono text-3xl font-bold tracking-tight text-[#141915] tabular-nums">
                {hotBaseEth}{" "}
                <span className="text-sm font-semibold text-neutral-600">
                  ETH
                </span>
              </p>
              <span className="font-mono text-xs text-neutral-500">
                Base 主池原生 Gas
                {hotBaseUsdc > 0 ? ` · 热钱包 USDC $${hotBaseUsdc.toFixed(2)}` : ""}
              </span>
            </div>

            <WalletAddressQRBlock
              label="热钱包地址（手机扫码往 Base 链转 $5~$10 ETH 即可，其余 7 链自动跨补）"
              address={data?.hot_wallet.address || ""}
              explorerUrl={data?.hot_wallet.explorer_url}
            />
          </div>

          <div className="mt-4 border-t border-[#eef2ec] pt-4">
            <div className="mb-2 flex items-center justify-between text-[11px] text-neutral-500">
              <span>其余 7 条 EVM 链热钱包余额（免存 · 按需由 Base 自动跨链直补子钱包）</span>
              <span className="font-mono">
                {data?.hot_wallet.keystore_loaded ? "HD 私钥库在线" : "未加载私钥库"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-3">
              {otherChains.length === 0 ? (
                <span className="col-span-full text-xs text-neutral-400">
                  {loading ? "正在读取 8 链实时余额…" : "暂无其他链 Gas 信息"}
                </span>
              ) : (
                otherChains.map((c) => (
                  <div
                    key={c.chain_id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-neutral-500">{c.name}</span>
                    <span className="shrink-0 font-mono text-[#141915] tabular-nums">
                      {c.native_balance_text} {c.native_symbol}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#e4e9e1] bg-white p-4">
          <div className="text-xs text-neutral-500">子钱包当前未归集余额</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              uncollectedUsd > 0 ? "text-amber-600" : "text-[#141915]"
            }`}
          >
            ${uncollectedUsd.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            待归集桶 {data?.stats.pending_sweep_count ?? 0} 个 · 非零子钱包{" "}
            {data?.stats.non_zero_addresses ?? 0} /{" "}
            {data?.stats.total_addresses ?? 0}
          </div>
        </div>

        <div className="rounded-3xl border border-[#e4e9e1] bg-white p-4">
          <div className="text-xs text-neutral-500">风控拦截待审金额</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              riskHeldUsd > 0 ? "text-red-600" : "text-[#141915]"
            }`}
          >
            ${riskHeldUsd.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            命中制裁 / 高危黑名单待人工放行或冻结
          </div>
        </div>

        <div className="rounded-3xl border border-[#e4e9e1] bg-white p-4">
          <div className="text-xs text-neutral-500">累计已归集入库总额</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            ${sweptUsd.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            已转入主收款金库 · 累计结算 ${paidUsd.toFixed(2)}
          </div>
        </div>

        <div className="rounded-3xl border border-[#e4e9e1] bg-white p-4">
          <div className="text-xs text-neutral-500">买家多付差额汇总</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              overpaidUsd > 0 ? "text-amber-600" : "text-[#141915]"
            }`}
          >
            ${overpaidUsd.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            共 {data?.stats.overpaid_orders_count ?? 0}{" "}
            笔多付订单（买家联系客服时核对退差）
          </div>
        </div>
      </div>

      {liveScanReport && (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium text-emerald-950">
              全量 8 链实时 Multicall3 扫描完成：共扫描{" "}
              <span className="font-mono font-bold">
                {liveScanReport.scanned_addresses}
              </span>{" "}
              个子钱包，发现{" "}
              <span className="font-mono font-bold">
                {liveScanReport.non_zero_wallets.length}
              </span>{" "}
              个链上有真实稳定币余额，合计{" "}
              <span className="font-mono text-sm font-bold text-emerald-700">
                ${Number(liveScanReport.total_live_usd || 0).toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLiveScanReport(null)}
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50"
            >
              收起报告
            </button>
          </div>
          {liveScanReport.non_zero_wallets.length > 0 ? (
            <div className="mt-3 divide-y divide-[#e4e9e1] rounded-2xl border border-[#dce4d9] bg-white">
              {liveScanReport.non_zero_wallets.map((w) => (
                <div
                  key={`${w.derivation_index}-${w.merchant_order_no}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#f0f3ee] px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                      #{w.derivation_index}
                    </span>
                    <span className="font-mono font-semibold text-[#141915]">
                      {w.merchant_order_no}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-500">
                      {w.deposit_address}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    {w.assets.map((a) => (
                      <span
                        key={`${a.chain_id}-${a.token_symbol}`}
                        className="rounded-lg bg-[#f4f7f2] px-2 py-0.5 text-[11px] text-[#141915]"
                      >
                        {a.name} {a.token_balance} {a.token_symbol}
                      </span>
                    ))}
                    <span className="font-bold text-emerald-700">
                      ${Number(w.total_live_usd || 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-emerald-800/80">
              所有已分配子钱包在 8 条 EVM 链上的稳定币余额当前均为 0（已全部归集清零）。
            </p>
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-3xl border border-[#e4e9e1] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef2ec] bg-[#fafcf9] px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#141915]">
              订单子钱包余额与归集监控
            </h3>
            <p className="text-[11px] text-neutral-500">
              有未归集余额的子钱包自动置顶展示；支持一键并发实扫 8 条链真钱、失败归集重试、少付滞留强制归集与闲置 Gas 回收
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={scanningAll}
              onClick={() => void handleScanAllLive()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#dce4d9] bg-white px-3 text-xs font-medium text-[#141915] hover:bg-neutral-50 disabled:opacity-50"
            >
              <Radar
                className={`h-3.5 w-3.5 ${scanningAll ? "animate-spin" : ""}`}
              />
              <span>{scanningAll ? "并发扫 8 链中…" : "全量扫链核实真钱"}</span>
            </button>

            <button
              type="button"
              disabled={sweepingNow}
              onClick={() => void handleTriggerSweep()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#141915] px-3 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {sweepingNow ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUpRight className="h-3.5 w-3.5" />
              )}
              <span>立即触发归集</span>
            </button>

            <button
              type="button"
              disabled={reclaimingGas}
              onClick={() => void handleReclaimIdleGas()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#dce4d9] bg-white px-3 text-xs font-medium text-[#141915] hover:bg-neutral-50 disabled:opacity-50"
            >
              <RotateCcw
                className={`h-3.5 w-3.5 ${reclaimingGas ? "animate-spin" : ""}`}
              />
              <span>回收闲置 Gas</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadOverview()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#dce4d9] bg-white px-3 text-xs font-medium text-neutral-600 hover:bg-neutral-50 hover:text-[#141915] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eef2ec] p-4">
          <div className="inline-flex rounded-xl bg-[#f2f5f0] p-1">
            <button
              type="button"
              onClick={() => {
                setTab("deposits");
                setQuery("");
              }}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "deposits"
                  ? "bg-white text-[#141915] shadow-xs"
                  : "text-neutral-600 hover:text-[#141915]"
              }`}
            >
              入账与归集记录 ({attentionCount} 待关注)
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("children");
                setQuery("");
              }}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "children"
                  ? "bg-white text-[#141915] shadow-xs"
                  : "text-neutral-600 hover:text-[#141915]"
              }`}
            >
              子钱包余额 ({allChildren.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === "deposits" ? (
              <div className="inline-flex rounded-xl bg-[#f2f5f0] p-1">
                <button
                  type="button"
                  onClick={() => setDepositFilter("all")}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    depositFilter === "all"
                      ? "bg-white text-[#141915] shadow-xs"
                      : "text-neutral-600 hover:text-[#141915]"
                  }`}
                >
                  全部
                </button>
                <button
                  type="button"
                  onClick={() => setDepositFilter("attention")}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    depositFilter === "attention"
                      ? "bg-white text-[#141915] shadow-xs"
                      : "text-neutral-600 hover:text-[#141915]"
                  }`}
                >
                  异常 / 待归集 / 多付 ({attentionCount})
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setOnlyNonZero((v) => !v)}
                className={`h-8 cursor-pointer rounded-xl border px-3 text-xs font-medium transition ${
                  onlyNonZero
                    ? "border-[#141915] bg-[#141915] text-white"
                    : "border-[#dce4d9] bg-white text-neutral-600 hover:text-[#141915]"
                }`}
              >
                只看有余额的子钱包
              </button>
            )}

            <div className="relative w-60">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === "deposits"
                    ? "搜订单号 / 客户 / 链 / Hash / 报错"
                    : "搜订单号 / 客户 / #序号 / 0x地址"
                }
                className="h-8 w-full rounded-xl border border-[#dce4d9] bg-[#fafbf9] pr-3 pl-8 text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {tab === "deposits" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1060px] text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-[#eef2ec] bg-[#f8faf7] text-neutral-500">
                  <th className="px-4 py-2.5 font-medium">ID / 时间</th>
                  <th className="px-3 py-2.5 font-medium">关联订单 / 客户</th>
                  <th className="px-3 py-2.5 font-medium">链 / 币种</th>
                  <th className="px-3 py-2.5 text-right font-medium">实转金额</th>
                  <th className="px-3 py-2.5 text-right font-medium">确认数</th>
                  <th className="px-3 py-2.5 text-right font-medium">补 Gas</th>
                  <th className="px-3 py-2.5 font-medium">归集状态</th>
                  <th className="px-3 py-2.5 font-medium">失败原因 / Hash</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f3ee]">
                {visibleDeposits.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-12 text-center text-xs text-neutral-400"
                    >
                      {loading ? "加载中…" : "暂无匹配的链上入账与归集记录"}
                    </td>
                  </tr>
                ) : (
                  visibleDeposits.map((d) => {
                    const badge = resolveSweepBadge(d);
                    const overpaid = Number(d.order_overpaid_usd || 0);
                    return (
                      <tr
                        key={d.id}
                        className="hover:bg-[#fafcf9] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-[#141915]">
                            #{d.id}
                          </div>
                          <div className="text-[11px] text-neutral-400">
                            {formatUnixTime(d.created_at)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-[#141915]">
                              {d.merchant_order_no}
                            </span>
                            {overpaid > 0.01 && (
                              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                                多付 +${overpaid.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {d.customer_account || `子地址 #${d.derivation_index}`}
                            {d.plan_name ? ` · ${d.plan_name}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-neutral-700">
                          {d.network.toUpperCase()} · {d.token_symbol}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-sm font-bold text-[#141915] tabular-nums">
                          ${Number(d.amount_usd || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-neutral-500 tabular-nums">
                          {d.confirmations}/{d.required_confirmations}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-neutral-500 tabular-nums">
                          {d.gas_topup_attempts} 次
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-lg px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td
                          className="max-w-[240px] truncate px-3 py-3 font-mono text-xs"
                          title={
                            d.last_error ||
                            d.risk_reason ||
                            d.sweep_tx_hash ||
                            d.tx_hash
                          }
                        >
                          {d.last_error || d.risk_reason ? (
                            <span className="text-red-600">
                              {d.last_error || d.risk_reason}
                            </span>
                          ) : d.explorer_url ? (
                            <a
                              href={d.explorer_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#141915] hover:underline"
                            >
                              <span>
                                {shortHex(d.sweep_tx_hash || d.tx_hash)}
                              </span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-neutral-500">
                              {shortHex(d.sweep_tx_hash || d.tx_hash)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {badge.isRiskHold ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyDepositId === d.id}
                                onClick={() =>
                                  void handleRiskDecision(d.id, "allow")
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <ShieldCheck className="h-3 w-3" />
                                <span>放行</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyDepositId === d.id}
                                onClick={() =>
                                  void handleRiskDecision(d.id, "block")
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                              >
                                <ShieldX className="h-3 w-3" />
                                <span>拦截</span>
                              </button>
                            </div>
                          ) : badge.canRetry ? (
                            <button
                              type="button"
                              disabled={busyDepositId === d.id}
                              onClick={() => void handleRetrySweep(d.id, false)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141915] hover:bg-neutral-50 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>重试归集</span>
                            </button>
                          ) : badge.canForceSweep ? (
                            <button
                              type="button"
                              disabled={busyDepositId === d.id}
                              onClick={() => void handleRetrySweep(d.id, true)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              <span>强制归集</span>
                            </button>
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-[#eef2ec] bg-[#f8faf7] text-neutral-500">
                  <th className="px-4 py-2.5 font-medium">订单 / 客户</th>
                  <th className="px-3 py-2.5 font-medium">序号</th>
                  <th className="px-3 py-2.5 font-medium">专属子钱包地址</th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    当前未归集
                  </th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    风控扣留
                  </th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    已归集入库
                  </th>
                  <th className="px-3 py-2.5 font-medium">链上资产明细</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f3ee]">
                {visibleChildren.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-12 text-center text-xs text-neutral-400"
                    >
                      {loading ? "加载中…" : "暂无匹配的 HD 子钱包记录"}
                    </td>
                  </tr>
                ) : (
                  visibleChildren.map((w) => {
                    const uncol = Number(w.uncollected_usd || 0);
                    const risk = Number(w.risk_held_usd || 0);
                    const swept = Number(w.swept_usd || 0);
                    const overpaid = Number(w.overpaid_usd || 0);
                    const live = liveBalances[w.derivation_index];
                    const liveSummary = live
                      ? live.length > 0
                        ? live
                            .map(
                              (a) =>
                                `${a.network.toUpperCase()} ${a.token_balance} ${
                                  a.token_symbol
                                }${
                                  Number(a.native_balance) > 0
                                    ? ` (Gas ${a.native_balance} ${a.native_symbol})`
                                    : ""
                                }`
                            )
                            .join(" · ")
                        : "8 条链实时实查：余额为 0"
                      : null;

                    return (
                      <tr
                        key={w.order_id}
                        className="hover:bg-[#fafcf9] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-[#141915]">
                              {w.merchant_order_no}
                            </span>
                            {overpaid > 0.01 && (
                              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                                多付 +${overpaid.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {w.customer_account || "未填邮箱"}
                            {w.plan_name ? ` · ${w.plan_name}` : ""}
                            {` · 应付 $${Number(w.base_amount_usd || 0).toFixed(
                              2
                            )}`}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-neutral-500">
                          #{w.derivation_index}
                        </td>
                        <td className="px-3 py-3">
                          <TableAddressPopover address={w.deposit_address} />
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold tabular-nums">
                          {uncol >= 0.01 ? (
                            <span className="text-amber-600">
                              ${uncol.toFixed(2)}
                            </span>
                          ) : (
                            <span className="font-normal text-neutral-400">
                              $0.00
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {risk >= 0.01 ? (
                            <span className="font-bold text-red-600">
                              ${risk.toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-neutral-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-emerald-700 tabular-nums">
                          ${swept.toFixed(2)}
                        </td>
                        <td
                          className="max-w-[260px] truncate px-3 py-3 font-mono text-xs text-neutral-600"
                          title={liveSummary || w.uncollected_breakdown || "—"}
                        >
                          {liveSummary || w.uncollected_breakdown || "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={refreshingChildIdx === w.derivation_index}
                            onClick={() =>
                              void handleInspectSingleChild(w.derivation_index)
                            }
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-[#dce4d9] bg-white px-2.5 text-[11px] font-medium text-[#141915] hover:bg-neutral-50 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${
                                refreshingChildIdx === w.derivation_index
                                  ? "animate-spin"
                                  : ""
                              }`}
                            />
                            <span>查 8 链余额</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
