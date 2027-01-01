import crypto from "crypto";
import {
  getServerActivationGuide,
  isOrderEligibleForActivationGuide,
} from "@/lib/activation-guide";
import { formatLocalTime, getDb, getInternalHmacSecret } from "@/lib/db";
import { getEffectiveFxRate } from "@/lib/pricing-store";
import {
  AdminOrderRecord,
  CaptchaTask,
  OrderStatus,
  PaymentMethod,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

export interface StoredOrder extends SubscriptionOrder {
  estimatedUsd: number;
  actualCostUsd?: number;
  fxRate: number;
  costCny: number;
  profitCny: number;
  cardId?: number;
  upstreamTaskNo?: string;
  createCardIdempotencyKey?: string;
  createCardProductCode?: string;
  createCardInitialAmount?: string;
  rechargeIdempotencyKey: string;
  subscriptionIdempotencyKey: string;
  lastPolledAt?: number;
  serviceFeeUsdt?: string;
  feeStatus?: string;
}

interface OrderRow {
  order_no: string;
  service_code: ServiceCode;
  plan_type: string;
  plan_name: string;
  payment_region: string;
  seat_configuration: string | null;
  seat_quantity: number | null;
  amount_cny: number;
  payment_method: PaymentMethod;
  redeem_code: string | null;
  status: OrderStatus;
  subscription_succeeded: number | null;
  subscription_cancelled: number | null;
  target_email: string | null;
  failure_message: string | null;
  crypto_paid_usd: string | null;
  crypto_overpaid_usd: string | null;
  estimated_usd: number;
  actual_cost_usd: number | null;
  service_fee_usdt: string | null;
  fee_status: string | null;
  fx_rate: number;
  cost_cny: number;
  profit_cny: number;
  card_id: number | null;
  upstream_task_no: string | null;
  create_card_idempotency_key: string | null;
  create_card_product_code: string | null;
  create_card_initial_amount: string | null;
  recharge_idempotency_key: string;
  subscription_idempotency_key: string;
  last_polled_at: number | null;
  created_at: string;
  updated_at: string;
}

interface EphemeralCredential {
  raw: string | Record<string, unknown>;
  expiresAt: number;
}

const globalStore = globalThis as unknown as {
  __orbitCredentials?: Map<string, EphemeralCredential>;
  __orbitCaptchas?: Map<string, CaptchaTask>;
  __orbitLockedCards?: Set<number>;
  __orbitInFlightOrders?: Set<string>;
  __orbitEphemeralClaimKey?: string;
};

// 【功能】获取进程内临时凭证缓存（绝不落盘）
function getCredentialsMap(): Map<string, EphemeralCredential> {
  if (!globalStore.__orbitCredentials) {
    globalStore.__orbitCredentials = new Map();
  }
  return globalStore.__orbitCredentials;
}

// 【功能】获取进程内临时人机验证链接缓存（绝不落盘）
function getCaptchasMap(): Map<string, CaptchaTask> {
  if (!globalStore.__orbitCaptchas) {
    globalStore.__orbitCaptchas = new Map();
  }
  return globalStore.__orbitCaptchas;
}

// 【功能】获取支付卡并发锁集合
export function getLockedCardsSet(): Set<number> {
  if (!globalStore.__orbitLockedCards) {
    globalStore.__orbitLockedCards = new Set();
  }
  return globalStore.__orbitLockedCards;
}

// 【功能】获取正在履约中的订单锁集合
export function getInFlightOrdersSet(): Set<string> {
  if (!globalStore.__orbitInFlightOrders) {
    globalStore.__orbitInFlightOrders = new Set();
  }
  return globalStore.__orbitInFlightOrders;
}

// 【功能】根据售价、美元成本与汇率计算折合人民币成本与毛利
export function computeOrderEconomics(params: {
  amountCny: number;
  estimatedUsd: number;
  actualCostUsd?: number;
  serviceFeeUsdt?: string;
  fxRate: number;
}): { costCny: number; profitCny: number } {
  const baseUsd =
    typeof params.actualCostUsd === "number" && params.actualCostUsd > 0
      ? params.actualCostUsd
      : params.estimatedUsd;
  const serviceFee = Number(params.serviceFeeUsdt || 0);
  const totalUsd = baseUsd + (Number.isFinite(serviceFee) && serviceFee > 0 ? serviceFee : 0);
  const costCny = Number((totalUsd * params.fxRate).toFixed(2));
  const profitCny = Number((params.amountCny - costCny).toFixed(2));
  return { costCny, profitCny };
}

// 【功能】将数据库订单行转换为内存订单对象
function mapOrderRow(row: OrderRow): StoredOrder {
  const cachedCaptcha = getCaptchasMap().get(row.order_no);
  return {
    orderNo: row.order_no,
    serviceCode: row.service_code,
    planType: row.plan_type,
    planName: row.plan_name,
    paymentRegion: row.payment_region,
    seatConfiguration: row.seat_configuration ?? undefined,
    seatQuantity: row.seat_quantity ?? undefined,
    amountCny: row.amount_cny,
    paymentMethod: row.payment_method || "direct",
    redeemCode: row.redeem_code ?? undefined,
    status: row.status,
    subscriptionSucceeded:
      row.subscription_succeeded === null ? null : row.subscription_succeeded === 1,
    subscriptionCancelled:
      row.subscription_cancelled === null ? null : row.subscription_cancelled === 1,
    targetEmail: row.target_email ?? undefined,
    captcha: cachedCaptcha,
    failureMessage: row.failure_message ?? undefined,
    cryptoPaidUsd: row.crypto_paid_usd ?? undefined,
    cryptoOverpaidUsd: row.crypto_overpaid_usd ?? undefined,
    estimatedUsd: row.estimated_usd,
    actualCostUsd: row.actual_cost_usd ?? undefined,
    serviceFeeUsdt: row.service_fee_usdt ?? undefined,
    feeStatus: row.fee_status ?? undefined,
    fxRate: row.fx_rate,
    costCny: row.cost_cny,
    profitCny: row.profit_cny,
    cardId: row.card_id ?? undefined,
    upstreamTaskNo: row.upstream_task_no ?? undefined,
    createCardIdempotencyKey: row.create_card_idempotency_key ?? undefined,
    createCardProductCode: row.create_card_product_code ?? undefined,
    createCardInitialAmount: row.create_card_initial_amount ?? undefined,
    rechargeIdempotencyKey: row.recharge_idempotency_key,
    subscriptionIdempotencyKey: row.subscription_idempotency_key,
    lastPolledAt: row.last_polled_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export { formatLocalTime };

// 【功能】创建并持久化新订单到 SQLite，同时将临时凭据暂存于内存
export function createStoredOrder(
  input: {
    serviceCode: ServiceCode;
    planType: string;
    planName: string;
    paymentRegion: string;
    seatConfiguration?: string;
    seatQuantity?: number;
    amountCny: number;
    estimatedUsd: number;
    paymentMethod?: PaymentMethod;
    redeemCode?: string;
    targetEmail?: string;
  },
  credential?: string | Record<string, unknown>
): StoredOrder {
  const db = getDb();
  const now = formatLocalTime();
  const suffix = crypto.randomBytes(6).toString("hex").toUpperCase();
  const orderNo = `OP-${Date.now().toString().slice(-6)}-${suffix}`;
  const fxRate = getEffectiveFxRate();
  const { costCny, profitCny } = computeOrderEconomics({
    amountCny: input.amountCny,
    estimatedUsd: input.estimatedUsd,
    fxRate,
  });

  const createCardIdempotencyKey = `crd_${orderNo}_${crypto.randomBytes(6).toString("hex")}`;
  const rechargeIdempotencyKey = `rcg_${orderNo}_${crypto.randomBytes(6).toString("hex")}`;
  const subscriptionIdempotencyKey = `sub_${orderNo}_${crypto.randomBytes(6).toString("hex")}`;

  db.prepare(
    `INSERT INTO orders (
      order_no, service_code, plan_type, plan_name, payment_region,
      seat_configuration, seat_quantity, amount_cny, payment_method, redeem_code,
      status, subscription_succeeded, subscription_cancelled, target_email,
      failure_message, estimated_usd, actual_cost_usd, service_fee_usdt, fee_status,
      fx_rate, cost_cny, profit_cny, card_id, upstream_task_no,
      create_card_idempotency_key, create_card_product_code, create_card_initial_amount,
      recharge_idempotency_key, subscription_idempotency_key, last_polled_at,
      created_at, updated_at
    ) VALUES (
      @order_no, @service_code, @plan_type, @plan_name, @payment_region,
      @seat_configuration, @seat_quantity, @amount_cny, @payment_method, @redeem_code,
      'pending_payment', NULL, NULL, @target_email,
      NULL, @estimated_usd, NULL, NULL, NULL,
      @fx_rate, @cost_cny, @profit_cny, NULL, NULL,
      @create_card_idempotency_key, NULL, NULL,
      @recharge_idempotency_key, @subscription_idempotency_key, NULL,
      @created_at, @updated_at
    )`
  ).run({
    order_no: orderNo,
    service_code: input.serviceCode,
    plan_type: input.planType,
    plan_name: input.planName,
    payment_region: input.paymentRegion,
    seat_configuration: input.seatConfiguration ?? null,
    seat_quantity: input.seatQuantity ?? null,
    amount_cny: input.amountCny,
    payment_method: input.paymentMethod ?? "direct",
    redeem_code: input.redeemCode ?? null,
    target_email: input.targetEmail ?? null,
    estimated_usd: input.estimatedUsd,
    fx_rate: fxRate,
    cost_cny: costCny,
    profit_cny: profitCny,
    create_card_idempotency_key: createCardIdempotencyKey,
    recharge_idempotency_key: rechargeIdempotencyKey,
    subscription_idempotency_key: subscriptionIdempotencyKey,
    created_at: now,
    updated_at: now,
  });

  if (credential !== undefined) {
    setOrderCredential(orderNo, credential);
  }

  return getStoredOrder(orderNo)!;
}

const MAX_EPHEMERAL_CREDENTIALS = 1_000;

// 【功能】写入或更新内存中的临时账号凭证（30 分钟有效、自动清理过期项与 1000 条容量上限，绝不落盘）
export function setOrderCredential(
  orderNo: string,
  raw: string | Record<string, unknown>
): void {
  const creds = getCredentialsMap();
  const now = Date.now();
  for (const [k, v] of creds.entries()) {
    if (now >= v.expiresAt) {
      creds.delete(k);
    }
  }
  creds.delete(orderNo);
  while (creds.size >= MAX_EPHEMERAL_CREDENTIALS) {
    const oldestKey = creds.keys().next().value;
    if (oldestKey === undefined) break;
    creds.delete(oldestKey);
  }
  creds.set(orderNo, {
    raw,
    expiresAt: now + 30 * 60 * 1000,
  });
}

// 【功能】按订单号读取订单
export function getStoredOrder(orderNo: string): StoredOrder | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM orders WHERE order_no = ?")
    .get(orderNo) as OrderRow | undefined;
  return row ? mapOrderRow(row) : null;
}

// 【功能】原子抢占订单“待支付/已取消 → 已支付待填凭证”状态跃迁（防并发回调重复触发通知，并兜底保护取消后延迟到账回调）
export function claimOrderPaymentTransition(orderNo: string): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE orders
       SET status = 'awaiting_credential', failure_message = NULL, updated_at = ?
       WHERE order_no = ? AND status IN ('pending_payment', 'cancelled')`
    )
    .run(formatLocalTime(), orderNo);
  return res.changes === 1;
}

// 【功能】更新订单并持久化到 SQLite（自动重算成本与毛利）
export function updateStoredOrder(
  orderNo: string,
  patch: Partial<StoredOrder>
): StoredOrder | null {
  const existing = getStoredOrder(orderNo);
  if (!existing) return null;

  if ("captcha" in patch) {
    if (patch.captcha) {
      getCaptchasMap().set(orderNo, patch.captcha);
    } else {
      getCaptchasMap().delete(orderNo);
    }
  }

  const merged: StoredOrder = {
    ...existing,
    ...patch,
    updatedAt: formatLocalTime(),
  };

  const { costCny, profitCny } = computeOrderEconomics({
    amountCny: merged.amountCny,
    estimatedUsd: merged.estimatedUsd,
    actualCostUsd: merged.actualCostUsd,
    serviceFeeUsdt: merged.serviceFeeUsdt,
    fxRate: merged.fxRate,
  });
  merged.costCny = costCny;
  merged.profitCny = profitCny;

  const db = getDb();
  db.prepare(
    `UPDATE orders SET
      status = @status,
      subscription_succeeded = @subscription_succeeded,
      subscription_cancelled = @subscription_cancelled,
      target_email = @target_email,
      failure_message = @failure_message,
      crypto_paid_usd = @crypto_paid_usd,
      crypto_overpaid_usd = @crypto_overpaid_usd,
      actual_cost_usd = @actual_cost_usd,
      service_fee_usdt = @service_fee_usdt,
      fee_status = @fee_status,
      cost_cny = @cost_cny,
      profit_cny = @profit_cny,
      card_id = @card_id,
      upstream_task_no = @upstream_task_no,
      create_card_idempotency_key = @create_card_idempotency_key,
      create_card_product_code = @create_card_product_code,
      create_card_initial_amount = @create_card_initial_amount,
      recharge_idempotency_key = @recharge_idempotency_key,
      subscription_idempotency_key = @subscription_idempotency_key,
      last_polled_at = @last_polled_at,
      updated_at = @updated_at
     WHERE order_no = @order_no`
  ).run({
    order_no: orderNo,
    status: merged.status,
    subscription_succeeded:
      merged.subscriptionSucceeded === null
        ? null
        : merged.subscriptionSucceeded
        ? 1
        : 0,
    subscription_cancelled:
      merged.subscriptionCancelled === null
        ? null
        : merged.subscriptionCancelled
        ? 1
        : 0,
    target_email: merged.targetEmail ?? null,
    failure_message: merged.failureMessage ?? null,
    crypto_paid_usd: merged.cryptoPaidUsd ?? null,
    crypto_overpaid_usd: merged.cryptoOverpaidUsd ?? null,
    actual_cost_usd: merged.actualCostUsd ?? null,
    service_fee_usdt: merged.serviceFeeUsdt ?? null,
    fee_status: merged.feeStatus ?? null,
    cost_cny: merged.costCny,
    profit_cny: merged.profitCny,
    card_id: merged.cardId ?? null,
    upstream_task_no: merged.upstreamTaskNo ?? null,
    create_card_idempotency_key: merged.createCardIdempotencyKey ?? null,
    create_card_product_code: merged.createCardProductCode ?? null,
    create_card_initial_amount: merged.createCardInitialAmount ?? null,
    recharge_idempotency_key: merged.rechargeIdempotencyKey,
    subscription_idempotency_key: merged.subscriptionIdempotencyKey,
    last_polled_at: merged.lastPolledAt ?? null,
    updated_at: merged.updatedAt,
  });

  return merged;
}

// 【功能】读取并清理过期的临时凭证
export function peekOrderCredential(
  orderNo: string
): string | Record<string, unknown> | null {
  const creds = getCredentialsMap();
  const entry = creds.get(orderNo);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    creds.delete(orderNo);
    return null;
  }
  return entry.raw;
}

// 【功能】销毁内存中的订单凭证
export function consumeOrderCredential(orderNo: string): void {
  getCredentialsMap().delete(orderNo);
}

// 【功能】统计当前处理中的上游并发订单数量
export function countActiveUpstreamOrders(): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM orders
       WHERE status IN ('processing', 'awaiting_captcha', 'captcha_submitted')`
    )
    .get() as { cnt: number };
  return Number(row?.cnt || 0);
}

