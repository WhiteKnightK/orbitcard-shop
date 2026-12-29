"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Loader2,
  Search,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";

interface AccountResult {
  email: string;
  accountId?: string;
  plan: string;
  active: boolean | null;
  willRenew: boolean | null;
  expiresAt?: string;
  currency?: string;
}

interface UpgradeQuoteResult {
  targetPlan: string;
  currency: string;
  amountDue: number;
}

const TARGET_UPGRADES = [
  { code: "chatgptplusplan", label: "ChatGPT Plus" },
  { code: "chatgptprolite", label: "ChatGPT Pro $100" },
  { code: "chatgptpro", label: "ChatGPT Pro $200" },
  { code: "chatgptpromax", label: "ChatGPT Pro $500" },
];

// 【功能】按币种最小单位格式化金额显示（如 USD 18000 -> 180.00）
function formatMinorAmount(amount: number, currency: string): string {
  const zeroDecimal = ["JPY", "KRW", "VND", "CLP"].includes(
    currency.toUpperCase()
  );
  if (zeroDecimal) return `${amount} ${currency}`;
  return `${(amount / 100).toFixed(2)} ${currency}`;
}

// 【功能】对接真实后端 /api/assistant 的 ChatGPT 账号小助手组件
export function AssistantPanel() {
  const [sessionInput, setSessionInput] = useState("");
  const [activeSessionObj, setActiveSessionObj] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [loading, setLoading] = useState(false);
  const [togglingRenew, setTogglingRenew] = useState(false);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [account, setAccount] = useState<AccountResult | null>(null);
  const [targetPlan, setTargetPlan] = useState("chatgptpro");
  const [quote, setQuote] = useState<UpgradeQuoteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchUpgradeQuote = async (
    sessionObj: Record<string, unknown>,
    planCode: string
  ) => {
    setLoadingQuote(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upgrade-price",
          session: sessionObj,
          targetPlan: planCode,
        }),
      });
      const json = (await res.json()) as {
        data?: UpgradeQuoteResult;
        error?: string;
      };
      if (res.ok && json.data) {
        setQuote(json.data);
      } else {
        setQuote(null);
        if (json.error) setError(json.error);
      }
    } finally {
      setLoadingQuote(false);
    }
  };

  const handleQueryAccount = async () => {
    if (!sessionInput.trim()) {
      setError("请先粘贴 ChatGPT Session JSON");
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(sessionInput) as Record<string, unknown>;
    } catch {
      setError("请输入合法的完整 Session JSON 对象");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "session", session: parsed }),
      });
      const json = (await res.json()) as {
        data?: AccountResult;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "查询失败，请检查 Session 是否有效");
        return;
      }

      setAccount(json.data);
      setActiveSessionObj(parsed);
      // Clear visible input per Orbitcard security guideline
      setSessionInput("");
      await fetchUpgradeQuote(parsed, targetPlan);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAutoRenewal = async () => {
    if (!account || !activeSessionObj || !account.accountId) return;
    setTogglingRenew(true);
    setError(null);
    try {
      const nextEnabled = !account.willRenew;
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auto-renewal",
          session: activeSessionObj,
          accountId: account.accountId,
          enabled: nextEnabled,
        }),
      });
      const json = (await res.json()) as {
        data?: AccountResult;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "修改自动续费失败");
        return;
      }
      setAccount(json.data);
    } finally {
      setTogglingRenew(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    if (!activeSessionObj) return;
    setError(null);
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "billing-portal",
        session: activeSessionObj,
      }),
    });
    const json = (await res.json()) as {
      data?: { url?: string };
      error?: string;
    };
    if (!res.ok || !json.data?.url || !/^https:\/\//i.test(json.data.url)) {
      setError(json.error || "获取账单中心链接失败");
      return;
    }
    window.open(json.data.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="soft-card rounded-3xl p-5 sm:p-6 lg:col-span-7">
        <div className="flex items-center gap-3 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#141915]">
              ChatGPT 账号小助手
            </h2>
            <p className="text-xs text-neutral-500">
              实时查询当前会员状态、预览升级补差价、开关自动续费与打开账单中心（凭据不落盘）
            </p>
          </div>
        </div>

        <div className="mt-2">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-[#141915]">
              粘贴 ChatGPT Session JSON
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  const text = await navigator.clipboard.readText();
                  if (text) setSessionInput(text);
                } catch {
                  setError("无法读取剪贴板，请手动粘贴");
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e4e9e1] bg-[#f8faf7] px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-[#eef2ec]"
            >
              <ClipboardPaste className="h-3 w-3" />
              <span>粘贴</span>
            </button>
          </div>

          <textarea
            rows={5}
            value={sessionInput}
            onChange={(e) => setSessionInput(e.target.value)}
            placeholder='{"user":{"email":"you@example.com"},"accessToken":"..."}'
            className="w-full rounded-2xl border border-[#e3e8e0] bg-[#fafcf9] p-3.5 font-mono text-xs text-[#141915] focus:border-emerald-500 focus:bg-white focus:outline-none"
          />

          {error && (
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleQueryAccount()}
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[#141915] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            <span>查询账号状态与升级差价</span>
          </button>
        </div>
      </section>

      <aside className="mint-summary-card rounded-3xl border border-[#d6e8da] p-5 sm:p-6 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#141915]">查询结果</h3>
          {account && (
            <button
              type="button"
              onClick={() => {
                setAccount(null);
                setActiveSessionObj(null);
                setQuote(null);
              }}
              className="text-xs text-neutral-500 hover:text-neutral-800"
            >
              清除凭据
            </button>
          )}
        </div>

        {!account ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#c7decb] bg-white/60 px-4 py-10 text-center text-xs text-neutral-500">
            在左侧粘贴 Session JSON 后点击查询，将实时展示套餐档位、到期时间、自动续费开关及升级补差价。
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-white/80 bg-white/85 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-[#141915]">
                  {account.email}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {(account.plan || "free").toUpperCase()}
                </span>
              </div>
              <div className="mt-3 space-y-1.5 text-neutral-600">
                <div className="flex justify-between">
                  <span>到期 / 续费时间</span>
                  <span className="font-mono text-[#141915]">
                    {account.expiresAt || "-"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>结算币种</span>
                  <span className="font-semibold text-[#141915]">
                    {account.currency || "-"}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-3">
                <span className="font-medium text-neutral-700">自动续费</span>
                <button
                  type="button"
                  disabled={togglingRenew || !account.accountId}
                  onClick={() => void handleToggleAutoRenewal()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                >
                  {togglingRenew ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : account.willRenew ? (
                    <>
                      <ToggleRight className="h-5 w-5 text-emerald-600" />
                      <span>已开启</span>
                    </>
                  ) : (
                    <>
                      <ToggleLeft className="h-5 w-5 text-neutral-400" />
                      <span className="text-neutral-500">已关闭</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-white/80 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[#141915]">
                <span>升级补差价预览</span>
                {loadingQuote && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {TARGET_UPGRADES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setTargetPlan(item.code);
                      if (activeSessionObj) {
                        void fetchUpgradeQuote(activeSessionObj, item.code);
                      }
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      targetPlan === item.code
                        ? "bg-[#141915] text-white"
                        : "bg-[#f0f4ef] text-neutral-700 hover:bg-[#e5ece3]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-baseline justify-between border-t border-neutral-100 pt-3">
                <span className="text-xs text-neutral-500">官方预计应付差价</span>
                <span className="text-lg font-bold tabular-nums text-emerald-800">
                  {quote
                    ? formatMinorAmount(quote.amountDue, quote.currency)
                    : "-"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleOpenBillingPortal()}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#cfe2d3] bg-white/80 py-2.5 text-xs font-medium text-neutral-700 transition hover:bg-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>打开官方账单中心</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
