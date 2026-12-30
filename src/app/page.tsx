"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AssistantPanel } from "@/components/AssistantPanel";
import { OrdersPanel } from "@/components/OrdersPanel";
import { SubscribeWorkbench } from "@/components/SubscribeWorkbench";
import { SupportChatWidget } from "@/components/SupportChatWidget";
import { TopNav } from "@/components/TopNav";
import { CATALOG_PLANS } from "@/lib/catalog";
import {
  NavTab,
  PlanItem,
  RegionOption,
  SubscriptionOrder,
} from "@/types/subscription";

interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

interface PaymentSessionInfo {
  provider: string;
  mode: "hook_placeholder" | "epay_redirect";
  orderNo: string;
  amountCny: number;
  alipayUrl?: string;
  wxpayUrl?: string;
  allowMockPayment: boolean;
  webhookEndpoint: string;
  note: string;
}

const LOCAL_ORDERS_KEY = "orbitpay.my_order_nos";
const LOCAL_ORDER_CLAIMS_KEY = "orbitpay.order_claims";

// 【功能】读取浏览器本地保存的订单归属权凭证表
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

// 【功能】保存单笔订单的归属权凭证到浏览器本地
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

// 【功能】读取浏览器本地保存的订单号列表
function readSavedOrderNos(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// 【功能】将新订单号追加保存到浏览器本地
function saveOrderNoLocally(orderNo: string) {
  if (typeof window === "undefined") return;
  try {
    const existing = readSavedOrderNos();
    const next = [orderNo, ...existing.filter((x) => x !== orderNo)].slice(0, 50);
    window.localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(next));
  } catch {
  }
}

// 【功能】从浏览器本地移除已取消或失效的历史订单记录
function removeOrderNoLocally(orderNo: string) {
  if (typeof window === "undefined" || !orderNo) return;
  try {
    const next = readSavedOrderNos().filter((x) => x !== orderNo);
    window.localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(next));
    const claims = readSavedOrderClaims();
    if (orderNo in claims) {
      delete claims[orderNo];
      window.localStorage.setItem(LOCAL_ORDER_CLAIMS_KEY, JSON.stringify(claims));
    }
  } catch {
  }
}

