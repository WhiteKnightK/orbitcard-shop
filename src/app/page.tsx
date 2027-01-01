"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AssistantPanel } from "@/components/AssistantPanel";
import { OrdersPanel } from "@/components/OrdersPanel";
import { SubscribeWorkbench } from "@/components/SubscribeWorkbench";
import { SupportChatWidget } from "@/components/SupportChatWidget";
import { TopNav, UiThemePreset } from "@/components/TopNav";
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
const LEGACY_USER_THEME_KEY = "orbitpay.user_theme_v2";
const LOCAL_BRANDING_CACHE_KEY = "orbitpay.site_branding_v2";

interface SiteBrandingInfo {
  brandName: string;
  logoUrl: string;
  defaultTheme: UiThemePreset;
  mascotUrl?: string;
  mascotGreeting?: string;
}

// 【功能】校验主题标识是否合法
function isValidThemePreset(val: unknown): val is UiThemePreset {
  return (
    val === "obsidian" ||
    val === "stone" ||
    val === "emerald" ||
    val === "dafeiyu"
  );
}

// 【功能】读取浏览器本地保存的订单归属权凭证 Map（严格校验键值格式防原型链属性注入）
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

// 【功能】保存单笔订单的归属权凭证到浏览器本地（通过 Map 构造消除动态属性注入）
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

// 【功能】从输入的订单号或完整跨设备激活链接中解析订单号与归属权签名
function parseOrderOrActivateLink(raw: string): {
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
  const normNo = orderNo.trim().toUpperCase();
  try {
    const next = readSavedOrderNos().filter(
      (x) => x.trim().toUpperCase() !== normNo
    );
    window.localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(next));
    const map = readSavedOrderClaimsMap();
    if (map.delete(normNo)) {
      window.localStorage.setItem(
        LOCAL_ORDER_CLAIMS_KEY,
        JSON.stringify(Object.fromEntries(map.entries()))
      );
    }
  } catch {}
}

