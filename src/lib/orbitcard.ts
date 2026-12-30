import crypto from "crypto";

export interface OrbitcardEnvelope<T = unknown> {
  code: number;
  msg?: string;
  message?: string;
  data: T;
  request_error?: {
    code?: string;
    source?: string;
    submission_outcome?: string;
    upstream_http_status?: number;
    upstream_code?: number | string;
    upstream_message?: string;
    retry_after_seconds?: number;
  };
}

export class OrbitcardApiError extends Error {
  httpStatus: number;
  code: number;
  payload: OrbitcardEnvelope | null;

  constructor(
    message: string,
    httpStatus: number,
    code: number,
    payload: OrbitcardEnvelope | null = null
  ) {
    super(message);
    this.name = "OrbitcardApiError";
    this.httpStatus = httpStatus;
    this.code = code;
    this.payload = payload;
  }
}

// 【功能】判断服务端是否已配置 Orbitcard API 密钥
export function isOrbitcardConfigured(): boolean {
  return Boolean(
    process.env.ORBITCARD_API_KEY?.trim() &&
      process.env.ORBITCARD_API_SECRET?.trim()
  );
}

// 【功能】生成符合 Orbitcard V1 规范的 HMAC-SHA256 签名并发送 POST 请求
export async function callOrbitcard<T = unknown>(
  path: string,
  bodyObj: Record<string, unknown> = {},
  options?: {
    idempotencyKey?: string;
    timeoutMs?: number;
  }
): Promise<{ httpStatus: number; envelope: OrbitcardEnvelope<T> }> {
  const baseUrl = (
    process.env.ORBITCARD_BASE_URL || "https://orbitcard.cc"
  ).replace(/\/+$/, "");
  const apiKey = process.env.ORBITCARD_API_KEY?.trim();
  const secret = process.env.ORBITCARD_API_SECRET?.trim();

  if (!apiKey || !secret) {
    throw new OrbitcardApiError(
      "Orbitcard API credentials are not configured in environment variables",
      503,
      -1
    );
  }

  const rawBody = JSON.stringify(bodyObj);
  const bodyBuffer = Buffer.from(rawBody, "utf8");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(24).toString("base64url");
  const bodyHash = crypto.createHash("sha256").update(bodyBuffer).digest("hex");
  const host = new URL(baseUrl).host;
  const idempotencyKey = options?.idempotencyKey ?? "";

  const canonical = [
    "ORBITCARD-HMAC-SHA256-V1",
    apiKey,
    timestamp,
    nonce,
    "POST",
    host,
    path,
    "",
    bodyHash,
    idempotencyKey,
  ].join("\n");

  const signature = crypto
    .createHmac("sha256", secret)
    .update(canonical, "utf8")
    .digest("hex");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-API-Key": apiKey,
    "X-Timestamp": timestamp,
    "X-Nonce": nonce,
    "X-Signature": signature,
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 45_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: rawBody,
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await response.text();
    let parsed: OrbitcardEnvelope<T>;
    try {
      parsed = JSON.parse(text) as OrbitcardEnvelope<T>;
    } catch {
      throw new OrbitcardApiError(
        `Invalid JSON response from Orbitcard (HTTP ${response.status})`,
        response.status,
        -2
      );
    }

    return { httpStatus: response.status, envelope: parsed };
  } finally {
    clearTimeout(timer);
  }
}

// 【功能】查询 Orbitcard 账号余额
export async function getAccountBalance() {
  return callOrbitcard<{
    available_balance: string;
    frozen_balance: string;
    total_balance: string;
    pending_deposit_amount?: string;
    estimated_card_balance?: string;
    updated_at?: string;
  }>("/api/open/v1/getAccountBalance", {});
}

// 【功能】查询可用虚拟卡产品码
export async function getProductCode() {
  return callOrbitcard<{
    list: Array<{
      product_code: string;
      bin?: string;
      card_type?: string;
      network?: string;
      media?: string;
      issuing_area?: string;
      remaining_open_card_num?: number | string | null;
      open_card_inventory_mode?: string;
      min_initial_amount?: string | number;
      min_retained_balance?: string | number;
    }>;
  }>("/api/open/v1/getProductCode", {});
}

// 【功能】申请单张或批量虚拟支付卡（带持久化幂等键）
export async function createCard(
  params: {
    product_code: string;
    amount: string;
    quantity?: number;
  },
  idempotencyKey: string
) {
  return callOrbitcard<{
    order_no?: string;
    card_id?: number;
    product_code?: string;
    initial_amount?: string;
    fee_amount?: string;
    total_debit_amount?: string;
    status?: string;
    completed?: boolean;
    retry_after_seconds?: number;
    processed_at?: string;
  }>(
    "/api/open/v1/createCard",
    {
      product_code: params.product_code,
      amount: params.amount,
      ...(params.quantity && params.quantity > 1
        ? { quantity: params.quantity }
        : {}),
    },
    { idempotencyKey, timeoutMs: 45_000 }
  );
}

