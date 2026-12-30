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

// 【功能】按币种最小单位格式化金额显示
function formatMinorAmount(amount: number, currency: string): string {
  const zeroDecimal = ["JPY", "KRW", "VND", "CLP"].includes(
    currency.toUpperCase()
  );
  if (zeroDecimal) return `${amount} ${currency}`;
  return `${(amount / 100).toFixed(2)} ${currency}`;
}

// 【功能】对接真实后端 /api/assistant 的 ChatGPT 账号检测组件（iOS 风格）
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
      <section className="ios-card rounded-[28px] p-5 sm:p-7 lg:col-span-7">
        <div className="flex items-center gap-3.5 pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-[var(--v-accent-soft)] text-[var(--v-accent)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--v-fg)]">
              ChatGPT 账号状态检测
            </h2>
            <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
              实时查询当前会员档位、到期时间、开关自动续费与打开官方账单中心（凭据不落盘）
            </p>
          </div>
        </div>

        <div className="mt-2">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--v-fg)]">
              粘贴 ChatGPT Session JSON
            </label>
            <div className="flex items-center gap-1.5">
              <a
                href="https://chatgpt.com/api/auth/session"
                target="_blank"
                rel="noopener noreferrer"
                className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              >
                <ExternalLink className="h-3 w-3" />
                <span>一键跳转获取</span>
              </a>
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
                className="v-surface-muted inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--v-fg)]"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>粘贴</span>
              </button>
            </div>
          </div>

          <textarea
            rows={5}
            value={sessionInput}
            onChange={(e) => setSessionInput(e.target.value)}
            placeholder='{"user":{"email":"you@example.com"},"accessToken":"..."}'
            className="v-surface-subtle w-full rounded-2xl p-3.5 font-mono text-xs text-[var(--v-fg)] placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none"
          />

          {error && (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleQueryAccount()}
            className="v-pill-primary mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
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

      <aside className="ios-card rounded-[28px] p-5 sm:p-7 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold tracking-tight text-[var(--v-fg)]">
            检测结果
          </h3>
          {account && (
            <button
              type="button"
              onClick={() => {
                setAccount(null);
                setActiveSessionObj(null);
                setQuote(null);
              }}
              className="text-xs text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
            >
              清除凭据
            </button>
          )}
        </div>

        {!account ? (
          <div className="v-surface-subtle mt-6 rounded-2xl border-dashed px-4 py-10 text-center text-xs text-[var(--v-fg-muted)]">
            在左侧粘贴 Session JSON 后点击查询，将实时展示套餐档位、到期时间、自动续费开关及升级补差价。
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="v-surface-subtle rounded-2xl p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-[var(--v-fg)]">
                  {account.email}
                </span>
                <span className="v-badge-sage inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold">
                  <CheckCircle2 className="h-3 w-3" />
                  {(account.plan || "free").toUpperCase()}
                </span>
              </div>
              <div className="mt-3 space-y-1.5 text-[var(--v-fg-muted)]">
                <div className="flex justify-between">
                  <span>到期 / 续费时间</span>
                  <span className="font-mono text-[var(--v-fg)]">
                    {account.expiresAt || "-"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>结算币种</span>
                  <span className="font-semibold text-[var(--v-fg)]">
                    {account.currency || "-"}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[var(--v-border)] pt-3">
                <span className="font-medium text-[var(--v-fg)]">自动续费</span>
                <button
                  type="button"
                  disabled={togglingRenew || !account.accountId}
                  onClick={() => void handleToggleAutoRenewal()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500 disabled:opacity-50"
                >
                  {togglingRenew ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : account.willRenew ? (
                    <>
                      <ToggleRight className="h-5 w-5" />
                      <span>已开启</span>
                    </>
                  ) : (
                    <>
                      <ToggleLeft className="h-5 w-5 text-[var(--v-fg-faint)]" />
                      <span className="text-[var(--v-fg-muted)]">已关闭</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="v-surface-subtle rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--v-fg)]">
                <span>升级补差价预览</span>
                {loadingQuote && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--v-fg-muted)]" />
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
                        ? "v-pill-primary font-semibold"
                        : "v-surface-muted text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-baseline justify-between border-t border-[var(--v-border)] pt-3">
                <span className="text-xs text-[var(--v-fg-muted)]">
                  官方预计应付差价
                </span>
                <span className="text-lg font-bold tracking-tight tabular-nums text-[var(--v-fg)]">
                  {quote
                    ? formatMinorAmount(quote.amountDue, quote.currency)
                    : "-"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleOpenBillingPortal()}
              className="v-surface-muted flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-medium text-[var(--v-fg)] transition hover:opacity-85"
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