// 【功能】对接真实后端 API 的主页面容器与订单轮询控制器
export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("subscribe");
  const [apiMode, setApiMode] = useState<"live" | "demo" | "fallback">("demo");
  const [plans, setPlans] = useState<PlanItem[]>(CATALOG_PLANS);
  const [orders, setOrders] = useState<SubscriptionOrder[]>([]);
  const [activeOrderNo, setActiveOrderNo] = useState<string | null>(null);
  const [activePaymentSession, setActivePaymentSession] =
    useState<PaymentSessionInfo | null>(null);
  const [siteContacts, setSiteContacts] = useState<SiteContactItem[]>([]);
  const [epayConfigured, setEpayConfigured] = useState<boolean>(false);
  const [epayChannels, setEpayChannels] = useState<Array<"alipay" | "wxpay">>([
    "alipay",
  ]);
  const [cryptoConfigured, setCryptoConfigured] = useState<boolean>(false);
  const [siteAllowMockPayment, setSiteAllowMockPayment] =
    useState<boolean>(false);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [payingOrder, setPayingOrder] = useState(false);
  const [cancellingOrderNo, setCancellingOrderNo] = useState<string | null>(null);

  const trackEvent = useCallback(
    (payload: {
      eventType: "page_view" | "view_plan";
      serviceCode?: PlanItem["serviceCode"];
      planType?: string;
      planName?: string;
      paymentRegion?: string;
    }) => {
      void fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, path: "/" }),
      }).catch(() => {
        // Ignore analytics failure
      });
    },
    []
  );

  const upsertOrder = useCallback((order: SubscriptionOrder) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderNo === order.orderNo);
      if (exists) {
        return prev.map((o) => (o.orderNo === order.orderNo ? order : o));
      }
      return [order, ...prev];
    });
  }, []);

  // Load live catalog, site contacts, and saved orders on initial mount
  useEffect(() => {
    trackEvent({ eventType: "page_view" });

    fetch("/api/site-config", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (data: {
          contacts?: SiteContactItem[];
          epayConfigured?: boolean;
          epayChannels?: Array<"alipay" | "wxpay">;
          cryptoConfigured?: boolean;
          allowMockPayment?: boolean;
        }) => {
          if (Array.isArray(data.contacts)) {
            setSiteContacts(data.contacts);
          }
          if (typeof data.epayConfigured === "boolean") {
            setEpayConfigured(data.epayConfigured);
          }
          if (Array.isArray(data.epayChannels) && data.epayChannels.length > 0) {
            setEpayChannels(data.epayChannels);
          }
          if (typeof data.cryptoConfigured === "boolean") {
            setCryptoConfigured(data.cryptoConfigured);
          }
          if (typeof data.allowMockPayment === "boolean") {
            setSiteAllowMockPayment(data.allowMockPayment);
          }
        }
      )
      .catch(() => {
        // Ignore site config error
      });

    fetch("/api/catalog")
      .then((r) => r.json())
      .then((data: { mode?: "live" | "demo" | "fallback"; plans?: PlanItem[] }) => {
        if (data.mode) setApiMode(data.mode);
        if (Array.isArray(data.plans) && data.plans.length > 0) {
          setPlans(data.plans);
        }
      })
      .catch(() => {
        // Keep local catalog fallback
      });

    const savedNos = readSavedOrderNos();
    const url =
      savedNos.length > 0
        ? `/api/orders?orderNos=${encodeURIComponent(savedNos.join(","))}`
        : "/api/orders";
    fetch(url)
      .then((r) => r.json())
      .then((data: { orders?: SubscriptionOrder[] }) => {
        if (Array.isArray(data.orders)) {
          setOrders(data.orders);
        }
      })
      .catch(() => {
        // Ignore initial load error
      });

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const paidNo = sp.get("paidOrderNo")?.trim();
      if (paidNo) {
        saveOrderNoLocally(paidNo);
        setActiveOrderNo(paidNo);
        void syncSingleOrder(paidNo, true);
        sp.delete("paidOrderNo");
        const cleanQs = sp.toString();
        const cleanUrl = `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", cleanUrl);
      }
    }
  }, []);

  const activeOrder = useMemo(() => {
    if (!activeOrderNo) return null;
    return orders.find((o) => o.orderNo === activeOrderNo) ?? null;
  }, [orders, activeOrderNo]);

  const pendingCount = useMemo(() => {
    return orders.filter(
      (o) =>
        o.status === "pending_payment" ||
        o.status === "awaiting_credential" ||
        o.status === "queued" ||
        o.status === "processing" ||
        o.status === "awaiting_captcha" ||
        o.status === "captcha_submitted"
    ).length;
  }, [orders]);

  const syncSingleOrder = useCallback(
    async (orderNo: string, force = false) => {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}${force ? "?force=1" : ""}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { order?: SubscriptionOrder };
      if (data.order) upsertOrder(data.order);
    },
    [upsertOrder]
  );

  // Automatic polling while awaiting EPay scan or upstream fulfillment
  useEffect(() => {
    if (!activeOrder) return;
    const isWaitingEpay =
      activeOrder.status === "pending_payment" &&
      (epayConfigured ||
        cryptoConfigured ||
        (activePaymentSession?.mode === "epay_redirect" &&
          activePaymentSession.orderNo === activeOrder.orderNo));
    const shouldPoll =
      isWaitingEpay ||
      activeOrder.status === "processing" ||
      activeOrder.status === "queued" ||
      activeOrder.status === "awaiting_captcha" ||
      activeOrder.status === "captcha_submitted";
    if (!shouldPoll) return;

    const timer = setInterval(
      () => {
        void syncSingleOrder(activeOrder.orderNo);
      },
      isWaitingEpay ? 3_000 : 5_000
    );
    return () => clearInterval(timer);
  }, [activeOrder, activePaymentSession, epayConfigured, cryptoConfigured, syncSingleOrder]);

  const handleCreateOrder = async (payload: {
    plan: PlanItem;
    region: RegionOption;
    totalPriceCny: number;
    seatQuantity?: number;
    seatConfiguration?: string;
    credentialRaw?: string;
  }): Promise<SubscriptionOrder | null> => {
    setSubmittingOrder(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceCode: payload.plan.serviceCode,
          planType: payload.plan.type,
          planName: `${
            payload.plan.serviceCode === "chatgpt"
              ? "ChatGPT"
              : payload.plan.serviceCode === "grok"
              ? "Grok"
              : "Google One"
          } ${payload.plan.name}`,
          paymentRegion: payload.region.code,
          amountCny: payload.totalPriceCny,
          estimatedUsd: payload.region.refUsd,
          seatQuantity: payload.seatQuantity,
          seatConfiguration: payload.seatConfiguration,
          sessionJson: payload.credentialRaw || undefined,
          authorized: true,
        }),
      });
      const data = (await res.json()) as {
        order?: SubscriptionOrder;
        paymentSession?: PaymentSessionInfo;
        claimToken?: string;
        error?: string;
      };
      if (!res.ok || !data.order) {
        alert(data.error || "创建订单失败");
        return null;
      }
      saveOrderNoLocally(data.order.orderNo);
      saveOrderClaimLocally(data.order.orderNo, data.claimToken);
      upsertOrder(data.order);
      setActivePaymentSession(data.paymentSession ?? null);
      setActiveOrderNo(data.order.orderNo);
      return data.order;
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleActivateOrder = async (
    orderNo: string,
    credentialRaw: string
  ): Promise<{ ok: boolean; error?: string }> => {
    setPayingOrder(true);
    try {
      const claimToken = readSavedOrderClaims()[orderNo];
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}/activate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionJson: credentialRaw, claimToken }),
        }
      );
      const data = (await res.json()) as {
        order?: SubscriptionOrder;
        error?: string;
      };
      if (!res.ok || !data.order) {
        return { ok: false, error: data.error || "激活提交失败，请检查凭证格式" };
      }
      upsertOrder(data.order);
      setTimeout(() => {
        void syncSingleOrder(orderNo);
      }, 2_000);
      return { ok: true };
    } finally {
      setPayingOrder(false);
    }
  };

  const handleRedeemCode = async (payload: {
    code: string;
    credentialRaw: string;
    paymentRegion?: string;
  }): Promise<SubscriptionOrder | null> => {
    setSubmittingOrder(true);
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: payload.code,
          sessionJson: payload.credentialRaw,
          paymentRegion: payload.paymentRegion,
          authorized: true,
        }),
      });
      const data = (await res.json()) as {
        order?: SubscriptionOrder;
        claimToken?: string;
        error?: string;
      };
      if (!res.ok || !data.order) {
        alert(data.error || "卡密兑换失败");
        return null;
      }
      saveOrderNoLocally(data.order.orderNo);
      saveOrderClaimLocally(data.order.orderNo, data.claimToken);
      upsertOrder(data.order);
      setActiveOrderNo(data.order.orderNo);
      setTimeout(() => {
        void syncSingleOrder(data.order!.orderNo);
      }, 2_000);
      return data.order;
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleConfirmPayment = async (orderNo: string) => {
    setPayingOrder(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNo)}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        order?: SubscriptionOrder;
        error?: string;
      };
      if (!res.ok || !data.order) {
        alert(data.error || "支付履约失败");
        return;
      }
      upsertOrder(data.order);
      // Kick off an early status check after 2 seconds
      setTimeout(() => {
        void syncSingleOrder(orderNo);
      }, 2_000);
    } finally {
      setPayingOrder(false);
    }
  };

  const handleCompleteCaptcha = async (orderNo: string, url: string) => {
    if (/^https:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    if (apiMode !== "live") {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNo)}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete_demo_captcha" }),
      });
      const data = (await res.json()) as { order?: SubscriptionOrder };
      if (data.order) upsertOrder(data.order);
      setTimeout(() => {
        void syncSingleOrder(orderNo, true);
      }, 1_800);
    }
  };

  const handleSearchRemoteOrder = async (query: string) => {
    const res = await fetch(`/api/orders?q=${encodeURIComponent(query)}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { orders?: SubscriptionOrder[] };
    if (Array.isArray(data.orders)) {
      for (const order of data.orders) {
        upsertOrder(order);
      }
    }
  };

  const handleRemoveOrderLocally = useCallback((orderNo: string) => {
    removeOrderNoLocally(orderNo);
    setOrders((prev) => prev.filter((o) => o.orderNo !== orderNo));
    setActiveOrderNo((prev) => (prev === orderNo ? null : prev));
    setActivePaymentSession((prev) =>
      prev && prev.orderNo === orderNo ? null : prev
    );
  }, []);

  const handleCancelOrder = useCallback(
    async (orderNo: string) => {
      if (!orderNo) return;
      setCancellingOrderNo(orderNo);
      try {
        const claimToken = readSavedOrderClaims()[orderNo];
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderNo)}/cancel`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ claimToken }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          alreadyPaid?: boolean;
          order?: SubscriptionOrder;
          error?: string;
        };

        if (data.alreadyPaid && data.order) {
          upsertOrder(data.order);
          setActiveOrderNo(data.order.orderNo);
          setActiveTab("subscribe");
          alert(
            data.error ||
              "检测到该订单已完成支付，系统已自动进入填写凭证激活步骤"
          );
          return;
        }

        if (res.ok && data.order) {
          upsertOrder(data.order);
          setActiveOrderNo((prev) => (prev === orderNo ? null : prev));
          setActivePaymentSession((prev) =>
            prev && prev.orderNo === orderNo ? null : prev
          );
          return;
        }

        if (res.status === 403 || res.status === 404) {
          const localTarget = orders.find((o) => o.orderNo === orderNo);
          if (!localTarget || localTarget.status === "pending_payment") {
            handleRemoveOrderLocally(orderNo);
            return;
          }
        }

        if (data.order) {
          upsertOrder(data.order);
        }
        alert(data.error || "取消订单失败，请稍后重试");
      } finally {
        setCancellingOrderNo((prev) => (prev === orderNo ? null : prev));
      }
    },
    [orders, upsertOrder, handleRemoveOrderLocally]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f7f3]">
      <TopNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        pendingCount={pendingCount}
        apiMode={apiMode}
      />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-2 pb-16 sm:px-6">
        {activeTab === "subscribe" && (
          <SubscribeWorkbench
            plans={plans}
            apiMode={apiMode}
            onGoOrders={() => setActiveTab("orders")}
            onCreateOrder={handleCreateOrder}
            onRedeemCode={handleRedeemCode}
            onTrackPlanView={(plan, regionCode) =>
              trackEvent({
                eventType: "view_plan",
                serviceCode: plan.serviceCode,
                planType: plan.type,
                planName: plan.name,
                paymentRegion: regionCode,
              })
            }
            activeOrder={activeOrder}
            epayConfigured={epayConfigured}
            epayChannels={epayChannels}
            cryptoConfigured={cryptoConfigured}
            siteAllowMockPayment={siteAllowMockPayment}
            paymentSession={
              activePaymentSession &&
              activeOrder &&
              activePaymentSession.orderNo === activeOrder.orderNo
                ? activePaymentSession
                : null
            }
            submittingOrder={submittingOrder}
            payingOrder={payingOrder}
            onDismissActiveOrder={() => {
              setActiveOrderNo(null);
              setActivePaymentSession(null);
            }}
            onCancelOrder={handleCancelOrder}
            cancellingOrderNo={cancellingOrderNo}
            onConfirmPayment={handleConfirmPayment}
            onActivateOrder={handleActivateOrder}
            onCompleteCaptcha={handleCompleteCaptcha}
          />
        )}

        {activeTab === "orders" && (
          <OrdersPanel
            orders={orders}
            onResumePayment={(orderNo) => {
              setActiveOrderNo(orderNo);
              setActiveTab("subscribe");
            }}
            onCancelOrder={handleCancelOrder}
            onRemoveOrder={handleRemoveOrderLocally}
            cancellingOrderNo={cancellingOrderNo}
            onRefreshOrder={(orderNo) => syncSingleOrder(orderNo, true)}
            onSearchRemoteOrder={handleSearchRemoteOrder}
            onCompleteCaptcha={handleCompleteCaptcha}
          />
        )}

        {activeTab === "assistant" && <AssistantPanel />}
      </main>

      {siteContacts.length > 0 && (
        <footer className="border-t border-[#e6ebe3] bg-white/80">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-neutral-600 sm:px-6">
            <span className="font-semibold text-[#141915]">平台联系方式</span>
            <div className="flex flex-wrap items-center gap-2">
              {siteContacts.map((c) => {
                const isUrl = /^https?:\/\//i.test(c.value);
                if (isUrl) {
                  return (
                    <a
                      key={c.id}
                      href={c.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4d9] bg-[#f8faf7] px-3 py-1 text-xs font-medium text-[#141915] transition hover:border-emerald-500 hover:bg-emerald-50"
                    >
                      <span>{c.label}</span>
                      {c.note && (
                        <span className="text-[11px] text-neutral-400">
                          · {c.note}
                        </span>
                      )}
                    </a>
                  );
                }
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(c.value);
                      setCopiedContactId(c.id);
                      setTimeout(() => setCopiedContactId(null), 1500);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4d9] bg-[#f8faf7] px-3 py-1 text-xs text-[#141915] transition hover:border-emerald-500 hover:bg-emerald-50"
                  >
                    <span className="font-medium">{c.label}：</span>
                    <span className="font-mono">{c.value}</span>
                    {copiedContactId === c.id && (
                      <span className="text-[10px] font-semibold text-emerald-700">
                        已复制
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </footer>
      )}

      <SupportChatWidget
        latestOrderNo={orders[0]?.orderNo}
        contacts={siteContacts}
      />
    </div>
  );
}