// 【功能】查询已被一卡一付专属套餐（如 Pro）占用过的支付卡 ID 集合，防止与其他订单混用
export function getDedicatedUsedCardIds(): Set<number> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT DISTINCT card_id FROM orders
       WHERE card_id IS NOT NULL AND plan_type LIKE 'gpt-pro-%'`
    )
    .all() as Array<{ card_id: number }>;
  const set = new Set<number>();
  for (const r of rows) {
    if (Number.isInteger(r.card_id) && r.card_id > 0) {
      set.add(r.card_id);
    }
  }
  return set;
}

// 【功能】查询订单列表（支持按单号列表、状态、支付方式或关键字过滤）
export function listStoredOrders(options?: {
  orderNos?: string[];
  query?: string;
  status?: OrderStatus | "all";
  paymentMethod?: PaymentMethod | "all";
  limit?: number;
}): StoredOrder[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (options?.orderNos && options.orderNos.length > 0) {
    const placeholders = options.orderNos.map(() => "?").join(",");
    where.push(`order_no IN (${placeholders})`);
    params.push(...options.orderNos);
  }
  if (options?.status && options.status !== "all") {
    where.push("status = ?");
    params.push(options.status);
  }
  if (options?.paymentMethod && options.paymentMethod !== "all") {
    where.push("payment_method = ?");
    params.push(options.paymentMethod);
  }
  const q = options?.query?.trim();
  if (q) {
    where.push(
      "(order_no LIKE ? OR target_email LIKE ? OR plan_name LIKE ? OR redeem_code LIKE ? OR upstream_task_no LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const limit = Math.max(1, Math.min(500, options?.limit ?? 200));
  const sql = `
    SELECT * FROM orders
    ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_at DESC
    LIMIT ?
  `;
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as OrderRow[];
  return rows.map(mapOrderRow);
}

export const ORDER_CLAIM_COOKIE = "orbit_order_claims";

// 【功能】收集所有可用的订单归属权签名密钥（首选独立密钥与 256 位内部随机密钥，隔离管理员密码防离线爆破，同时兼容历史订单）
function getOrderClaimSecrets(): string[] {
  const candidates = [
    process.env.ORDER_CLAIM_SECRET?.trim(),
    getInternalHmacSecret(),
    process.env.ORBITCARD_API_SECRET?.trim(),
  ].filter((v): v is string => Boolean(v));
  return Array.from(new Set(candidates));
}

// 【功能】使用指定密钥计算订单归属权 HMAC 摘要
function computeOrderClaimDigest(orderNo: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`order-claim:${orderNo.trim().toUpperCase()}`)
    .digest("hex")
    .slice(0, 24);
}

// 【功能】签发绑定订单号的买家归属权凭证（防止订单号泄露后被他人抢先激活截胡）
export function signOrderClaimToken(orderNo: string): string {
  const secrets = getOrderClaimSecrets();
  return computeOrderClaimDigest(orderNo, secrets[0]);
}

// 【功能】常量时间校验订单归属权凭证
export function verifyOrderClaimToken(
  orderNo: string,
  token: string | null | undefined
): boolean {
  if (!orderNo || !token || typeof token !== "string") return false;
  const clean = token.trim().toLowerCase();
  if (!/^[a-f0-9]{24}$/.test(clean)) return false;
  const cleanBuf = Buffer.from(clean, "utf8");
  for (const secret of getOrderClaimSecrets()) {
    const expected = computeOrderClaimDigest(orderNo, secret);
    if (crypto.timingSafeEqual(cleanBuf, Buffer.from(expected, "utf8"))) {
      return true;
    }
  }
  return false;
}

// 【功能】从买家 Cookie 中提取指定订单号的归属权凭证
export function extractOrderClaimFromCookie(
  cookieValue: string | undefined,
  orderNo: string
): string | undefined {
  if (!cookieValue || !orderNo) return undefined;
  const target = orderNo.trim().toUpperCase();
  for (const item of cookieValue.split("|")) {
    const dot = item.indexOf(".");
    if (dot <= 0) continue;
    const no = item.slice(0, dot).trim().toUpperCase();
    const tok = item.slice(dot + 1).trim();
    if (no === target && tok) return tok;
  }
  return undefined;
}

// 【功能】追加最新订单归属权凭证到 Cookie 值（最多保留最近 25 笔订单）
export function appendOrderClaimCookieValue(
  existingCookie: string | undefined,
  orderNo: string,
  claimToken: string
): string {
  const cleanNo = orderNo.trim().toUpperCase();
  const entry = `${cleanNo}.${claimToken}`;
  const rest = (existingCookie || "")
    .split("|")
    .map((s) => s.trim())
    .filter((s) => s.includes(".") && !s.toUpperCase().startsWith(`${cleanNo}.`));
  return [entry, ...rest].slice(0, 25).join("|");
}

// 【功能】对公开接口返回的目标邮箱做脱敏处理
function maskEmailForPublic(email?: string): string | undefined {
  if (!email) return undefined;
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***${domain}`;
}