// 【功能】查询本人支付卡列表
export async function getCardList(params?: {
  page?: number;
  page_size?: number;
  status?: string;
}) {
  return callOrbitcard<{
    list: Array<{
      card_id?: number;
      id?: number;
      status?: string;
      balance?: string | number;
      available_balance?: string | number;
      available_amount?: string | number;
      min_retained_balance?: string | number;
      card_number?: string;
      masked_card_number?: string;
      product_code?: string;
    }>;
    total: number;
    page: number;
    page_size: number;
  }>("/api/open/v1/getCardList", {
    page: params?.page ?? 1,
    page_size: params?.page_size ?? 50,
    ...(params?.status ? { status: params.status } : {}),
  });
}

// 【功能】查询单张支付卡最新余额与状态
export async function getCardDetail(cardId: number) {
  return callOrbitcard<{
    card_id?: number;
    id?: number;
    status?: string;
    balance?: string | number;
    available_balance?: string | number;
    available_amount?: string | number;
    min_retained_balance?: string | number;
  }>("/api/open/v1/cardDetail", {
    card_id: cardId,
    reveal_sensitive: false,
  });
}

// 【功能】为指定支付卡充值（带持久化幂等键）
export async function rechargeCard(
  cardId: number,
  amountUsd: string,
  idempotencyKey: string
) {
  return callOrbitcard<{
    order_no: string;
    amount: string;
    fee_amount?: string;
    total_debit_amount?: string;
    status: string;
    processed_at?: string;
  }>(
    "/api/open/v1/rechargeCard",
    { card_id: cardId, amount: amountUsd },
    { idempotencyKey, timeoutMs: 35_000 }
  );
}

// 【功能】将指定支付卡内余额退回主钱包（换卡轮换时回收资金，带持久化幂等键）
export async function refundCard(
  cardId: number,
  amountUsd: string,
  idempotencyKey: string
) {
  return callOrbitcard<{
    order_no?: string;
    amount?: string;
    status?: string;
    processed_at?: string;
  }>(
    "/api/open/v1/refundCard",
    { card_id: cardId, amount: amountUsd },
    { idempotencyKey, timeoutMs: 35_000 }
  );
}

// 【功能】销毁并删除无法继续使用的虚拟支付卡（带持久化幂等键）
export async function deleteCard(cardId: number, idempotencyKey: string) {
  return callOrbitcard<{
    card_id?: number;
    status?: string;
    processed_at?: string;
  }>(
    "/api/open/v1/deleteCard",
    { card_id: cardId },
    { idempotencyKey, timeoutMs: 35_000 }
  );
}

// 【功能】查询已启用的订阅套餐目录
export async function getSubscriptionPlans(
  serviceCode: "chatgpt" | "grok" | "google-one" | "all" = "all"
) {
  return callOrbitcard<{
    enabled: boolean;
    tier_id?: number;
    tier_name?: string;
    plans: Array<{
      type: string;
      name: string;
      category?: "subscription" | "credits";
      service_code?: "chatgpt" | "grok" | "google-one";
      requires_seat_quantity?: boolean;
      seat_configuration?: string;
      service_fee: string;
      fee_configured?: boolean;
    }>;
  }>("/api/open/v1/getSubscriptionPlans", { service_code: serviceCode });
}

// 【功能】查询指定套餐的可用支付地区与上游参考美元价
export async function getSubscriptionPaymentRegions(planType: string) {
  return callOrbitcard<{
    plan_type: string;
    payment_regions: Array<{
      code: string;
      default?: boolean;
      reference_price?: {
        amount?: string;
        currency?: string;
        observed_at?: string;
      };
    }>;
  }>("/api/open/v1/getSubscriptionPaymentRegions", { plan_type: planType });
}

// 【功能】创建自动订阅订单（带持久化幂等键）
export async function createSubscription(
  payload: Record<string, unknown>,
  idempotencyKey: string
) {
  return callOrbitcard<Record<string, unknown>>(
    "/api/open/v1/createSubscription",
    payload,
    { idempotencyKey, timeoutMs: 80_000 }
  );
}

// 【功能】查询完整订阅结果与人机验证任务
export async function getSubscription(query: {
  task_no?: string;
  client_order_no?: string;
  orderId?: string;
}) {
  return callOrbitcard<Record<string, unknown>>(
    "/api/open/v1/getSubscription",
    query,
    { timeoutMs: 15_000 }
  );
}

// 【功能】查询历史订阅列表
export async function getSubscriptionList(params?: {
  page?: number;
  page_size?: number;
  service_code?: "chatgpt" | "grok" | "google-one" | "all";
  status?: string;
  plan_type?: string;
}) {
  return callOrbitcard<{
    items: Record<string, unknown>[];
    total: number;
    page: number;
    page_size: number;
  }>("/api/open/v1/getSubscriptionList", params ?? { page: 1, page_size: 20 });
}

// 【功能】调用 GPT 账号小助手开放接口
export async function callGptAssistant(
  action:
    | "session"
    | "upgrade-price"
    | "auto-renewal"
    | "billing-portal"
    | "latest-session",
  body: Record<string, unknown>
) {
  return callOrbitcard<Record<string, unknown>>(
    `/api/open/v1/assistants/gpt/${action}`,
    body,
    { timeoutMs: 90_000 }
  );
}
