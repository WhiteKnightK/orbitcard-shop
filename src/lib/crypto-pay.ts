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
  min_sweep_usd?: string;
  explorer_tx_url: string;
  tokens: CryptoNetworkToken[];
}

export interface CryptoDepositRecord {
  id: number;
  order_id: string;
  merchant_order_no: string;
  deposit_address: string;
  derivation_index: number;
  chain_id: number;
  network: string;
  token_symbol: string;
  token_address: string;
  token_decimals: number;
  from_address: string;
  tx_hash: string;
  log_index: number;
  block_number: number;
  confirmations: number;
  required_confirmations: number;
  amount_atomic: string;
  amount_usd: string;
  status: string;
  risk_status: string;
  risk_reason?: string;
  explorer_url?: string;
  sweep_status?: string;
  sweep_tx_hash?: string;
  created_at: number;
  updated_at: number;
}

export interface BelowThresholdChainItem {
  chain_id: number;
  network: string;
  token_symbol: string;
  accumulated_usd: string;
  min_sweep_usd: string;
}

export interface CryptoSettlementCheck {
  outcome:
    | "paid"
    | "paid_overpaid"
    | "underpaid"
    | "confirming"
    | "awaiting_transfer"
    | "risk_blocked"
    | string;
  enough: boolean;
  just_paid: boolean;
  base_amount_usd: string;
  detected_total_usd: string;
  confirmed_total_usd: string;
  unconfirmed_total_usd: string;
  shortfall_usd: string;
  overpaid_usd: string;
  confirmed_count: number;
  confirming_count: number;
  risk_blocked_count: number;
  below_threshold?: BelowThresholdChainItem[];
  deposits: CryptoDepositRecord[];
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
  status:
    | "pending"
    | "confirming"
    | "underpaid"
    | "paid"
    | "expired"
    | "risk_blocked"
    | string;
  detected_chain_id?: number;
  detected_network?: string;
  detected_token?: string;
  tx_hash?: string;
  from_address?: string;
  paid_amount_usd?: string;
  detected_total_usd?: string;
  confirmed_total_usd?: string;
  unconfirmed_total_usd?: string;
  shortfall_usd?: string;
  overpaid_usd?: string;
  deposit_count?: number;
  deposits?: CryptoDepositRecord[];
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
  paidAmountUsd?: string;
  detectedTotalUsd: string;
  confirmedTotalUsd: string;
  unconfirmedTotalUsd: string;
  shortfallUsd: string;
  overpaidUsd: string;
  depositCount: number;
  deposits: CryptoDepositRecord[];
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
  settlement?: CryptoSettlementCheck;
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
  hotWalletAddress?: string;
  hotWalletBaseEth?: string;
  hotWalletLowGas?: boolean;
  pendingSweepCount?: number;
}

let cachedHealth: { configured: boolean; expiresAt: number } | null = null;