// 【功能】对公开接口返回的卡密做脱敏处理（管理后台仍保留完整卡密）
function maskRedeemCodeForPublic(code?: string): string | undefined {
  if (!code) return undefined;
  const parts = code.split("-");
  if (parts.length < 4) return "***";
  return `${parts[0]}-${parts[1]}-****-${parts[parts.length - 1]}`;
}

// 【功能】对公开接口与下游白标接口返回的失败原因做脱敏清洗（隐去上游品牌、虚拟卡池内部术语与网关 5xx 细节）
export function sanitizePublicFailureMessage(
  msg?: string | null
): string | undefined {
  if (!msg) return undefined;
  const trimmed = msg.trim();
  if (!trimmed) return undefined;

  const hasAutoReturnNote = trimmed.includes("卡密已自动退回");
  const internalLeakPattern =
    /orbitcard|已自动轮换支付卡|轮换支付卡|上游拒绝受理|上游订阅失败|card\s*declined|insufficient\s*balance|card\s*pool|auto\s*card\s*creation|auto-create|card\s*recharge|payment\s*card\s*list|virtual\s*card\s*product|product_code|product\s*codes|available_amount|available_balance|min_retained_balance|http\s*50\d|status\s*code\s*50\d|\b50[0234]\b.*(?:gateway|upstream|bad|error)|bad\s*gateway|internal\s*server\s*error|relay_tracking_timeout|another\s+card\s+creation|no\s+available\s+(?:active\s+)?(?:virtual\s+|payment\s+)?card/i;

  if (internalLeakPattern.test(trimmed)) {
    return hasAutoReturnNote
      ? "直充发卡通道瞬时繁忙，卡密额度未扣除并已自动退回，请稍后重试"
      : "直充发卡通道瞬时繁忙，卡密/订单额度未扣除，请稍后重试";
  }

  return trimmed.replace(/https?:\/\/[a-z0-9.-]*orbitcard\.cc[^\s)]*/gi, "");
}

