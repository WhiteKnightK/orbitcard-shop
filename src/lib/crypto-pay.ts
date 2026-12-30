import crypto from "crypto";
import { SubscriptionOrder } from "@/types/subscription";

export interface CryptoNetworkToken {
  symbol: string;
  address: string;
  decimals: number;
}

export interface CryptoNetworkSpec {
  chain_id: number;
  id: string;
  name: string;
  native_symbol: string;
  required_confirmations: number;
  explorer_tx_url: string;
  tokens: CryptoNetworkToken[];
}

export interface CryptoGatewayOrder {
  order_id: string;
  merchant_order_no: string;
  mode: "single_wallet" | "hd_xpub" | string;
  derivation_index: number;
  deposit_address: string;
  base_amount_usd: string;
  pay_amount_usd: string;
  amount_cny?: number;
  status: "pending" | "confirming" | "paid" | "expired" | "risk_blocked" | string;
  detected_chain_id?: number;
  detected_network?: string;
  detected_token?: string;
  tx_hash?: string;
  from_address?: string;
  paid_amount_usd?: string;
  confirmations: number;
  required_confirmations: number;
  explorer_url?: string;
  expires_at: number;
  paid_at?: number;
}

export interface CryptoCheckoutSession {
  orderNo: string;
  mode: string;
  depositAddress: string;
  baseAmountUsd: string;
  payAmountUsd: string;
  status: string;
  confirmations: number;
  requiredConfirmations: number;
  detectedChainId?: number;
  detectedNetwork?: string;
  detectedToken?: string;
  txHash?: string;
  explorerUrl?: string;
  expiresAt: number;
  networks: CryptoNetworkSpec[];
}

export interface CryptoAdminRuntimeConfig {
  connected: boolean;
  configured: boolean;
  mode: string;
  treasuryAddress: string;
  accountXpub: string;
  enabledChains: string;
  cnyUsdRate: number;
  orderTtlSeconds: number;
}

let cachedHealth: { configured: boolean; expiresAt: number } | null = null;

// 【功能】读取服务端环境变量中的 evm-crypto-hook 网关连接配置
function getCryptoEnvConfig() {
  const apiUrl = (process.env.CRYPTO_PAY_API_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.CRYPTO_PAY_API_KEY || "").trim();
  const webhookSecret = (process.env.CRYPTO_PAY_WEBHOOK_SECRET || "").trim();
  return { apiUrl, apiKey, webhookSecret };
}

// 【功能】判断本服务是否已配置 evm-crypto-hook 内部网关凭据
export function hasCryptoGatewayEnv(): boolean {
  const { apiUrl, apiKey, webhookSecret } = getCryptoEnvConfig();
  return Boolean(apiUrl && apiKey && webhookSecret);
}