// 【功能】读取服务端环境变量中的 evm-crypto-hook 网关连接配置
function getCryptoEnvConfig() {
  const apiUrl = (process.env.CRYPTO_PAY_API_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const apiKey = (process.env.CRYPTO_PAY_API_KEY || "").trim();
  const webhookSecret = (process.env.CRYPTO_PAY_WEBHOOK_SECRET || "").trim();
  return { apiUrl, apiKey, webhookSecret };
}

// 【功能】判断本服务是否已配置 evm-crypto-hook 内部网关凭据
export function hasCryptoGatewayEnv(): boolean {
  const { apiUrl, apiKey, webhookSecret } = getCryptoEnvConfig();
  return Boolean(apiUrl && apiKey && webhookSecret);
}

// 【功能】将网关原始订单对象标准化为前端统一的收银台会话结构
function mapGatewayOrderToSession(
  orderNo: string,
  gwOrder: CryptoGatewayOrder,
  networks?: CryptoNetworkSpec[],
  settlement?: CryptoSettlementCheck
): CryptoCheckoutSession {
  return {
    orderNo,
    mode: gwOrder.mode,
    depositAddress: gwOrder.deposit_address,
    baseAmountUsd: gwOrder.base_amount_usd,
    payAmountUsd: gwOrder.pay_amount_usd,
    paidAmountUsd: gwOrder.paid_amount_usd || undefined,
    detectedTotalUsd: gwOrder.detected_total_usd || "0.00",
    confirmedTotalUsd: gwOrder.confirmed_total_usd || "0.00",
    unconfirmedTotalUsd: gwOrder.unconfirmed_total_usd || "0.00",
    shortfallUsd: gwOrder.shortfall_usd ?? gwOrder.base_amount_usd,
    overpaidUsd: gwOrder.overpaid_usd || "0.00",
    depositCount: gwOrder.deposit_count ?? (gwOrder.deposits?.length || 0),
    deposits: Array.isArray(gwOrder.deposits) ? gwOrder.deposits : [],
    status: gwOrder.status,
    confirmations: gwOrder.confirmations ?? 0,
    requiredConfirmations: gwOrder.required_confirmations ?? 0,
    detectedChainId: gwOrder.detected_chain_id || undefined,
    detectedNetwork: gwOrder.detected_network || undefined,
    detectedToken: gwOrder.detected_token || undefined,
    txHash: gwOrder.tx_hash || undefined,
    explorerUrl: gwOrder.explorer_url || undefined,
    expiresAt: gwOrder.expires_at,
    networks: Array.isArray(networks) ? networks : [],
    settlement,
  };
}

// 【功能】带 10 秒正向缓存探测 evm-crypto-hook 是否在线且已配置收款钱包地址或 xpub
export async function isCryptoPaymentReady(force = false): Promise<boolean> {
  if (!hasCryptoGatewayEnv()) {
    return false;
  }
  const now = Date.now();
  if (
    !force &&
    cachedHealth &&
    cachedHealth.configured &&
    now < cachedHealth.expiresAt
  ) {
    return true;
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
      cachedHealth = null;
      return false;
    }
    const data = (await res.json()) as { ok?: boolean; configured?: boolean };
    const ready = Boolean(data.ok && data.configured);
    cachedHealth = ready ? { configured: true, expiresAt: now + 10_000 } : null;
    return ready;
  } catch {
    cachedHealth = null;
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】向 evm-crypto-hook 创建或查询订单专属收款地址及多链分笔存款累计明细
export async function createOrFetchCryptoCheckout(
  order: SubscriptionOrder,
  method: "POST" | "GET" = "POST",
  scanMode: "none" | "auto" | "force" = "none"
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

  const timeoutMs = scanMode === "force" || scanMode === "auto" ? 12_000 : 8_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    if (method === "GET") {
      const qs =
        scanMode === "force"
          ? "?scan=force"
          : scanMode === "auto"
          ? "?scan=1"
          : "";
      res = await fetch(
        `${apiUrl}/api/v1/orders/${encodeURIComponent(order.orderNo)}${qs}`,
        {
          method: "GET",
          headers: { "X-Api-Key": apiKey },
          signal: controller.signal,
          cache: "no-store",
        }
      );
      if (res.status === 404) {
        return createOrFetchCryptoCheckout(order, "POST", "none");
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
    const baseUsdNum = Number(payload.order.base_amount_usd || "0");
    if (
      !Number.isFinite(baseUsdNum) ||
      baseUsdNum <= 0 ||
      baseUsdNum + 0.02 < order.amountCny / 10.0
    ) {
      throw new Error("Crypto USD quote failed safety floor check");
    }

    return mapGatewayOrderToSession(order.orderNo, payload.order, payload.networks);
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】将前端钱包连接器广播成功的 tx_hash 提交给 evm-crypto-hook 立即拉取链上回执累加验真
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
  const timer = setTimeout(() => controller.abort(), 14_000);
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
    return mapGatewayOrderToSession(orderNo, payload.order, payload.networks);
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】用户点击确认结算时触发全链扫描与归集金额充足性校验（少付提示补差，多付记录退差并核销）
export async function confirmCryptoOrderSettlement(
  orderNo: string
): Promise<CryptoCheckoutSession> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("Crypto payment gateway is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(
      `${apiUrl}/api/v1/orders/${encodeURIComponent(orderNo)}/confirm`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": apiKey,
        },
        body: "{}",
        signal: controller.signal,
        cache: "no-store",
      }
    );
    const payload = (await res.json().catch(() => ({}))) as {
      order?: CryptoGatewayOrder;
      settlement?: CryptoSettlementCheck;
      networks?: CryptoNetworkSpec[];
      error?: string;
    };
    if (!res.ok || !payload.order) {
      throw new Error(payload.error || "Failed to confirm crypto settlement");
    }
    return mapGatewayOrderToSession(
      orderNo,
      payload.order,
      payload.networks,
      payload.settlement
    );
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】主动向 evm-crypto-hook 查询订单是否已链上确认到账（作为 Webhook 的兜底同步通道）
export async function queryCryptoOrderPaid(orderNo: string): Promise<{
  paid: boolean;
  baseUsd?: number;
  paidUsd?: number;
  paidUsdText?: string;
  overpaidUsdText?: string;
}> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    return { paid: false };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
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
        paidUsdText: data.order.paid_amount_usd || undefined,
        overpaidUsdText: data.order.overpaid_usd || "0.00",
      };
    }
    return { paid: false };
  } catch {
    return { paid: false };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】只读检查订单在 evm-crypto-hook 中是否已有链上存款或已支付（不自动新建子地址，供取消订单安全校验使用）
export async function peekCryptoOrderDepositState(orderNo: string): Promise<{
  exists: boolean;
  paid: boolean;
  hasDeposits: boolean;
  baseUsd?: number;
  paidUsd?: number;
  paidUsdText?: string;
  overpaidUsdText?: string;
  detectedTotalUsd?: number;
}> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    return { exists: false, paid: false, hasDeposits: false };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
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
    if (res.status === 404 || !res.ok) {
      return { exists: false, paid: false, hasDeposits: false };
    }
    const data = (await res.json()) as { order?: CryptoGatewayOrder };
    const gw = data.order;
    if (!gw) {
      return { exists: false, paid: false, hasDeposits: false };
    }
    const depositCount = Number(gw.deposit_count ?? gw.deposits?.length ?? 0);
    const detectedUsd = Number(gw.detected_total_usd || "0");
    const unconfirmedUsd = Number(gw.unconfirmed_total_usd || "0");
    const paid = gw.status === "paid";
    const hasDeposits =
      paid ||
      depositCount > 0 ||
      (Number.isFinite(detectedUsd) && detectedUsd > 0) ||
      (Number.isFinite(unconfirmedUsd) && unconfirmedUsd > 0);
    return {
      exists: true,
      paid,
      hasDeposits,
      baseUsd: Number(gw.base_amount_usd || "0"),
      paidUsd: Number(gw.paid_amount_usd || "0"),
      paidUsdText: gw.paid_amount_usd || undefined,
      overpaidUsdText: gw.overpaid_usd || "0.00",
      detectedTotalUsd: Number.isFinite(detectedUsd) ? detectedUsd : 0,
    };
  } catch {
    return { exists: false, paid: false, hasDeposits: false };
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
      enabledChains: "all",
      cnyUsdRate: 7.2,
      orderTtlSeconds: 1800,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const [res, hwRes] = await Promise.all([
      fetch(`${apiUrl}/api/v1/admin/config`, {
        method: "GET",
        headers: { "X-Api-Key": apiKey },
        signal: controller.signal,
        cache: "no-store",
      }),
      fetch(`${apiUrl}/api/v1/admin/hot-wallet`, {
        method: "GET",
        headers: { "X-Api-Key": apiKey },
        signal: controller.signal,
        cache: "no-store",
      }).catch(() => null),
    ]);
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
    const hwData = hwRes?.ok
      ? ((await hwRes.json().catch(() => ({}))) as {
          hot_wallet_address?: string;
          balance_eth?: string;
          low_gas_warning?: boolean;
          pending_sweep_cnt?: number;
        })
      : {};
    return {
      connected: true,
      configured: Boolean(data.configured),
      mode: data.mode || "unconfigured",
      treasuryAddress: data.config?.treasury_address || "",
      accountXpub: data.config?.account_xpub || "",
      enabledChains: data.config?.enabled_chains || "all",
      cnyUsdRate: Number(data.config?.cny_usd_rate || 7.2),
      orderTtlSeconds: Number(data.config?.order_ttl_seconds || 1800),
      hotWalletAddress: hwData.hot_wallet_address || "",
      hotWalletBaseEth: hwData.balance_eth || "0.000000",
      hotWalletLowGas: Boolean(hwData.low_gas_warning),
      pendingSweepCount: Number(hwData.pending_sweep_cnt || 0),
    };
  } catch {
    return {
      connected: false,
      configured: false,
      mode: "unconfigured",
      treasuryAddress: "",
      accountXpub: "",
      enabledChains: "all",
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
  if (
    typeof patch.cnyUsdRate === "number" &&
    (patch.cnyUsdRate < 4.5 || patch.cnyUsdRate > 10.0)
  ) {
    throw new Error("USDT 折算汇率需在 4.50 ~ 10.00 合理区间内");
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

export interface CryptoAdminChainGasRow {
  chain_id: number;
  network: string;
  name: string;
  native_symbol: string;
  hot_wallet_address: string;
  native_balance_wei: string;
  native_balance_text: string;
  is_primary_pool: boolean;
  low_gas_warning: boolean;
  treasury_address: string;
  explorer_url: string;
  error?: string;
}

export interface CryptoAdminChildWalletRow {
  order_id: string;
  merchant_order_no: string;
  order_status: string;
  derivation_index: number;
  deposit_address: string;
  base_amount_usd: string;
  paid_amount_usd: string;
  overpaid_usd: string;
  uncollected_usd: string;
  risk_held_usd: string;
  swept_usd: string;
  deposit_count: number;
  pending_sweep_count: number;
  uncollected_breakdown: string;
  created_at: number;
  paid_at: number;
  customer_account?: string;
  plan_name?: string;
}

export interface CryptoAdminDepositLedgerRow {
  id: number;
  order_id: string;
  merchant_order_no: string;
  order_status: string;
  order_base_amount_usd: string;
  order_overpaid_usd: string;
  derivation_index: number;
  deposit_address: string;
  chain_id: number;
  network: string;
  token_symbol: string;
  token_address: string;
  from_address: string;
  tx_hash: string;
  confirmations: number;
  required_confirmations: number;
  amount_usd: string;
  status: string;
  risk_status: string;
  risk_reason?: string;
  sweep_status: string;
  sweep_tx_hash?: string;
  gas_topup_tx_hash?: string;
  gas_topup_attempts: number;
  last_error?: string;
  explorer_url?: string;
  created_at: number;
  updated_at: number;
  customer_account?: string;
  plan_name?: string;
}

export interface CryptoChainAssetBalanceView {
  chain_id: number;
  network: string;
  name: string;
  token_symbol: string;
  token_balance: string;
  native_symbol: string;
  native_balance: string;
}

export interface CryptoLiveChildWalletHit {
  merchant_order_no: string;
  order_status: string;
  derivation_index: number;
  deposit_address: string;
  total_live_usd: string;
  assets: CryptoChainAssetBalanceView[];
}

export interface CryptoAdminWalletOverview {
  connected: boolean;
  configured: boolean;
  mode: string;
  treasury: {
    address: string;
    base_usdc_balance: string;
    base_usdt_balance: string;
    base_eth_balance: string;
    explorer_url: string;
  };
  hot_wallet: {
    address: string;
    keystore_loaded: boolean;
    base_eth_balance: string;
    base_usdc_balance: string;
    low_gas_warning: boolean;
    explorer_url: string;
    chains: CryptoAdminChainGasRow[];
  };
  stats: {
    total_addresses: number;
    non_zero_addresses: number;
    total_uncollected_usd: string;
    total_risk_held_usd: string;
    total_swept_usd: string;
    total_paid_usd: string;
    total_overpaid_usd: string;
    overpaid_orders_count: number;
    pending_sweep_count: number;
  };
  child_wallets: CryptoAdminChildWalletRow[];
  recent_deposits: CryptoAdminDepositLedgerRow[];
  networks: CryptoNetworkSpec[];
}

// 【功能】拉取 evm-crypto-hook 钱包管理全景（主金库、Base 热钱包 8 链 Gas、子钱包明细与归集流水）
export async function getAdminWalletOverview(opts?: {
  limit?: number;
  search?: string;
  onlyNonZero?: boolean;
}): Promise<CryptoAdminWalletOverview> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  const empty: CryptoAdminWalletOverview = {
    connected: false,
    configured: false,
    mode: "unconfigured",
    treasury: {
      address: "",
      base_usdc_balance: "0.00",
      base_usdt_balance: "0.00",
      base_eth_balance: "0.000000",
      explorer_url: "",
    },
    hot_wallet: {
      address: "",
      keystore_loaded: false,
      base_eth_balance: "0.000000",
      base_usdc_balance: "0.00",
      low_gas_warning: false,
      explorer_url: "",
      chains: [],
    },
    stats: {
      total_addresses: 0,
      non_zero_addresses: 0,
      total_uncollected_usd: "0.00",
      total_risk_held_usd: "0.00",
      total_swept_usd: "0.00",
      total_paid_usd: "0.00",
      total_overpaid_usd: "0.00",
      overpaid_orders_count: 0,
      pending_sweep_count: 0,
    },
    child_wallets: [],
    recent_deposits: [],
    networks: [],
  };
  if (!apiUrl || !apiKey) {
    return empty;
  }

  const qs = new URLSearchParams();
  qs.set("limit", String(opts?.limit || 150));
  if (opts?.search?.trim()) qs.set("search", opts.search.trim());
  if (opts?.onlyNonZero) qs.set("only_non_zero", "1");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(
      `${apiUrl}/api/v1/admin/wallet/overview?${qs.toString()}`,
      {
        method: "GET",
        headers: { "X-Api-Key": apiKey },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return empty;
    }
    const raw = (await res.json()) as Partial<CryptoAdminWalletOverview>;
    return {
      connected: true,
      configured: Boolean(raw.configured),
      mode: raw.mode || "unconfigured",
      treasury: raw.treasury || empty.treasury,
      hot_wallet: {
        ...(raw.hot_wallet || empty.hot_wallet),
        chains: Array.isArray(raw.hot_wallet?.chains)
          ? raw.hot_wallet!.chains
          : [],
      },
      stats: raw.stats || empty.stats,
      child_wallets: Array.isArray(raw.child_wallets) ? raw.child_wallets : [],
      recent_deposits: Array.isArray(raw.recent_deposits)
        ? raw.recent_deposits
        : [],
      networks: Array.isArray(raw.networks) ? raw.networks : [],
    };
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】按派生序号查询单个 HD 子钱包在 8 条 EVM 链上的实时稳定币与原生 Gas 余额
export async function getAdminChildWalletBalances(derivationIndex: number): Promise<{
  derivation_index: number;
  merchant_order_no: string;
  deposit_address: string;
  balances: CryptoChainAssetBalanceView[];
}> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("Crypto gateway is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(
      `${apiUrl}/api/v1/admin/wallet/children/${derivationIndex}/balances`,
      {
        method: "GET",
        headers: { "X-Api-Key": apiKey },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      derivation_index?: number;
      merchant_order_no?: string;
      deposit_address?: string;
      balances?: CryptoChainAssetBalanceView[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || "Failed to inspect child wallet balances");
    }
    return {
      derivation_index: data.derivation_index ?? derivationIndex,
      merchant_order_no: data.merchant_order_no || "",
      deposit_address: data.deposit_address || "",
      balances: Array.isArray(data.balances) ? data.balances : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】调用 evm-crypto-hook 管理端运维动作（全量扫链核实、触发归集、回收闲置 Gas、重试归集、风控放行/拦截）
export async function invokeAdminWalletAction(
  path: string,
  body?: Record<string, unknown>,
  timeoutMs = 25_000
): Promise<Record<string, unknown>> {
  const { apiUrl, apiKey } = getCryptoEnvConfig();
  if (!apiUrl || !apiKey) {
    throw new Error("Crypto gateway is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": apiKey,
      },
      body: JSON.stringify(body || {}),
      signal: controller.signal,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!res.ok) {
      throw new Error(
        typeof data.error === "string"
          ? data.error
          : `Gateway HTTP ${res.status}`
      );
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