// 【功能】将内部订单转为安全的前端响应结构（脱敏邮箱、卡密、卡密拿货价与内部通道错误）
export function toPublicOrder(
  order: StoredOrder,
  ephemeralCaptcha?: CaptchaTask
): SubscriptionOrder {
  return {
    orderNo: order.orderNo,
    serviceCode: order.serviceCode,
    planType: order.planType,
    planName: order.planName,
    paymentRegion: order.paymentRegion,
    seatConfiguration: order.seatConfiguration,
    seatQuantity: order.seatQuantity,
    amountCny: order.paymentMethod === "redeem_code" ? 0 : order.amountCny,
    paymentMethod: order.paymentMethod,
    redeemCode: maskRedeemCodeForPublic(order.redeemCode),
    status: order.status,
    subscriptionSucceeded: order.subscriptionSucceeded,
    subscriptionCancelled: order.subscriptionCancelled,
    targetEmail: maskEmailForPublic(order.targetEmail),
    captcha: ephemeralCaptcha ?? order.captcha,
    failureMessage: sanitizePublicFailureMessage(order.failureMessage),
    cryptoPaidUsd: order.cryptoPaidUsd,
    cryptoOverpaidUsd: order.cryptoOverpaidUsd,
    activationGuide: isOrderEligibleForActivationGuide(order.status)
      ? getServerActivationGuide(order.serviceCode)
      : undefined,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

// 【功能】将内部订单转为管理后台完整财务与追踪结构（保留真实金额与原始上游诊断报错）
export function toAdminOrder(order: StoredOrder): AdminOrderRecord {
  return {
    ...toPublicOrder(order),
    amountCny: order.amountCny,
    redeemCode: order.redeemCode,
    targetEmail: order.targetEmail,
    failureMessage: order.failureMessage,
    estimatedUsd: order.estimatedUsd,
    actualCostUsd: order.actualCostUsd,
    serviceFeeUsdt: order.serviceFeeUsdt,
    feeStatus: order.feeStatus,
    fxRate: order.fxRate,
    costCny: order.costCny,
    profitCny: order.profitCny,
    cardId: order.cardId,
    upstreamTaskNo: order.upstreamTaskNo,
  };
}