// 【功能】带 10 秒短缓存探测 evm-crypto-hook 是否在线且已配置收款钱包地址或 xpub
export async function isCryptoPaymentReady(force = false): Promise<boolean> {
  if (!hasCryptoGatewayEnv()) {
    return false;
  }
  const now = Date.now();
  if (!force && cachedHealth && now < cachedHealth.expiresAt) {
    return cachedHealth.configured;
  }
  const { apiUrl } = getCryptoEnvConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(`${apiUrl}/health`, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      cachedHealth = { configured: false, expiresAt: now + 5_000 };
      return false;
    }
    const data = (await res.json()) as { ok?: boolean; configured?: boolean };
    const ready = Boolean(data.ok && data.configured);
    cachedHealth = { configured: ready, expiresAt: now + 10_000 };
    return ready;
  } catch {
    cachedHealth = { configured: false, expiresAt: now + 5_000 };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】向 evm-crypto-hook 创建或幂等获取订单收款地址、USDT/USDC 金额与二维码
export async function createOrFetchCryptoCheckout(
  order: SubscriptionOrder,
  method: "POST" | "GET" = "POST"
): Promise<CryptoCheckoutSession> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("Crypto payment gateway is not configured");
  }

  const notifyBase = (
    process.env.CRYPTO_PAY_NOTIFY_BASE_URL ||
    process.env.SITE_BASE_URL ||
    "http://127.0.0.1:3200"
  )
    .trim()
    .replace(/\/+$/, "");
  const notifyUrl = `${notifyBase}/api/payment/crypto-webhook`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    let res: Response;
    if (method === "GET") {
      res = await fetch(
        `${apiUrl}/api/v1/orders/${encodeURIComponent(order.orderNo)}`,
        {
          method: "GET",
          headers: { "X-Api-Key": apiKey },
          signal: controller.signal,
          cache: "no-store",
        }
      );
      if (res.status === 404) {
        return createOrFetchCryptoCheckout(order, "POST");
      }
    } else {
      res = await fetch(`${apiUrl}/api/v1/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": apiKey,
        },
        body: JSON.stringify({
          merchant_order_no: order.orderNo,
          amount_cny: order.amountCny,
          notify_url: notifyUrl,
          ttl_seconds: 1800,
        }),
        signal: controller.signal,
        cache: "no-store",
      });
    }

    const payload = (await res.json().catch(() => ({}))) as {
      order?: CryptoGatewayOrder;
      networks?: CryptoNetworkSpec[];
      error?: string;
    };
    if (!res.ok || !payload.order) {
      throw new Error(payload.error || "Failed to create crypto payment session");
    }

    const gwOrder = payload.order;

    return {
      orderNo: order.orderNo,
      mode: gwOrder.mode,
      depositAddress: gwOrder.deposit_address,
      baseAmountUsd: gwOrder.base_amount_usd,
      payAmountUsd: gwOrder.pay_amount_usd,
      status: gwOrder.status,
      confirmations: gwOrder.confirmations ?? 0,
      requiredConfirmations: gwOrder.required_confirmations ?? 0,
      detectedChainId: gwOrder.detected_chain_id || undefined,
      detectedNetwork: gwOrder.detected_network || undefined,
      detectedToken: gwOrder.detected_token || undefined,
      txHash: gwOrder.tx_hash || undefined,
      explorerUrl: gwOrder.explorer_url || undefined,
      expiresAt: gwOrder.expires_at,
      networks: Array.isArray(payload.networks) ? payload.networks : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】将前端钱包广播成功的 tx_hash 提交给 evm-crypto-hook 立即拉取链上回执验真
export async function submitCryptoOrderTransaction(
  orderNo: string,
  chainId: number,
  txHash: string
): Promise<CryptoCheckoutSession> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("Crypto payment gateway is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(
      `${apiUrl}/api/v1/orders/${encodeURIComponent(orderNo)}/submit-tx`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": apiKey,
        },
        body: JSON.stringify({
          chain_id: chainId,
          tx_hash: txHash.trim(),
        }),
        signal: controller.signal,
        cache: "no-store",
      }
    );
    const payload = (await res.json().catch(() => ({}))) as {
      order?: CryptoGatewayOrder;
      networks?: CryptoNetworkSpec[];
      error?: string;
    };
    if (!res.ok || !payload.order) {
      throw new Error(payload.error || "Failed to verify crypto transaction");
    }
    const gwOrder = payload.order;
    return {
      orderNo,
      mode: gwOrder.mode,
      depositAddress: gwOrder.deposit_address,
      baseAmountUsd: gwOrder.base_amount_usd,
      payAmountUsd: gwOrder.pay_amount_usd,
      status: gwOrder.status,
      confirmations: gwOrder.confirmations ?? 0,
      requiredConfirmations: gwOrder.required_confirmations ?? 0,
      detectedChainId: gwOrder.detected_chain_id || undefined,
      detectedNetwork: gwOrder.detected_network || undefined,
      detectedToken: gwOrder.detected_token || undefined,
      txHash: gwOrder.tx_hash || undefined,
      explorerUrl: gwOrder.explorer_url || undefined,
      expiresAt: gwOrder.expires_at,
      networks: Array.isArray(payload.networks) ? payload.networks : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】主动向 evm-crypto-hook 查询订单是否已链上确认到账（作为 Webhook 的兜底同步通道）
export async function queryCryptoOrderPaid(
  orderNo: string
): Promise<{ paid: boolean; baseUsd?: number; paidUsd?: number }> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    return { paid: false };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const res = await fetch(
      `${apiUrl}/api/v1/orders/${encodeURIComponent(orderNo)}`,
      {
        method: "GET",
        headers: { "X-Api-Key": apiKey },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    if (!res.ok) return { paid: false };
    const data = (await res.json()) as { order?: CryptoGatewayOrder };
    if (data.order?.status === "paid") {
      return {
        paid: true,
        baseUsd: Number(data.order.base_amount_usd || "0"),
        paidUsd: Number(data.order.paid_amount_usd || "0"),
      };
    }
    return { paid: false };
  } catch {
    return { paid: false };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】恒定时间校验 evm-crypto-hook 发送的 HMAC-SHA256 Webhook 签名与防重放时间窗
export function verifyCryptoWebhookSignature(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null
): { ok: boolean; error?: string } {
  const { webhookSecret } = getCryptoEnvConfig();
  if (!webhookSecret) {
    return { ok: false, error: "Crypto webhook secret not configured" };
  }
  const ts = (timestampHeader || "").trim();
  const sig = (signatureHeader || "").trim().toLowerCase();
  if (!ts || !sig || !/^\d+$/.test(ts)) {
    return { ok: false, error: "Missing timestamp or signature" };
  }
  const tsSec = Number(ts);
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsSec) > 300) {
    return { ok: false, error: "Webhook timestamp expired" };
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${ts}.${rawBody}`, "utf8")
    .digest("hex")
    .toLowerCase();

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Invalid crypto webhook signature" };
  }
  return { ok: true };
}