// 【功能】对接真实后端 API 的主页面容器与订单轮询控制器
export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NavTab>("subscribe");
  const [apiMode, setApiMode] = useState<"live" | "demo" | "fallback">("demo");
  const [plans, setPlans] = useState<PlanItem[]>(CATALOG_PLANS);
  const [orders, setOrders] = useState<SubscriptionOrder[]>([]);
  const [sessionClaims, setSessionClaims] = useState<Map<string, string>>(
    () => new Map()
  );

  const rememberOrderClaim = useCallback(
    (orderNo: string, claimToken?: string) => {
      if (!orderNo || !claimToken) return;
      const normNo = orderNo.trim().toUpperCase();
      const normTok = claimToken.trim().toLowerCase();
      if (
        !/^OP-[A-Z0-9-]{6,40}$/.test(normNo) ||
        !/^[a-f0-9]{24}$/.test(normTok)
      ) {
        return;
      }
      saveOrderClaimLocally(normNo, normTok);
      setSessionClaims((prev) => {
        const next = new Map(prev);
        next.set(normNo, normTok);
        return next;
      });
    },
    []
  );

  const resolveOrderClaim = useCallback(
    (orderNo: string, explicitClaim?: string): string => {
      const normNo = (orderNo || "").trim().toUpperCase();
      if (explicitClaim && /^[a-f0-9]{24}$/i.test(explicitClaim.trim())) {
        return explicitClaim.trim().toLowerCase();
      }
      return (
        sessionClaims.get(normNo) ||
        readSavedOrderClaimsMap().get(normNo) ||
        ""
      );
    },
    [sessionClaims]
  );

  const buildSignedActivateHref = useCallback(
    (orderNo: string, explicitClaim?: string): string => {
      const normNo = orderNo.trim().toUpperCase();
      const claim = resolveOrderClaim(normNo, explicitClaim);
      const base = `/activate?orderNo=${encodeURIComponent(normNo)}`;
      return claim ? `${base}&claim=${encodeURIComponent(claim)}` : base;
    },
    [resolveOrderClaim]
  );
  const [activeOrderNo, setActiveOrderNo] = useState<string | null>(null);
  const [activePaymentSession, setActivePaymentSession] =
    useState<PaymentSessionInfo | null>(null);
  const [siteContacts, setSiteContacts] = useState<SiteContactItem[]>([]);
  const [epayConfigured, setEpayConfigured] = useState<boolean>(false);
  const [epayChannels, setEpayChannels] = useState<Array<"alipay" | "wxpay">>([
    "alipay",
  ]);
  const [cryptoConfigured, setCryptoConfigured] = useState<boolean>(false);
  const [aiSupportEnabled, setAiSupportEnabled] = useState<boolean>(false);
  const [siteAllowMockPayment, setSiteAllowMockPayment] =
    useState<boolean>(false);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [payingOrder, setPayingOrder] = useState(false);
  const [cancellingOrderNo, setCancellingOrderNo] = useState<string | null>(null);
  const [theme, setTheme] = useState<UiThemePreset>("stone");
  const [siteBranding, setSiteBranding] = useState<SiteBrandingInfo>({
    brandName: "",
    logoUrl: "",
    defaultTheme: "stone",
  });
  const [redeemModalTrigger, setRedeemModalTrigger] = useState<number>(0);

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
          branding?: {
            brandName?: string;
            logoUrl?: string;
            defaultTheme?: string;
            mascotUrl?: string;
            mascotGreeting?: string;
          };
          contacts?: SiteContactItem[];
          epayConfigured?: boolean;
          epayChannels?: Array<"alipay" | "wxpay">;
          cryptoConfigured?: boolean;
          aiSupportEnabled?: boolean;
          allowMockPayment?: boolean;
        }) => {
          if (data.branding && typeof data.branding === "object") {
            const nextBranding: SiteBrandingInfo = {
              brandName:
                typeof data.branding.brandName === "string"
                  ? data.branding.brandName
                  : "",
              logoUrl:
                typeof data.branding.logoUrl === "string"
                  ? data.branding.logoUrl
                  : "",
              defaultTheme: isValidThemePreset(data.branding.defaultTheme)
                ? data.branding.defaultTheme
                : "stone",
              mascotUrl:
                typeof data.branding.mascotUrl === "string"
                  ? data.branding.mascotUrl
                  : "",
              mascotGreeting:
                typeof data.branding.mascotGreeting === "string"
                  ? data.branding.mascotGreeting
                  : "",
            };
            setSiteBranding(nextBranding);
            setTheme(nextBranding.defaultTheme);
            if (typeof window !== "undefined") {
              document.documentElement.setAttribute(
                "data-theme",
                nextBranding.defaultTheme
              );
              try {
                window.localStorage.removeItem(LEGACY_USER_THEME_KEY);
                window.localStorage.setItem(
                  LOCAL_BRANDING_CACHE_KEY,
                  JSON.stringify(nextBranding)
                );
              } catch {}
            }
          }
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
          if (typeof data.aiSupportEnabled === "boolean") {
            setAiSupportEnabled(data.aiSupportEnabled);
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
      let cachedDefault: UiThemePreset = "stone";
      try {
        window.localStorage.removeItem(LEGACY_USER_THEME_KEY);
        const rawBrand = window.localStorage.getItem(LOCAL_BRANDING_CACHE_KEY);
        if (rawBrand) {
          const parsedBrand = JSON.parse(rawBrand) as Partial<SiteBrandingInfo>;
          if (isValidThemePreset(parsedBrand.defaultTheme)) {
            cachedDefault = parsedBrand.defaultTheme;
          }
          setSiteBranding({
            brandName: parsedBrand.brandName || "",
            logoUrl: parsedBrand.logoUrl || "",
            defaultTheme: cachedDefault,
            mascotUrl: parsedBrand.mascotUrl || "",
            mascotGreeting: parsedBrand.mascotGreeting || "",
          });
        }
      } catch {}
      setTheme(cachedDefault);
      document.documentElement.setAttribute("data-theme", cachedDefault);

      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab")?.trim();
      if (tabParam === "orders" || tabParam === "assistant" || tabParam === "subscribe") {
        setActiveTab(tabParam);
      }
      const paidNo = sp.get("paidOrderNo")?.trim().toUpperCase();
      const paidClaim = sp.get("claim")?.trim().toLowerCase();
      if (paidNo) {
        saveOrderNoLocally(paidNo);
        if (paidClaim) {
          rememberOrderClaim(paidNo, paidClaim);
        }
        router.replace(buildSignedActivateHref(paidNo, paidClaim));
        return;
      }
    }
  }, []);

  const activeOrder = useMemo(() => {
    if (!activeOrderNo) return null;
    return orders.find((o) => o.orderNo === activeOrderNo) ?? null;
  }, [orders, activeOrderNo]);

  useEffect(() => {
    if (!activeOrder) return;
    if (
      activeOrder.status === "awaiting_credential" ||
      activeOrder.status === "queued" ||
      activeOrder.status === "processing" ||
      activeOrder.status === "awaiting_captcha"
    ) {
      const targetNo = activeOrder.orderNo;
      setActiveOrderNo(null);
      setActivePaymentSession(null);
      router.push(buildSignedActivateHref(targetNo));
    }
  }, [activeOrder, buildSignedActivateHref, router]);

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
      rememberOrderClaim(data.order.orderNo, data.claimToken);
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
      const claimToken = resolveOrderClaim(orderNo);
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}/activate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(claimToken ? { "X-Order-Claim": claimToken } : {}),
          },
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
      rememberOrderClaim(data.order.orderNo, data.claimToken);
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
    const parsed = parseOrderOrActivateLink(query);
    if (!parsed.orderNo) return;
    if (parsed.claimToken) {
      rememberOrderClaim(parsed.orderNo, parsed.claimToken);
    }
    const res = await fetch(
      `/api/orders?q=${encodeURIComponent(parsed.orderNo)}`,
      {
        cache: "no-store",
      }
    );
    if (!res.ok) return;
    const data = (await res.json()) as { orders?: SubscriptionOrder[] };
    if (Array.isArray(data.orders)) {
      for (const order of data.orders) {
        saveOrderNoLocally(order.orderNo);
        upsertOrder(order);
      }
    }
  };

  const handleRemoveOrderLocally = useCallback((orderNo: string) => {
    const normNo = orderNo.trim().toUpperCase();
    removeOrderNoLocally(normNo);
    setSessionClaims((prev) => {
      if (!prev.has(normNo)) return prev;
      const next = new Map(prev);
      next.delete(normNo);
      return next;
    });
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
        const claimToken = resolveOrderClaim(orderNo);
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
          setActiveOrderNo(null);
          router.push(buildSignedActivateHref(data.order.orderNo, claimToken));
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
    [
      orders,
      upsertOrder,
      handleRemoveOrderLocally,
      resolveOrderClaim,
      buildSignedActivateHref,
      router,
    ]
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const resolvedName =
      siteBranding.brandName.trim() ||
      (theme === "dafeiyu" ? "大肥鱼代充" : "OrbitPay");
    const resolvedIcon =
      siteBranding.logoUrl.trim() ||
      (theme === "dafeiyu" ? "/brand/dafeiyu-avatar.webp" : "/icon.svg");
    document.title = `${resolvedName} · AI 官方会员自助直充`;
    let link = document.querySelector("link[rel='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = resolvedIcon;
  }, [siteBranding.brandName, siteBranding.logoUrl, theme]);

  return (
    <div className="min-h-screen flex flex-col">
      <TopNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        pendingCount={pendingCount}
        apiMode={apiMode}
        theme={theme}
        brandName={siteBranding.brandName}
        logoUrl={siteBranding.logoUrl}
        onOpenRedeem={() => {
          router.push("/activate?mode=redeem");
        }}
      />

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-3.5 pt-6 pb-16 sm:px-6">
        {activeTab === "subscribe" && (
          <SubscribeWorkbench
            plans={plans}
            apiMode={apiMode}
            showMascot={
              theme === "dafeiyu" || Boolean(siteBranding.mascotUrl?.trim())
            }
            mascotUrl={
              siteBranding.mascotUrl?.trim() ||
              (theme === "dafeiyu" ? "/brand/dafeiyu-mascot.webp" : "")
            }
            mascotGreeting={siteBranding.mascotGreeting}
            brandName={siteBranding.brandName}
            redeemModalTrigger={redeemModalTrigger}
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
            activeOrderClaimToken={
              activeOrder
                ? resolveOrderClaim(activeOrder.orderNo) || undefined
                : undefined
            }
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
              const target = orders.find((o) => o.orderNo === orderNo);
              if (target && target.status !== "pending_payment") {
                router.push(buildSignedActivateHref(orderNo));
                return;
              }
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

      <footer className="ios-glass-bar border-t border-[var(--v-border)]">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--v-fg-muted)] sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold tracking-tight text-[var(--v-fg)]">
              售后与商务合作
            </span>
            <Link
              href="/reseller"
              className="ios-cell inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--v-fg)] transition hover:opacity-85"
            >
              <span>独角数卡 / 代理货源 API 对接 →</span>
            </Link>
          </div>
          {siteContacts.length > 0 && (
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
                      className="ios-cell inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--v-fg)] transition hover:text-[var(--v-accent)]"
                    >
                      <span>{c.label}</span>
                      {c.note && (
                        <span className="text-[11px] font-normal text-[var(--v-fg-faint)]">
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
                    className="ios-cell inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-[var(--v-fg)] transition hover:text-[var(--v-accent)]"
                  >
                    <span className="font-semibold">{c.label}：</span>
                    <span className="font-mono">{c.value}</span>
                    {copiedContactId === c.id && (
                      <span className="text-[10px] font-semibold text-[#34C759]">
                        已复制
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </footer>

      <SupportChatWidget
        latestOrderNo={orders[0]?.orderNo}
        contacts={siteContacts}
        isDafeiyu={theme === "dafeiyu"}
        brandName={siteBranding.brandName}
        avatarUrl={siteBranding.logoUrl}
        mascotUrl={siteBranding.mascotUrl}
        aiEnabled={aiSupportEnabled}
      />
    </div>
  );
}
