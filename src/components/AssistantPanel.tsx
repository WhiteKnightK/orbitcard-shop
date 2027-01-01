"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { ActivationGuideInfo, SubscriptionOrder } from "@/types/subscription";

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

const LOCAL_ORDER_CLAIMS_KEY = "orbitpay.order_claims";

// 【功能】读取本地存储的订单归属权签名 Map（严格校验键值格式防原型链属性注入）
function readSavedOrderClaimsMap(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof window === "undefined") return map;
  try {
    const raw = window.localStorage.getItem(LOCAL_ORDER_CLAIMS_KEY);
    if (!raw) return map;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        const normNo = k.trim().toUpperCase();
        const normTok = typeof v === "string" ? v.trim().toLowerCase() : "";
        if (
          /^OP-[A-Z0-9-]{6,40}$/.test(normNo) &&
          /^[a-f0-9]{24}$/.test(normTok)
        ) {
          map.set(normNo, normTok);
        }
      }
    }
  } catch {}
  return map;
}

// 【功能】保存单笔订单归属权签名到本地（通过 Map 构造消除动态属性注入）
function saveOrderClaimLocally(orderNo: string, claimToken?: string) {
  if (typeof window === "undefined" || !orderNo || !claimToken) return;
  const normNo = orderNo.trim().toUpperCase();
  const normTok = claimToken.trim().toLowerCase();
  if (
    !/^OP-[A-Z0-9-]{6,40}$/.test(normNo) ||
    !/^[a-f0-9]{24}$/.test(normTok)
  ) {
    return;
  }
  try {
    const map = readSavedOrderClaimsMap();
    map.delete(normNo);
    map.set(normNo, normTok);
    const entries = Array.from(map.entries()).slice(-50);
    window.localStorage.setItem(
      LOCAL_ORDER_CLAIMS_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {}
}

// 【功能】从输入的订单号或完整专属激活链接中解析订单号与归属权签名
function parseAssistantOrderInput(raw: string): {
  orderNo: string;
  claimToken?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { orderNo: "" };
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("orderNo=")) {
    try {
      const u = new URL(
        trimmed.startsWith("http")
          ? trimmed
          : `https://local.invalid/${trimmed.replace(/^\/+/, "")}`
      );
      const no = (u.searchParams.get("orderNo") || "").trim().toUpperCase();
      const claim = (u.searchParams.get("claim") || "").trim().toLowerCase();
      if (no) {
        return {
          orderNo: no,
          claimToken: /^[a-f0-9]{24}$/.test(claim) ? claim : undefined,
        };
      }
    } catch {}
  }
  return { orderNo: trimmed.toUpperCase() };
}

// 【功能】按币种最小单位格式化金额显示
function formatMinorAmount(amount: number, currency: string): string {
  const zeroDecimal = ["JPY", "KRW", "VND", "CLP"].includes(
    currency.toUpperCase()
  );
  if (zeroDecimal) return `${amount} ${currency}`;
  return `${(amount / 100).toFixed(2)} ${currency}`;
}

// 【功能】仅面向已付款订单买家的自助售后状态查询与续费开关组件
export function AssistantPanel() {
  const [orderNoInput, setOrderNoInput] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockedOrderNo, setUnlockedOrderNo] = useState<string | null>(null);
  const [unlockedClaimToken, setUnlockedClaimToken] = useState<string>("");
  const [guide, setGuide] = useState<ActivationGuideInfo | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);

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

  const handleUnlockByOrder = async () => {
    const parsedInput = parseAssistantOrderInput(orderNoInput);
    const cleaned = parsedInput.orderNo;
    if (!cleaned) {
      setUnlockError("请先输入本店已付款的 OP- 开头订单号或粘贴跨设备激活链接");
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      const candidateClaim =
        parsedInput.claimToken ||
        readSavedOrderClaimsMap().get(cleaned) ||
        "";
      const res = await fetch(`/api/orders/${encodeURIComponent(cleaned)}`, {
        headers: candidateClaim
          ? { "X-Order-Claim": candidateClaim }
          : undefined,
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        order?: SubscriptionOrder;
        claimVerified?: boolean;
        error?: string;
      };
      if (!res.ok || !json.order) {
        setUnlockError(json.error || "未找到该订单号，请核对后重试");
        return;
      }
      if (!json.order.activationGuide) {
        setUnlockError("该订单尚未完成付款，请先完成订单支付后再使用自助检测");
        return;
      }
      if (!json.claimVerified) {
        setUnlockError(
          "跨设备访问需校验订单归属签名：请在原下单设备上复制「跨设备激活链接」完整粘贴到上方输入框重试，或在原付款浏览器中打开本页"
        );
        return;
      }
      if (parsedInput.claimToken) {
        saveOrderClaimLocally(json.order.orderNo, parsedInput.claimToken);
      }
      setUnlockedOrderNo(json.order.orderNo);
      setUnlockedClaimToken(candidateClaim);
      setGuide(json.order.activationGuide);
    } catch {
      setUnlockError("网络异常，请稍后重试");
    } finally {
      setUnlocking(false);
    }
  };

  const fetchUpgradeQuote = async (
    sessionObj: Record<string, unknown>,
    planCode: string
  ) => {
    if (!unlockedOrderNo) return;
    setLoadingQuote(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upgrade-price",
          orderNo: unlockedOrderNo,
          claimToken:
            unlockedClaimToken ||
            readSavedOrderClaimsMap().get(unlockedOrderNo) ||
            "",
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
    if (!unlockedOrderNo) return;
    if (!sessionInput.trim()) {
      setError("请先粘贴检测资料 JSON");
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(sessionInput) as Record<string, unknown>;
    } catch {
      setError("请输入合法的完整 JSON 对象");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "session",
          orderNo: unlockedOrderNo,
          claimToken:
            unlockedClaimToken ||
            readSavedOrderClaimsMap().get(unlockedOrderNo) ||
            "",
          session: parsed,
        }),
      });
      const json = (await res.json()) as {
        data?: AccountResult;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "查询失败，请核对资料是否有效");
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
    if (!account || !activeSessionObj || !account.accountId || !unlockedOrderNo)
      return;
    setTogglingRenew(true);
    setError(null);
    try {
      const nextEnabled = !account.willRenew;
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auto-renewal",
          orderNo: unlockedOrderNo,
          claimToken:
            unlockedClaimToken ||
            readSavedOrderClaimsMap().get(unlockedOrderNo) ||
            "",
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
    if (!activeSessionObj || !unlockedOrderNo) return;
    setError(null);
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "billing-portal",
        orderNo: unlockedOrderNo,
        claimToken:
          unlockedClaimToken ||
          readSavedOrderClaimsMap().get(unlockedOrderNo) ||
          "",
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
              已购订单售后状态检测
            </h2>
            <p className="mt-0.5 text-xs text-[var(--v-fg-muted)]">
              验证本店已付款订单号后，可自助查询当前订阅到期时间、管理自动续费与查看升级差价
            </p>
          </div>
        </div>

        {!unlockedOrderNo ? (
          <div className="mt-3 space-y-4">
            <div className="v-surface-subtle rounded-2xl p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--v-fg)]">
                <Lock className="h-3.5 w-3.5 text-[var(--v-accent)]" />
                <span>
                  原付款浏览器输入订单号（OP- 开头），或跨设备直接粘贴「专属激活链接」解锁售后检测
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--v-fg-faint)]" />
                  <input
                    type="text"
                    value={orderNoInput}
                    onChange={(e) => setOrderNoInput(e.target.value)}
                    placeholder="粘贴跨设备激活链接，或原浏览器输入 OP-XXXXXX-..."
                    className="v-surface-muted w-full rounded-xl py-2.5 pr-3 pl-10 font-mono text-xs text-[var(--v-fg)] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => void handleUnlockByOrder()}
                  className="v-pill-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                >
                  {unlocking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>验证已购订单</span>
                </button>
              </div>
              {unlockError && (
                <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{unlockError}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <div className="mb-3 flex items-center justify-between rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700">
              <span>已验证订单：{unlockedOrderNo}</span>
              <button
                type="button"
                onClick={() => {
                  setUnlockedOrderNo(null);
                  setUnlockedClaimToken("");
                  setGuide(null);
                  setAccount(null);
                  setActiveSessionObj(null);
                }}
                className="font-semibold underline"
              >
                切换订单
              </button>
            </div>

            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--v-fg)]">
                粘贴 {guide?.credentialTitle || "自助检测资料"}
              </label>
              <div className="flex items-center gap-1.5">
                {guide?.quickLinkUrl && (
                  <a
                    href={guide.quickLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="v-badge-sage inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>{guide.quickLinkLabel || "一键跳转获取"}</span>
                  </a>
                )}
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
              placeholder={guide?.credentialPlaceholder || "粘贴完整 JSON 文本"}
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
              <span>查询订阅状态与升级差价</span>
            </button>
          </div>
        )}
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
              清除结果
            </button>
          )}
        </div>

        {!account ? (
          <div className="v-surface-subtle mt-6 rounded-2xl border-dashed px-4 py-10 text-center text-xs text-[var(--v-fg-muted)]">
            验证本店已付款订单号并提交查询后，将实时展示套餐档位、到期时间、自动续费状态及升级补差价。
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