// 【功能】管理后台读取 evm-crypto-hook 当前收款钱包地址、xpub、启用链与折算汇率
export async function getAdminCryptoConfig(): Promise<CryptoAdminRuntimeConfig> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    return {
      connected: false,
      configured: false,
      mode: "unconfigured",
      treasuryAddress: "",
      accountXpub: "",
      enabledChains: "bsc,arbitrum,base,polygon",
      cnyUsdRate: 7.2,
      orderTtlSeconds: 1800,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const res = await fetch(`${apiUrl}/api/v1/admin/config`, {
      method: "GET",
      headers: { "X-Api-Key": apiKey },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      configured?: boolean;
      mode?: string;
      config?: {
        treasury_address?: string;
        account_xpub?: string;
        enabled_chains?: string;
        cny_usd_rate?: number;
        order_ttl_seconds?: number;
      };
    };
    return {
      connected: true,
      configured: Boolean(data.configured),
      mode: data.mode || "unconfigured",
      treasuryAddress: data.config?.treasury_address || "",
      accountXpub: data.config?.account_xpub || "",
      enabledChains: data.config?.enabled_chains || "bsc,arbitrum,base,polygon",
      cnyUsdRate: Number(data.config?.cny_usd_rate || 7.2),
      orderTtlSeconds: Number(data.config?.order_ttl_seconds || 1800),
    };
  } catch {
    return {
      connected: false,
      configured: false,
      mode: "unconfigured",
      treasuryAddress: "",
      accountXpub: "",
      enabledChains: "bsc,arbitrum,base,polygon",
      cnyUsdRate: 7.2,
      orderTtlSeconds: 1800,
    };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】管理后台在线热更新 evm-crypto-hook 收款地址、xpub、启用链与汇率并刷新缓存
export async function updateAdminCryptoConfig(patch: {
  treasuryAddress?: string;
  accountXpub?: string;
  enabledChains?: string;
  cnyUsdRate?: number;
}): Promise<CryptoAdminRuntimeConfig> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("服务端尚未配置 CRYPTO_PAY_API_URL 与 CRYPTO_PAY_API_KEY");
  }
  const current = await getAdminCryptoConfig();
  const res = await fetch(`${apiUrl}/api/v1/admin/config`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": apiKey,
    },
    body: JSON.stringify({
      treasury_address:
        patch.treasuryAddress !== undefined
          ? patch.treasuryAddress.trim()
          : current.treasuryAddress,
      account_xpub:
        patch.accountXpub !== undefined
          ? patch.accountXpub.trim()
          : current.accountXpub,
      enabled_chains:
        patch.enabledChains !== undefined
          ? patch.enabledChains.trim()
          : current.enabledChains,
      cny_usd_rate:
        typeof patch.cnyUsdRate === "number" && patch.cnyUsdRate > 0
          ? patch.cnyUsdRate
          : current.cnyUsdRate,
      order_ttl_seconds: current.orderTtlSeconds || 1800,
    }),
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || "更新加密收款网关配置失败");
  }
  cachedHealth = null;
  await isCryptoPaymentReady(true);
  return getAdminCryptoConfig();
}
