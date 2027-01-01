import crypto from "crypto";
import dns from "dns";
import https from "https";
import net from "net";
import { NextRequest } from "next/server";
import { isSameOriginMutation } from "@/lib/admin-auth";
import { isSafeExternalHttpsBaseUrl } from "@/lib/ai-support";
import { CATALOG_PLANS, SERVICE_META } from "@/lib/catalog";
import { formatLocalTime, getDb, getInternalHmacSecret } from "@/lib/db";
import {
  createStoredOrder,
  getStoredOrder,
  sanitizePublicFailureMessage,
  toPublicOrder,
  updateStoredOrder,
} from "@/lib/order-store";
import {
  getEffectiveCatalogPlans,
  getEffectiveFxRate,
  verifyPriceCoversUpstreamCost,
} from "@/lib/pricing-store";
import { checkRateLimit, getClientIp, getVerifiedClientIp } from "@/lib/rate-limit";
import { createRedeemCodesBatch } from "@/lib/redeem-store";
import { getEpayGatewayConfig } from "@/lib/site-config-store";
import { ServiceCode, SubscriptionOrder } from "@/types/subscription";

export const RESELLER_TOPUP_PLAN_TYPE = "__reseller_topup__";
export const RESELLER_SESSION_COOKIE = "orbit_reseller_session";

const KEY_RESELLER_GLOBAL_CFG = "reseller_global_config";
const KEY_UPSTREAM_ID_MAP = "upstream_sku_id_registry_v1";

export interface ResellerGlobalConfig {
  registrationEnabled: boolean;
  defaultDiscountPercent: number;
  minProfitFloorCny: number;
  wholesaleSkuOverrides: Record<string, number>;
}

export interface ResellerAccount {
  id: number;
  username: string;
  displayName: string;
  contact: string;
  ipWhitelist: string;
  balanceCents: number;
  balanceCny: string;
  totalRechargedCents: number;
  totalSpentCents: number;
  discountPercent: number;
  apiKey: string;
  status: "active" | "disabled";
  createdAt: string;
  updatedAt: string;
}

export interface ResellerOrderRecord {
  id: number;
  orderNo: string;
  resellerId: number;
  downstreamOrderNo?: string;
  skuId: number;
  productId: number;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  quantity: number;
  unitPriceCents: number;
  totalPriceCents: number;
  unitPriceCny: string;
  totalPriceCny: string;
  status: string;
  cards: string[];
  payloadText: string;
  callbackUrl?: string;
  traceId?: string;
  createdAt: string;
  deliveredAt: string;
}

export interface ResellerLedgerItem {
  id: number;
  resellerId: number;
  type: string;
  deltaCents: number;
  deltaCny: string;
  balanceAfterCents: number;
  balanceAfterCny: string;
  refNo?: string;
  note?: string;
  createdAt: string;
}

export type ResellerCardLifecycleStage =
  | "unused_fresh"
  | "unused_returned"
  | "processing"
  | "redeemed_succeeded"
  | "disabled"
  | "not_owned";

export interface ResellerCardStatusItem {
  code: string;
  owned: boolean;
  stage: ResellerCardLifecycleStage;
  stageLabel: string;
  wsOrderNo?: string;
  downstreamOrderNo?: string;
  purchasedAt?: string;
  serviceCode?: ServiceCode;
  planType?: string;
  planName?: string;
  paymentRegion?: string;
  usedAt?: string;
  maskedTargetEmail?: string;
  lastFailureReason?: string;
}

export interface WholesaleSkuView {
  skuId: number;
  productId: number;
  skuCode: string;
  serviceCode: ServiceCode;
  categoryId: number;
  planType: string;
  planName: string;
  billingCycle: string;
  regionCode: string;
  regionName: string;
  estimatedCostCny: number;
  retailPriceCny: number;
  wholesalePriceCny: number;
  estimatedProfitCny: number;
  overridePriceCny?: number;
  wholesalePriceText: string;
  retailPriceText: string;
}

interface ResellerRow {
  id: number;
  username: string;
  password_hash: string;
  display_name: string;
  contact: string;
  ip_whitelist?: string;
  balance_cents: number;
  total_recharged_cents: number;
  total_spent_cents: number;
  discount_percent: number;
  api_key: string;
  api_secret_enc: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface ResellerOrderRow {
  id: number;
  order_no: string;
  reseller_id: number;
  downstream_order_no: string | null;
  sku_id: number;
  product_id: number;
  service_code: ServiceCode;
  plan_type: string;
  plan_name: string;
  payment_region: string;
  quantity: number;
  unit_price_cents: number;
  total_price_cents: number;
  status: string;
  cards_json: string;
  payload_text: string;
  callback_url: string | null;
  trace_id: string | null;
  created_at: string;
  delivered_at: string;
}

interface UpstreamIdRegistry {
  nextProductId: number;
  nextSkuId: number;
  products: Record<string, number>;
  skus: Record<string, number>;
}

const globalResellerCache = globalThis as unknown as {
  __orbitResellerAesKey?: Buffer;
  __orbitResellerLoginLocks?: Map<string, { failures: number[]; lockedUntil: number }>;
  __orbitDujiaoPostNonces?: Map<string, number>;
};

// 【功能】将整数分格式化为保留两位小数的人民币字符串
export function centsToCnyString(cents: number): string {
  return (cents / 100).toFixed(2);
}

// 【功能】派生用于加密存储分销商 API Secret 的 256 位 AES-GCM 密钥
function getSecretEncryptionKey(): Buffer {
  if (!globalResellerCache.__orbitResellerAesKey) {
    globalResellerCache.__orbitResellerAesKey = crypto.scryptSync(
      getInternalHmacSecret(),
      "orbitcard-reseller-aes-gcm-v1",
      32
    );
  }
  return globalResellerCache.__orbitResellerAesKey;
}

// 【功能】使用 AES-256-GCM 加密分销商 API Secret 后落盘
function encryptApiSecret(plainSecret: string): string {
  const key = getSecretEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainSecret, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

// 【功能】解密分销商 API Secret 供 HMAC 签名校验与回调签名使用
export function decryptResellerApiSecret(enc: string): string {
  const parts = enc.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted secret format");
  }
  const key = getSecretEncryptionKey();
  const iv = Buffer.from(parts[1], "hex");
  const tag = Buffer.from(parts[2], "hex");
  const data = Buffer.from(parts[3], "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// 【功能】使用 scrypt 强哈希算法计算分销商登录密码摘要
function hashResellerPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

// 【功能】常量时间校验分销商登录密码与 scrypt 摘要是否匹配
function verifyResellerPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// 【功能】规范化并校验 IP 白名单列表字符串（逗号或换行分隔）
function normalizeIpWhitelist(raw?: string): string {
  if (!raw) return "";
  const items = raw
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const valid: string[] = [];
  for (const item of items) {
    if (net.isIP(item) && !valid.includes(item)) {
      valid.push(item);
    } else if (!net.isIP(item)) {
      throw new Error(`IP 白名单格式不正确：${item}`);
    }
  }
  return valid.slice(0, 20).join(", ");
}

// 【功能】检查客户端请求 IP 是否命中分销商配置的 IP 白名单（未配置则放行，已配置则严格闭锁校验）
export function isIpAllowedByWhitelist(
  whitelistRaw: string | undefined,
  clientIp?: string
): boolean {
  const list = (whitelistRaw || "")
    .split(/[\s,;]+/)
    .map((x) => x.trim().replace(/^::ffff:/i, "").toLowerCase())
    .filter(Boolean);
  if (list.length === 0) return true;
  if (!clientIp) return false;
  const cleanClient = clientIp.trim().replace(/^::ffff:/i, "").toLowerCase();
  if (!cleanClient || !net.isIP(cleanClient)) return false;
  return list.includes(cleanClient);
}

// 【功能】将数据库分销商行转换为脱敏业务对象
function mapResellerRow(row: ResellerRow): ResellerAccount {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    contact: row.contact || "",
    ipWhitelist: row.ip_whitelist || "",
    balanceCents: row.balance_cents,
    balanceCny: centsToCnyString(row.balance_cents),
    totalRechargedCents: row.total_recharged_cents,
    totalSpentCents: row.total_spent_cents,
    discountPercent: row.discount_percent,
    apiKey: row.api_key,
    status: row.status === "disabled" ? "disabled" : "active",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// 【功能】将数据库分销采购单行转换为业务对象
function mapResellerOrderRow(row: ResellerOrderRow): ResellerOrderRecord {
  let cards: string[] = [];
  try {
    const parsed = JSON.parse(row.cards_json);
    if (Array.isArray(parsed)) {
      cards = parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    cards = [];
  }
  return {
    id: row.id,
    orderNo: row.order_no,
    resellerId: row.reseller_id,
    downstreamOrderNo: row.downstream_order_no || undefined,
    skuId: row.sku_id,
    productId: row.product_id,
    serviceCode: row.service_code,
    planType: row.plan_type,
    planName: row.plan_name,
    paymentRegion: row.payment_region,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    totalPriceCents: row.total_price_cents,
    unitPriceCny: centsToCnyString(row.unit_price_cents),
    totalPriceCny: centsToCnyString(row.total_price_cents),
    status: row.status,
    cards,
    payloadText: row.payload_text,
    callbackUrl: row.callback_url || undefined,
    traceId: row.trace_id || undefined,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
  };
}

// 【功能】读取全局分销配置（开放注册开关、默认折扣率、保底利润与单 SKU 批发价覆写）
export function getResellerGlobalConfig(): ResellerGlobalConfig {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_RESELLER_GLOBAL_CFG) as { value?: string } | undefined;
  let parsed: Partial<ResellerGlobalConfig> = {};
  if (row?.value) {
    try {
      parsed = JSON.parse(row.value) as Partial<ResellerGlobalConfig>;
    } catch {
      parsed = {};
    }
  }
  const discount = Number(parsed.defaultDiscountPercent);
  const floor = Number(parsed.minProfitFloorCny);
  const overrides: Record<string, number> = Object.create(null);
  if (parsed.wholesaleSkuOverrides && typeof parsed.wholesaleSkuOverrides === "object") {
    for (const [k, v] of Object.entries(parsed.wholesaleSkuOverrides)) {
      if (/^\d{3,10}$/.test(k)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) {
          overrides[k] = Number(n.toFixed(2));
        }
      }
    }
  }
  return {
    registrationEnabled:
      typeof parsed.registrationEnabled === "boolean"
        ? parsed.registrationEnabled
        : true,
    defaultDiscountPercent:
      Number.isFinite(discount) && discount >= 50 && discount <= 100
        ? Number(discount.toFixed(2))
        : 95,
    minProfitFloorCny:
      Number.isFinite(floor) && floor >= 0 && floor <= 200
        ? Number(floor.toFixed(2))
        : 1.5,
    wholesaleSkuOverrides: overrides,
  };
}

// 【功能】保存管理员修改的全局分销配置与单 SKU 批发价覆写
export function saveResellerGlobalConfig(
  patch: Partial<ResellerGlobalConfig> & {
    skuPricePatch?: Record<string, number | null>;
  }
): ResellerGlobalConfig {
  const current = getResellerGlobalConfig();
  const nextDiscount = Number(patch.defaultDiscountPercent);
  const nextFloor = Number(patch.minProfitFloorCny);
  const nextOverrides: Record<string, number> = Object.assign(
    Object.create(null) as Record<string, number>,
    current.wholesaleSkuOverrides
  );

  if (patch.skuPricePatch && typeof patch.skuPricePatch === "object") {
    for (const [skuKey, rawVal] of Object.entries(patch.skuPricePatch)) {
      if (!/^\d{3,10}$/.test(skuKey)) continue;
      if (rawVal === null || rawVal === 0) {
        delete nextOverrides[skuKey];
      } else {
        const num = Number(rawVal);
        if (Number.isFinite(num) && num > 0) {
          nextOverrides[skuKey] = Number(num.toFixed(2));
        }
      }
    }
  }

  const next: ResellerGlobalConfig = {
    registrationEnabled:
      typeof patch.registrationEnabled === "boolean"
        ? patch.registrationEnabled
        : current.registrationEnabled,
    defaultDiscountPercent:
      Number.isFinite(nextDiscount) && nextDiscount >= 50 && nextDiscount <= 100
        ? Number(nextDiscount.toFixed(2))
        : current.defaultDiscountPercent,
    minProfitFloorCny:
      Number.isFinite(nextFloor) && nextFloor >= 0 && nextFloor <= 200
        ? Number(nextFloor.toFixed(2))
        : current.minProfitFloorCny,
    wholesaleSkuOverrides: nextOverrides,
  };
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_RESELLER_GLOBAL_CFG, JSON.stringify(next), formatLocalTime());
  return next;
}

// 【功能】根据分销商密码哈希派生会话绑定指纹（修改或重置密码后历史 Cookie 立即自动失效）
function computePasswordSessionFingerprint(passwordHash: string): string {
  return crypto
    .createHash("sha256")
    .update(`reseller-pwd-fp:${passwordHash}`)
    .digest("hex")
    .slice(0, 24);
}

// 【功能】签发绑定当前密码指纹的分销商网页控制台会话令牌
export function signResellerSessionToken(resellerId: number): string {
  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM resellers WHERE id = ?")
    .get(resellerId) as { password_hash: string } | undefined;
  const pwdFp = computePasswordSessionFingerprint(row?.password_hash || "");
  const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  const payload = `${resellerId}.${expiresAt}`;
  const sig = crypto
    .createHmac(
      "sha256",
      `orbitcard-reseller-sess:${getInternalHmacSecret()}:${pwdFp}`
    )
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

// 【功能】从请求 Cookie 中校验同源防伪策略与密码指纹，加载当前活跃分销商账号
export function getAuthenticatedResellerFromRequest(
  request: NextRequest
): ResellerAccount | null {
  if (!isSameOriginMutation(request)) {
    return null;
  }
  const raw = request.cookies.get(RESELLER_SESSION_COOKIE)?.value?.trim();
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const resellerId = Number(parts[0]);
  const expiresAt = Number(parts[1]);
  const sig = parts[2].toLowerCase();
  if (
    !Number.isInteger(resellerId) ||
    resellerId <= 0 ||
    !Number.isFinite(expiresAt) ||
    expiresAt < Math.floor(Date.now() / 1000) ||
    !/^[a-f0-9]{64}$/.test(sig)
  ) {
    return null;
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow | undefined;
  if (!row || row.status !== "active") return null;

  const pwdFp = computePasswordSessionFingerprint(row.password_hash);
  const expected = crypto
    .createHmac(
      "sha256",
      `orbitcard-reseller-sess:${getInternalHmacSecret()}:${pwdFp}`
    )
    .update(`${resellerId}.${expiresAt}`)
    .digest("hex")
    .toLowerCase();
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return mapResellerRow(row);
}

// 【功能】注册新分销商账号并生成初始 API Key 与 API Secret
export function registerReseller(input: {
  username: string;
  password: string;
  displayName?: string;
  contact?: string;
  bypassOpenCheck?: boolean;
  discountPercent?: number;
  initialBalanceCny?: number;
  ipWhitelist?: string;
}): { account: ResellerAccount; apiSecret: string } {
  const globalCfg = getResellerGlobalConfig();
  if (!input.bypassOpenCheck && !globalCfg.registrationEnabled) {
    throw new Error("当前暂未开放自助注册，请联系站长开通分销账号");
  }
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9_.@-]{3,48}$/.test(username)) {
    throw new Error("账号请使用 3~48 位字母、数字或邮箱格式");
  }
  if (input.password.length < 8 || input.password.length > 100) {
    throw new Error("登录密码长度需在 8~100 位之间");
  }

  const cleanWhitelist = normalizeIpWhitelist(input.ipWhitelist);
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM resellers WHERE username = ?")
    .get(username);
  if (existing) {
    throw new Error("该账号已存在，请更换其他账号名");
  }

  const apiKey = `rk_${crypto.randomBytes(16).toString("hex")}`;
  const apiSecret = `rs_${crypto.randomBytes(24).toString("hex")}`;
  const now = formatLocalTime();
  const disc =
    typeof input.discountPercent === "number" &&
    Number.isFinite(input.discountPercent)
      ? Number(Math.min(100, Math.max(50, input.discountPercent)).toFixed(2))
      : globalCfg.defaultDiscountPercent;
  const initBalCents =
    typeof input.initialBalanceCny === "number" &&
    Number.isFinite(input.initialBalanceCny) &&
    input.initialBalanceCny > 0
      ? Math.round(input.initialBalanceCny * 100)
      : 0;

  const tx = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO resellers (
          username, password_hash, display_name, contact, ip_whitelist,
          balance_cents, total_recharged_cents, total_spent_cents,
          discount_percent, api_key, api_secret_enc, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'active', ?, ?)`
      )
      .run(
        username,
        hashResellerPassword(input.password),
        (input.displayName || "").trim().slice(0, 48) || username,
        (input.contact || "").trim().slice(0, 64),
        cleanWhitelist,
        initBalCents,
        initBalCents,
        disc,
        apiKey,
        encryptApiSecret(apiSecret),
        now,
        now
      );
    const newId = Number(res.lastInsertRowid);
    if (initBalCents > 0) {
      db.prepare(
        `INSERT INTO reseller_ledger (
          reseller_id, type, delta_cents, balance_after_cents, ref_no, note, created_at
        ) VALUES (?, 'admin_adjust', ?, ?, 'INIT', '开户初始授信入账', ?)`
      ).run(newId, initBalCents, initBalCents, now);
    }
    return db
      .prepare("SELECT * FROM resellers WHERE id = ?")
      .get(newId) as ResellerRow;
  });

  const row = tx.immediate();
  return { account: mapResellerRow(row), apiSecret };
}

// 【功能】获取分销商单账号密码防爆破锁定表（防御分布式代理池轮换 IP 撞库）
function getResellerAccountLocks() {
  if (!globalResellerCache.__orbitResellerLoginLocks) {
    globalResellerCache.__orbitResellerLoginLocks = new Map();
  }
  return globalResellerCache.__orbitResellerLoginLocks;
}

// 【功能】校验分销商账号密码登录（含单账号失败锁定防分布式代理池爆破）
export function authenticateResellerLogin(
  rawUsername: string,
  password: string
): ResellerAccount {
  const username = rawUsername.trim().toLowerCase();
  if (!username || !password) {
    throw new Error("账号或密码错误");
  }

  const now = Date.now();
  const locks = getResellerAccountLocks();
  if (locks.size > 2000) {
    for (const [k, v] of locks.entries()) {
      if (v.lockedUntil <= now && v.failures.every((t) => now - t > 10 * 60_000)) {
        locks.delete(k);
      }
    }
  }
  const lockEntry = locks.get(username);
  if (lockEntry && lockEntry.lockedUntil > now) {
    const waitSec = Math.max(1, Math.ceil((lockEntry.lockedUntil - now) / 1000));
    throw new Error(`该账号密码连续输错已被临时保护锁定，请 ${waitSec} 秒后再试`);
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE username = ?")
    .get(username) as ResellerRow | undefined;
  if (!row || !verifyResellerPassword(password, row.password_hash)) {
    const cur = locks.get(username) ?? { failures: [], lockedUntil: 0 };
    cur.failures = cur.failures.filter((t) => now - t < 10 * 60_000);
    cur.failures.push(now);
    if (cur.failures.length >= 8) {
      cur.lockedUntil = now + 15 * 60_000;
    }
    locks.set(username, cur);
    throw new Error("账号或密码错误");
  }
  locks.delete(username);
  if (row.status !== "active") {
    throw new Error("该分销账号已被停用，请联系站长");
  }
  return mapResellerRow(row);
}

// 【功能】分销商自助更新个人资料与 API 服务器 IP 白名单
export function updateResellerSelfProfile(
  resellerId: number,
  input: { displayName?: string; contact?: string; ipWhitelist?: string }
): ResellerAccount {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow | undefined;
  if (!row) throw new Error("账号不存在");

  const nextName =
    input.displayName !== undefined
      ? input.displayName.trim().slice(0, 48) || row.username
      : row.display_name;
  const nextContact =
    input.contact !== undefined
      ? input.contact.trim().slice(0, 64)
      : row.contact;
  const nextWhitelist =
    input.ipWhitelist !== undefined
      ? normalizeIpWhitelist(input.ipWhitelist)
      : row.ip_whitelist || "";

  const now = formatLocalTime();
  db.prepare(
    `UPDATE resellers
     SET display_name = ?, contact = ?, ip_whitelist = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextName, nextContact, nextWhitelist, now, resellerId);

  const updated = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow;
  return mapResellerRow(updated);
}

// 【功能】分销商自助校验旧密码并修改新登录密码
export function changeResellerSelfPassword(
  resellerId: number,
  currentPassword: string,
  newPassword: string
): void {
  if (newPassword.length < 8 || newPassword.length > 100) {
    throw new Error("新密码长度需在 8 ~ 100 位之间");
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow | undefined;
  if (!row || !verifyResellerPassword(currentPassword, row.password_hash)) {
    throw new Error("当前旧密码输入错误");
  }
  db.prepare(
    "UPDATE resellers SET password_hash = ?, updated_at = ? WHERE id = ?"
  ).run(hashResellerPassword(newPassword), formatLocalTime(), resellerId);
}

// 【功能】读取当前分销商的明文 API Secret（仅限已登录分销商本人在控制台查看或轮换）
export function revealResellerApiSecret(resellerId: number): string {
  const db = getDb();
  const row = db
    .prepare("SELECT api_secret_enc FROM resellers WHERE id = ?")
    .get(resellerId) as { api_secret_enc: string } | undefined;
  if (!row) throw new Error("Reseller not found");
  return decryptResellerApiSecret(row.api_secret_enc);
}

// 【功能】重置分销商的 API Secret（旧密钥立即失效）
export function rotateResellerApiSecret(resellerId: number): {
  apiKey: string;
  apiSecret: string;
} {
  const db = getDb();
  const nextSecret = `rs_${crypto.randomBytes(24).toString("hex")}`;
  const now = formatLocalTime();
  db.prepare(
    "UPDATE resellers SET api_secret_enc = ?, updated_at = ? WHERE id = ?"
  ).run(encryptApiSecret(nextSecret), now, resellerId);
  const row = db
    .prepare("SELECT api_key FROM resellers WHERE id = ?")
    .get(resellerId) as { api_key: string } | undefined;
  if (!row) throw new Error("Reseller not found");
  return { apiKey: row.api_key, apiSecret: nextSecret };
}

// 【功能】执行 Dujiao-Next 协议本地签名往返自检并返回联调诊断报文
export function runResellerDujiaoSelfTest(resellerId: number): {
  ok: boolean;
  latencyMs: number;
  headersSample: Record<string, string>;
  pingResponse: Record<string, unknown>;
  skuCount: number;
} {
  const started = Date.now();
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow | undefined;
  if (!row) throw new Error("账号不存在");
  const account = mapResellerRow(row);
  const secret = decryptResellerApiSecret(row.api_secret_enc);
  const ts = Math.floor(Date.now() / 1000);
  const sig = computeDujiaoSignature(
    secret,
    "POST",
    "/api/v1/upstream/ping",
    ts,
    ""
  );
  const catalog = getWholesaleCatalogForReseller(account.discountPercent);
  return {
    ok: true,
    latencyMs: Math.max(1, Date.now() - started),
    headersSample: {
      "Dujiao-Next-Api-Key": account.apiKey,
      "Dujiao-Next-Timestamp": String(ts),
      "Dujiao-Next-Signature": sig,
    },
    pingResponse: {
      ok: true,
      protocol_version: "1.0",
      user_id: account.id,
      balance: account.balanceCny,
      currency: "CNY",
    },
    skuCount: catalog.skus.length,
  };
}

// 【功能】获取或初始化持久化的上游商品 ID 与 SKU ID 映射表（确保下游 Dujiao-Next 绑定的整数 ID 永久稳定）
function getOrInitUpstreamIdRegistry(): UpstreamIdRegistry {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_UPSTREAM_ID_MAP) as { value?: string } | undefined;

  let reg: UpstreamIdRegistry = {
    nextProductId: 1001,
    nextSkuId: 10001,
    products: {},
    skus: {},
  };
  if (row?.value) {
    try {
      const parsed = JSON.parse(row.value) as UpstreamIdRegistry;
      if (parsed && typeof parsed.products === "object" && typeof parsed.skus === "object") {
        reg = parsed;
      }
    } catch {}
  }

  let dirty = false;
  const allPlans = [...CATALOG_PLANS, ...getEffectiveCatalogPlans()];
  for (const p of allPlans) {
    if (!reg.products[p.type]) {
      reg.products[p.type] = reg.nextProductId++;
      dirty = true;
    }
    for (const r of p.regions) {
      const skuKey = `${p.type}:${r.code.toUpperCase()}`;
      if (!reg.skus[skuKey]) {
        reg.skus[skuKey] = reg.nextSkuId++;
        dirty = true;
      }
    }
  }

  if (dirty || !row?.value) {
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(KEY_UPSTREAM_ID_MAP, JSON.stringify(reg), formatLocalTime());
  }
  return reg;
}

// 【功能】返回服务分类对应的 Dujiao-Next 固定分类整数 ID
export function getCategoryIdForService(serviceCode: ServiceCode): number {
  if (serviceCode === "chatgpt") return 101;
  if (serviceCode === "grok") return 102;
  return 103;
}

// 【功能】按垫资成本档位计算阶梯递增的最低批发保底毛利（垫资越大、独立开卡风险越高，保底毛利率越高）
function computeProgressiveProfitFloorCny(
  estimatedCostCny: number,
  minFlatFloorCny: number
): number {
  if (estimatedCostCny <= 0) return 0;
  let rate = 0.024;
  if (estimatedCostCny >= 1400) {
    rate = 0.055;
  } else if (estimatedCostCny >= 500) {
    rate = 0.045;
  } else if (estimatedCostCny >= 150) {
    rate = 0.038;
  }
  return Number(Math.max(minFlatFloorCny, estimatedCostCny * rate).toFixed(2));
}

// 【功能】计算指定分销商在全部商品与地区 SKU 上的实时供货批发价（支持单 SKU 独立控价与阶梯成本保底熔断）
export function getWholesaleCatalogForReseller(discountPercent: number): {
  categories: Array<{
    id: number;
    parent_id: number;
    slug: string;
    name: Record<string, string>;
    icon: string;
    sort_order: number;
  }>;
  skus: WholesaleSkuView[];
  bySkuId: Map<number, WholesaleSkuView>;
  byProductId: Map<number, WholesaleSkuView[]>;
} {
  const reg = getOrInitUpstreamIdRegistry();
  const plans = getEffectiveCatalogPlans();
  const fxRate = getEffectiveFxRate();
  const globalCfg = getResellerGlobalConfig();
  const safeDiscount = Math.min(100, Math.max(50, discountPercent)) / 100;

  const categories = [
    {
      id: 101,
      parent_id: 0,
      slug: "chatgpt",
      name: { "zh-CN": "ChatGPT 官方会员", "en-US": "ChatGPT Subscriptions" },
      icon: "",
      sort_order: 1,
    },
    {
      id: 102,
      parent_id: 0,
      slug: "grok",
      name: { "zh-CN": "xAI Grok 官方会员", "en-US": "xAI Grok Subscriptions" },
      icon: "",
      sort_order: 2,
    },
    {
      id: 103,
      parent_id: 0,
      slug: "google-one",
      name: { "zh-CN": "Gemini / Google One 会员", "en-US": "Gemini & Google One" },
      icon: "",
      sort_order: 3,
    },
  ];

  const skus: WholesaleSkuView[] = [];
  const bySkuId = new Map<number, WholesaleSkuView>();
  const byProductId = new Map<number, WholesaleSkuView[]>();

  for (const plan of plans) {
    const productId = reg.products[plan.type];
    const categoryId = getCategoryIdForService(plan.serviceCode);
    const svcFee = plan.serviceCode === "chatgpt" ? 0.15 : 0;

    for (const region of plan.regions) {
      const regCode = region.code.toUpperCase();
      const skuKey = `${plan.type}:${regCode}`;
      const skuId = reg.skus[skuKey];
      const retailCny = Number(region.priceCny.toFixed(2));
      const refUsd = region.refUsd ?? 0;
      const estimatedCostCny =
        refUsd > 0 ? Number(((refUsd + svcFee) * fxRate).toFixed(2)) : 0;
      const hardAntiLossFloor =
        estimatedCostCny > 0 ? Number((estimatedCostCny + 0.5).toFixed(2)) : 0;
      const progressiveFloorProfit = computeProgressiveProfitFloorCny(
        estimatedCostCny,
        globalCfg.minProfitFloorCny
      );
      const autoDiscountFloor =
        estimatedCostCny > 0
          ? Number((estimatedCostCny + progressiveFloorProfit).toFixed(2))
          : 0;

      const explicitOverride = globalCfg.wholesaleSkuOverrides[String(skuId)];
      let wholesaleCny: number;
      if (explicitOverride !== undefined && explicitOverride > 0) {
        const vipRatio =
          discountPercent < globalCfg.defaultDiscountPercent
            ? discountPercent / Math.max(1, globalCfg.defaultDiscountPercent)
            : 1;
        wholesaleCny = Number(
          Math.max(explicitOverride * vipRatio, hardAntiLossFloor).toFixed(2)
        );
      } else {
        const discounted = retailCny * safeDiscount;
        wholesaleCny = Number(
          Math.max(discounted, autoDiscountFloor, hardAntiLossFloor).toFixed(2)
        );
      }

      const estimatedProfitCny = Number(
        (wholesaleCny - estimatedCostCny).toFixed(2)
      );

      const item: WholesaleSkuView = {
        skuId,
        productId,
        skuCode: `${plan.type}_${regCode}`.toUpperCase(),
        serviceCode: plan.serviceCode,
        categoryId,
        planType: plan.type,
        planName: plan.name,
        billingCycle: plan.billingCycle ?? "月付",
        regionCode: regCode,
        regionName: region.label,
        estimatedCostCny,
        retailPriceCny: retailCny,
        wholesalePriceCny: wholesaleCny,
        estimatedProfitCny,
        overridePriceCny: explicitOverride,
        wholesalePriceText: wholesaleCny.toFixed(2),
        retailPriceText: retailCny.toFixed(2),
      };
      skus.push(item);
      bySkuId.set(skuId, item);
      const list = byProductId.get(productId) ?? [];
      list.push(item);
      byProductId.set(productId, list);
    }
  }

  return { categories, skus, bySkuId, byProductId };
}

// 【功能】返回商品对应的官方模型矢量图标路径
function getProductOfficialLogoPath(
  serviceCode: ServiceCode,
  planType: string
): string {
  if (serviceCode === "chatgpt") {
    return planType.toLowerCase().startsWith("gpt-pro-")
      ? "/brand/models/openai-gold.svg"
      : "/brand/models/openai-green.svg";
  }
  if (serviceCode === "grok") {
    return "/brand/models/grok-white.svg";
  }
  return "/brand/models/gemini-color.svg";
}

// 【功能】构造单个商品的 Dujiao-Next 标准 UpstreamProduct JSON 对象
export function formatDujiaoUpstreamProduct(
  productId: number,
  productSkus: WholesaleSkuView[],
  originHint?: string
) {
  const first = productSkus[0];
  const sortedPrices = [...productSkus].sort(
    (a, b) => a.wholesalePriceCny - b.wholesalePriceCny
  );
  const minSku = sortedPrices[0];
  const svcMeta = SERVICE_META[first.serviceCode];
  const updatedIso = new Date().toISOString();
  const origin = resolveSiteOrigin(originHint);
  const logoPath = getProductOfficialLogoPath(first.serviceCode, first.planType);

  return {
    id: productId,
    category_id: first.categoryId,
    slug: first.planType.replace(/_/g, "-"),
    title: {
      "zh-CN": `${svcMeta?.label || ""} ${first.planName}`.trim(),
      "en-US": `${svcMeta?.label || ""} ${first.planName}`.trim(),
    },
    description: {
      "zh-CN": "免账号密码 · 24h 全自动卡密核销直充官网",
      "en-US": "Passwordless 24/7 automated official subscription top-up card",
    },
    content: {
      "zh-CN":
        "下单后自动发放一次性充值卡密与无痕自助核销地址，买家打开核销地址验证卡密后按页面指引提交即可 30 秒自动直充到账。",
      "en-US":
        "Automatically delivers a one-time redeem code and neutral self-service activation link upon payment.",
    },
    seo_meta: { title: {}, keywords: {}, description: {} },
    images: origin ? [`${origin}${logoPath}`] : [],
    tags: [first.serviceCode, first.billingCycle],
    price_amount: minSku.wholesalePriceText,
    original_price: minSku.retailPriceText,
    currency: "CNY",
    fulfillment_type: "auto",
    manual_form_schema: {},
    is_active: true,
    stock_status: "in_stock",
    stock_quantity: -1,
    skus: productSkus.map((s) => ({
      id: s.skuId,
      sku_code: s.skuCode,
      name: {
        "zh-CN": `${s.regionName} (${s.regionCode})`,
        "en-US": `${s.regionCode} Region`,
      },
      spec_values: {
        region: s.regionName,
      },
      price_amount: s.wholesalePriceText,
      original_price: s.retailPriceText,
      currency: "CNY",
      stock_status: "in_stock",
      stock_quantity: -1,
      min_quantity: 1,
      max_quantity: 50,
      is_active: true,
    })),
    updated_at: updatedIso,
  };
}

// 【功能】按 Dujiao-Next 官方 HMAC-SHA256 协议计算签名字符串
export function computeDujiaoSignature(
  apiSecret: string,
  method: string,
  pathname: string,
  timestampSec: number | string,
  rawBody: Buffer | string
): string {
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  const bodyMd5 = crypto.createHash("md5").update(bodyBuf).digest("hex");
  const signString = `${method.toUpperCase()}\n${pathname}\n${timestampSec}\n${bodyMd5}`;
  return crypto
    .createHmac("sha256", apiSecret)
    .update(signString, "utf8")
    .digest("hex");
}

const REPLAY_NONCE_TTL_MS = 260_000;
const REPLAY_NONCE_PRUNE_THRESHOLD = 4_000;
const REPLAY_NONCE_MAX_ENTRIES = 10_000;

// 【功能】消费并登记 Dujiao-Next 下单签名一次性随机数（覆盖完整 ±120s 签名时间窗并带容量上限裁剪）
function consumeDujiaoOrderReplayNonce(
  apiKey: string,
  tsRaw: string,
  sigRaw: string
): boolean {
  if (!globalResellerCache.__orbitDujiaoPostNonces) {
    globalResellerCache.__orbitDujiaoPostNonces = new Map();
  }
  const store = globalResellerCache.__orbitDujiaoPostNonces;
  const now = Date.now();
  if (store.size >= REPLAY_NONCE_PRUNE_THRESHOLD) {
    for (const [k, exp] of store.entries()) {
      if (exp <= now) store.delete(k);
    }
  }
  const nonceKey = `${apiKey}:${tsRaw}:${sigRaw}`;
  const existingExp = store.get(nonceKey);
  if (existingExp && existingExp > now) {
    return false;
  }
  while (store.size >= REPLAY_NONCE_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
  store.set(nonceKey, now + REPLAY_NONCE_TTL_MS);
  return true;
}

// 【功能】校验下游 Dujiao-Next 站点发来的签名请求头、防爆破限流、IP 白名单与防重放状态
export function verifyDujiaoUpstreamHeaders(params: {
  headers: Headers;
  method: string;
  pathname: string;
  rawBody: string;
  request?: NextRequest;
  enforceReplayGuard?: boolean;
}):
  | { ok: true; reseller: ResellerAccount; apiSecret: string }
  | { ok: false; status: number; code: string; message: string } {
  const apiKey = (params.headers.get("dujiao-next-api-key") || "").trim();
  const tsRaw = (params.headers.get("dujiao-next-timestamp") || "").trim();
  const sigRaw = (params.headers.get("dujiao-next-signature") || "")
    .trim()
    .toLowerCase();

  if (!apiKey || !tsRaw || !sigRaw) {
    return {
      ok: false,
      status: 401,
      code: "unauthorized",
      message: "Missing Dujiao-Next authentication headers",
    };
  }

  const rateIp = params.request ? getClientIp(params.request) : "unknown";
  const ts = Number(tsRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(ts) || Math.abs(nowSec - ts) > 120) {
    return {
      ok: false,
      status: 401,
      code: "timestamp_expired",
      message: "Request timestamp skew exceeds allowed window",
    };
  }

  if (!/^[a-f0-9]{64}$/.test(sigRaw)) {
    return {
      ok: false,
      status: 401,
      code: "invalid_signature",
      message: "Malformed signature",
    };
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE api_key = ?")
    .get(apiKey) as ResellerRow | undefined;
  if (!row || row.status !== "active") {
    checkRateLimit("reseller_api_auth_fail", rateIp, 20, 5 * 60_000);
    return {
      ok: false,
      status: 401,
      code: "unauthorized",
      message: "Invalid or disabled API key",
    };
  }

  const verifiedIp = params.request
    ? getVerifiedClientIp(params.request)
    : (params.headers.get("x-real-ip") || "").trim();
  if (!isIpAllowedByWhitelist(row.ip_whitelist, verifiedIp)) {
    return {
      ok: false,
      status: 403,
      code: "ip_not_whitelisted",
      message: `Client IP ${verifiedIp || "unverified"} is not in reseller IP whitelist`,
    };
  }

  let apiSecret = "";
  try {
    apiSecret = decryptResellerApiSecret(row.api_secret_enc);
  } catch {
    return {
      ok: false,
      status: 500,
      code: "internal_error",
      message: "Credential decryption error",
    };
  }

  const expected = computeDujiaoSignature(
    apiSecret,
    params.method,
    params.pathname,
    tsRaw,
    params.rawBody
  ).toLowerCase();

  const a = Buffer.from(sigRaw, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const failRl = checkRateLimit("reseller_api_auth_fail", rateIp, 20, 5 * 60_000);
    if (!failRl.allowed) {
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        message: "Too many failed authentication attempts",
      };
    }
    return {
      ok: false,
      status: 401,
      code: "invalid_signature",
      message: "Signature verification failed",
    };
  }

  if (
    params.enforceReplayGuard &&
    !consumeDujiaoOrderReplayNonce(apiKey, tsRaw, sigRaw)
  ) {
    return {
      ok: false,
      status: 409,
      code: "duplicate_request",
      message: "Duplicate signed request replay rejected",
    };
  }

  return { ok: true, reseller: mapResellerRow(row), apiSecret };
}

// 【功能】校验极简 API（X-Api-Key + X-Api-Secret + 严格闭锁 IP 白名单）请求
export function verifySimpleResellerHeaders(
  headers: Headers,
  verifiedClientIp?: string,
  rateLimitIp?: string
):
  | { ok: true; reseller: ResellerAccount; apiSecret: string }
  | { ok: false; status: number; error: string } {
  const apiKey = (headers.get("x-api-key") || "").trim();
  const givenSecret = (headers.get("x-api-secret") || "").trim();
  if (!apiKey || !givenSecret) {
    return { ok: false, status: 401, error: "Missing X-Api-Key or X-Api-Secret" };
  }
  const rlIp = rateLimitIp || verifiedClientIp || "unknown";
  const failCheck = getDb()
    .prepare("SELECT * FROM resellers WHERE api_key = ?")
    .get(apiKey) as ResellerRow | undefined;
  if (!failCheck || failCheck.status !== "active") {
    const rl = checkRateLimit("reseller_api_auth_fail", rlIp, 20, 5 * 60_000);
    if (!rl.allowed) {
      return { ok: false, status: 429, error: "Too many failed attempts" };
    }
    return { ok: false, status: 401, error: "Invalid or disabled API key" };
  }
  if (!isIpAllowedByWhitelist(failCheck.ip_whitelist, verifiedClientIp)) {
    return {
      ok: false,
      status: 403,
      error: `Client IP ${verifiedClientIp || "unverified"} is not in reseller IP whitelist`,
    };
  }
  let realSecret = "";
  try {
    realSecret = decryptResellerApiSecret(failCheck.api_secret_enc);
  } catch {
    return { ok: false, status: 500, error: "Secret verification failed" };
  }
  const a = crypto.createHash("sha256").update(givenSecret, "utf8").digest();
  const b = crypto.createHash("sha256").update(realSecret, "utf8").digest();
  if (!crypto.timingSafeEqual(a, b)) {
    const rl = checkRateLimit("reseller_api_auth_fail", rlIp, 20, 5 * 60_000);
    if (!rl.allowed) {
      return { ok: false, status: 429, error: "Too many failed attempts" };
    }
    return { ok: false, status: 401, error: "Invalid API secret" };
  }
  return { ok: true, reseller: mapResellerRow(failCheck), apiSecret: realSecret };
}

// 【功能】安全规范化站点根域名（仅保留 http/https 协议与合法主机端口，剥离一切路径与凭据防 Host 注入）
export function sanitizeHttpOrigin(raw?: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) {
      return "";
    }
    return u.origin;
  } catch {
    return "";
  }
}

// 【功能】解析站点无痕卡密核销页根地址（优先信任服务端固定配置的 SITE_BASE_URL，防止 Host 头投毒）
export function resolveSiteOrigin(originHint?: string): string {
  const envOrigin = sanitizeHttpOrigin(process.env.SITE_BASE_URL);
  if (envOrigin) return envOrigin;
  const epayOrigin = sanitizeHttpOrigin(getEpayGatewayConfig().siteBaseUrl);
  if (epayOrigin) return epayOrigin;
  return sanitizeHttpOrigin(originHint);
}

const RFC6890_BLOCK_LIST = (() => {
  const bl = new net.BlockList();
  bl.addSubnet("0.0.0.0", 8, "ipv4");
  bl.addSubnet("10.0.0.0", 8, "ipv4");
  bl.addSubnet("100.64.0.0", 10, "ipv4");
  bl.addSubnet("127.0.0.0", 8, "ipv4");
  bl.addSubnet("169.254.0.0", 16, "ipv4");
  bl.addSubnet("172.16.0.0", 12, "ipv4");
  bl.addSubnet("192.0.0.0", 24, "ipv4");
  bl.addSubnet("192.0.2.0", 24, "ipv4");
  bl.addSubnet("192.88.99.0", 24, "ipv4");
  bl.addSubnet("192.168.0.0", 16, "ipv4");
  bl.addSubnet("198.18.0.0", 15, "ipv4");
  bl.addSubnet("198.51.100.0", 24, "ipv4");
  bl.addSubnet("203.0.113.0", 24, "ipv4");
  bl.addSubnet("224.0.0.0", 4, "ipv4");
  bl.addSubnet("240.0.0.0", 4, "ipv4");
  bl.addAddress("255.255.255.255", "ipv4");

  bl.addAddress("::", "ipv6");
  bl.addAddress("::1", "ipv6");
  bl.addSubnet("::", 96, "ipv6");
  bl.addSubnet("64:ff9b::", 96, "ipv6");
  bl.addSubnet("64:ff9b:1::", 48, "ipv6");
  bl.addSubnet("100::", 64, "ipv6");
  bl.addSubnet("2001::", 32, "ipv6");
  bl.addSubnet("2001:2::", 48, "ipv6");
  bl.addSubnet("2001:db8::", 32, "ipv6");
  bl.addSubnet("2002::", 16, "ipv6");
  bl.addSubnet("fc00::", 7, "ipv6");
  bl.addSubnet("fe80::", 10, "ipv6");
  bl.addSubnet("ff00::", 8, "ipv6");
  return bl;
})();

// 【功能】校验解析后的 IPv4/IPv6 地址是否为 RFC 6890 私网、回环、转换前缀、保留段或本机公网 IP（防 SSRF 绕过）
export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = (ip || "").trim().toLowerCase();
  if (!clean || clean.includes("%")) {
    return true;
  }
  const familyVer = net.isIP(clean);
  if (familyVer !== 4 && familyVer !== 6) {
    return true;
  }
  const type = familyVer === 6 ? "ipv6" : "ipv4";
  if (RFC6890_BLOCK_LIST.check(clean, type)) {
    return true;
  }

  const serverIpsRaw = (process.env.SERVER_PUBLIC_IP || "").trim();
  if (serverIpsRaw) {
    const serverBl = new net.BlockList();
    for (const token of serverIpsRaw.split(/[\s,;]+/)) {
      const candidate = token.trim().toLowerCase();
      const candVer = net.isIP(candidate);
      if (candVer === 4) {
        serverBl.addAddress(candidate, "ipv4");
      } else if (candVer === 6) {
        serverBl.addAddress(candidate, "ipv6");
      }
    }
    if (serverBl.check(clean, type)) {
      return true;
    }
  }

  return false;
}

// 【功能】校验并规范化 Dujiao-Next 下游回调地址（强制公网 HTTPS、无凭据、路径固定为 /api/v1/upstream/callback）
function normalizeDujiaoCallbackUrl(rawUrl: string): {
  valid: boolean;
  cleanUrl: string;
  hostname: string;
  port: number;
} {
  if (!isSafeExternalHttpsBaseUrl(rawUrl)) {
    return { valid: false, cleanUrl: "", hostname: "", port: 443 };
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      parsed.pathname !== "/api/v1/upstream/callback"
    ) {
      return { valid: false, cleanUrl: "", hostname: "", port: 443 };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!/^[a-z0-9.-]{3,253}$/.test(hostname) || !hostname.includes(".")) {
      return { valid: false, cleanUrl: "", hostname: "", port: 443 };
    }
    const port = parsed.port ? Number(parsed.port) : 443;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { valid: false, cleanUrl: "", hostname: "", port: 443 };
    }
    const origin = port === 443 ? `https://${hostname}` : `https://${hostname}:${port}`;
    return {
      valid: true,
      cleanUrl: `${origin}/api/v1/upstream/callback`,
      hostname,
      port,
    };
  } catch {
    return { valid: false, cleanUrl: "", hostname: "", port: 443 };
  }
}

// 【功能】向已配置公网 HTTPS callback_url 的下游 Dujiao-Next 站点异步推送已发货签名通知（单次 DNS 解析直绑 Socket 彻底消除 DNS 重绑定 TOCTOU）
async function triggerDownstreamDujiaoCallback(params: {
  callbackUrl: string;
  apiKey: string;
  apiSecret: string;
  order: ResellerOrderRecord;
}): Promise<void> {
  const checked = normalizeDujiaoCallbackUrl(params.callbackUrl);
  if (!checked.valid) {
    return;
  }

  let pinnedIp = "";
  let pinnedFamily: 4 | 6 = 4;
  try {
    const addrs = await dns.promises.lookup(checked.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
      return;
    }
    pinnedIp = addrs[0].address;
    pinnedFamily = addrs[0].family === 6 ? 6 : 4;
  } catch {
    return;
  }

  const fixedCallbackPath = "/api/v1/upstream/callback";
  const ts = Math.floor(Date.now() / 1000);
  const bodyObj = {
    event: "order.delivered",
    order_id: params.order.id,
    order_no: params.order.orderNo,
    downstream_order_no: params.order.downstreamOrderNo || "",
    status: "delivered",
    fulfillment: {
      type: "auto",
      status: "delivered",
      payload: params.order.payloadText,
      delivery_data: {
        requested_quantity: params.order.quantity,
        delivered_quantity: params.order.cards.length,
        missing_quantity: 0,
      },
      delivered_at: params.order.deliveredAt,
    },
    timestamp: ts,
  };
  const rawBody = JSON.stringify(bodyObj);
  const sig = computeDujiaoSignature(
    params.apiSecret,
    "POST",
    fixedCallbackPath,
    ts,
    rawBody
  );

  await new Promise<void>((resolve) => {
    const req = https.request(
      {
        hostname: checked.hostname,
        servername: checked.hostname,
        port: checked.port,
        path: fixedCallbackPath,
        method: "POST",
        timeout: 10_000,
        lookup: (_host, opts, cb) => {
          const callback =
            typeof opts === "function"
              ? (opts as (
                  err: NodeJS.ErrnoException | null,
                  address: string | dns.LookupAddress[],
                  family?: number
                ) => void)
              : cb;
          if (!callback) return;
          if (opts && typeof opts === "object" && opts.all) {
            callback(null, [{ address: pinnedIp, family: pinnedFamily }]);
            return;
          }
          callback(null, pinnedIp, pinnedFamily);
        },
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(rawBody, "utf8"),
          "Dujiao-Next-Api-Key": params.apiKey,
          "Dujiao-Next-Timestamp": String(ts),
          "Dujiao-Next-Signature": sig,
        },
      },
      (res) => {
        let received = 0;
        res.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > 8192) {
            req.destroy();
          }
        });
        res.on("end", () => resolve());
        res.on("error", () => resolve());
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve();
    });
    req.on("error", () => resolve());
    req.write(rawBody);
    req.end();
  });
}

// 【功能】按指定交付模式格式化采购单卡密交付载荷文本（保持初次发货与幂等重试在全部上游端点一致）
function applyDeliveryModeToOrder(
  order: ResellerOrderRecord,
  deliveryMode?: "code_only" | "whitelabel_link"
): ResellerOrderRecord {
  if (deliveryMode === "code_only") {
    return {
      ...order,
      payloadText: order.cards.join("\n"),
    };
  }
  return order;
}

// 【功能】分销商原子扣减钱包余额并实时制卡发货（含幂等键防重扣、上游实时成本防亏本保护与回调通知）
export async function purchaseWholesaleCards(input: {
  resellerId: number;
  skuId: number;
  quantity: number;
  downstreamOrderNo?: string;
  callbackUrl?: string;
  traceId?: string;
  originHint?: string;
  deliveryMode?: "code_only" | "whitelabel_link";
}): Promise<
  | { ok: true; order: ResellerOrderRecord; idempotentHit: boolean }
  | { ok: false; httpStatus: number; errorCode: string; errorMessage: string }
> {
  const qty = Math.floor(Number(input.quantity));
  if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: "bad_request",
      errorMessage: "单次提卡数量需在 1 ~ 100 张之间",
    };
  }

  const rawCallback = (input.callbackUrl || "").trim();
  let cleanCallback = "";
  if (rawCallback) {
    const cbCheck = normalizeDujiaoCallbackUrl(rawCallback);
    if (!cbCheck.valid) {
      return {
        ok: false,
        httpStatus: 400,
        errorCode: "invalid_callback_url",
        errorMessage:
          "callback_url 必须为合法的公网 HTTPS 地址且路径为 /api/v1/upstream/callback",
      };
    }
    cleanCallback = cbCheck.cleanUrl;
  }

  const cleanDownstreamNo = (input.downstreamOrderNo || "").trim().slice(0, 80);
  const db = getDb();

  if (cleanDownstreamNo) {
    const existingRow = db
      .prepare(
        "SELECT * FROM reseller_orders WHERE reseller_id = ? AND downstream_order_no = ?"
      )
      .get(input.resellerId, cleanDownstreamNo) as ResellerOrderRow | undefined;
    if (existingRow) {
      return {
        ok: true,
        order: applyDeliveryModeToOrder(
          mapResellerOrderRow(existingRow),
          input.deliveryMode
        ),
        idempotentHit: true,
      };
    }
  }

  const resellerRow = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(input.resellerId) as ResellerRow | undefined;
  if (!resellerRow || resellerRow.status !== "active") {
    return {
      ok: false,
      httpStatus: 401,
      errorCode: "unauthorized",
      errorMessage: "分销账号不存在或已停用",
    };
  }

  const catalog = getWholesaleCatalogForReseller(resellerRow.discount_percent);
  const sku = catalog.bySkuId.get(Number(input.skuId));
  if (!sku) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: "sku_unavailable",
      errorMessage: "指定的商品规格 (sku_id) 不存在或已下架",
    };
  }

  const localPlan = getEffectiveCatalogPlans().find(
    (p) => p.type === sku.planType
  );
  const localRegion = localPlan?.regions.find(
    (r) => r.code.toUpperCase() === sku.regionCode
  );
  const costGuard = await verifyPriceCoversUpstreamCost({
    serviceCode: sku.serviceCode,
    planType: sku.planType,
    paymentRegion: sku.regionCode,
    unitPriceCny: sku.wholesalePriceCny,
    fallbackRefUsd: localRegion?.refUsd,
    isWholesaleWallet: true,
  });
  if (!costGuard.ok) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: "product_unavailable",
      errorMessage: costGuard.reason || "上游渠道成本临时波动，已触发防亏本保护",
    };
  }

  const unitCents = Math.round(sku.wholesalePriceCny * 100);
  const totalCents = unitCents * qty;
  if (resellerRow.balance_cents < totalCents) {
    return {
      ok: false,
      httpStatus: 402,
      errorCode: "insufficient_balance",
      errorMessage: `分销钱包余额不足（当前 ¥${centsToCnyString(
        resellerRow.balance_cents
      )}，本次需 ¥${centsToCnyString(totalCents)}）`,
    };
  }

  const siteOrigin = resolveSiteOrigin(input.originHint);
  const nowLocal = formatLocalTime();
  const deliveredIso = new Date().toISOString();
  const wsOrderNo = `WS-${Date.now().toString().slice(-6)}-${crypto
    .randomBytes(5)
    .toString("hex")
    .toUpperCase()}`;

  try {
    const tx = db.transaction(() => {
      if (cleanDownstreamNo) {
        const dup = db
          .prepare(
            "SELECT * FROM reseller_orders WHERE reseller_id = ? AND downstream_order_no = ?"
          )
          .get(input.resellerId, cleanDownstreamNo) as ResellerOrderRow | undefined;
        if (dup) {
          return { row: dup, idempotentHit: true };
        }
      }

      const freshReseller = db
        .prepare("SELECT * FROM resellers WHERE id = ?")
        .get(input.resellerId) as ResellerRow | undefined;
      if (!freshReseller || freshReseller.status !== "active") {
        throw new Error("RESELLER_DISABLED_RACE");
      }
      const freshSku = getWholesaleCatalogForReseller(
        freshReseller.discount_percent
      ).bySkuId.get(Number(input.skuId));
      if (!freshSku) {
        throw new Error("SKU_UNAVAILABLE_RACE");
      }
      const effectiveUnitCents = Math.max(
        unitCents,
        Math.round(freshSku.wholesalePriceCny * 100)
      );
      const effectiveTotalCents = effectiveUnitCents * qty;

      const deduct = db
        .prepare(
          `UPDATE resellers
           SET balance_cents = balance_cents - ?,
               total_spent_cents = total_spent_cents + ?,
               updated_at = ?
           WHERE id = ? AND status = 'active' AND balance_cents >= ?`
        )
        .run(
          effectiveTotalCents,
          effectiveTotalCents,
          nowLocal,
          input.resellerId,
          effectiveTotalCents
        );

      if (deduct.changes !== 1) {
        throw new Error("INSUFFICIENT_BALANCE_RACE");
      }

      const afterRow = db
        .prepare("SELECT balance_cents FROM resellers WHERE id = ?")
        .get(input.resellerId) as { balance_cents: number };

      const cards = createRedeemCodesBatch({
        serviceCode: freshSku.serviceCode,
        planType: freshSku.planType,
        planName: freshSku.planName,
        paymentRegion: freshSku.regionCode,
        priceCny: Number((effectiveUnitCents / 100).toFixed(2)),
        quantity: qty,
        note: `分销:${freshReseller.username}${
          cleanDownstreamNo ? `/${cleanDownstreamNo}` : ""
        }`,
      });

      const cardCodes = cards.map((c) => c.code);
      const useCodeOnly = input.deliveryMode === "code_only";
      const payloadLines = cardCodes.map((code) =>
        !useCodeOnly && siteOrigin
          ? `卡密：${code} ｜ 自助充值地址：${siteOrigin}/redeem?code=${code}`
          : code
      );
      const payloadText = payloadLines.join("\n");

      const ins = db
        .prepare(
          `INSERT INTO reseller_orders (
            order_no, reseller_id, downstream_order_no, sku_id, product_id,
            service_code, plan_type, plan_name, payment_region, quantity,
            unit_price_cents, total_price_cents, status, cards_json, payload_text,
            callback_url, trace_id, created_at, delivered_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?)`
        )
        .run(
          wsOrderNo,
          input.resellerId,
          cleanDownstreamNo || null,
          freshSku.skuId,
          freshSku.productId,
          freshSku.serviceCode,
          freshSku.planType,
          freshSku.planName,
          freshSku.regionCode,
          qty,
          effectiveUnitCents,
          effectiveTotalCents,
          JSON.stringify(cardCodes),
          payloadText,
          cleanCallback || null,
          (input.traceId || "").trim().slice(0, 80) || null,
          nowLocal,
          deliveredIso
        );

      db.prepare(
        `INSERT INTO reseller_ledger (
          reseller_id, type, delta_cents, balance_after_cents, ref_no, note, created_at
        ) VALUES (?, 'purchase', ?, ?, ?, ?, ?)`
      ).run(
        input.resellerId,
        -effectiveTotalCents,
        afterRow.balance_cents,
        wsOrderNo,
        `采购 ${freshSku.planName} (${freshSku.regionCode}) × ${qty}`,
        nowLocal
      );

      const createdRow = db
        .prepare("SELECT * FROM reseller_orders WHERE id = ?")
        .get(ins.lastInsertRowid) as ResellerOrderRow;
      return { row: createdRow, idempotentHit: false };
    });

    const out = tx.immediate();
    const mapped = applyDeliveryModeToOrder(
      mapResellerOrderRow(out.row),
      input.deliveryMode
    );

    if (!out.idempotentHit && cleanCallback) {
      try {
        const apiSecret = decryptResellerApiSecret(resellerRow.api_secret_enc);
        void triggerDownstreamDujiaoCallback({
          callbackUrl: cleanCallback,
          apiKey: resellerRow.api_key,
          apiSecret,
          order: mapped,
        });
      } catch {}
    }

    return { ok: true, order: mapped, idempotentHit: out.idempotentHit };
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_BALANCE_RACE") {
      return {
        ok: false,
        httpStatus: 402,
        errorCode: "insufficient_balance",
        errorMessage: "分销钱包余额不足",
      };
    }
    if (err instanceof Error && err.message === "RESELLER_DISABLED_RACE") {
      return {
        ok: false,
        httpStatus: 401,
        errorCode: "unauthorized",
        errorMessage: "分销账号已被停用",
      };
    }
    if (err instanceof Error && err.message === "SKU_UNAVAILABLE_RACE") {
      return {
        ok: false,
        httpStatus: 400,
        errorCode: "sku_unavailable",
        errorMessage: "商品规格已下架",
      };
    }
    return {
      ok: false,
      httpStatus: 500,
      errorCode: "internal_error",
      errorMessage: "创建采购单失败，请稍后重试",
    };
  }
}

// 【功能】按分销商 ID 与订单整数 ID 查询单笔上游订单
export function getResellerOrderById(
  resellerId: number,
  orderId: number
): ResellerOrderRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM reseller_orders WHERE id = ? AND reseller_id = ?")
    .get(orderId, resellerId) as ResellerOrderRow | undefined;
  return row ? mapResellerOrderRow(row) : null;
}

// 【功能】按分销商 ID 与订单号（或下游单号）查询采购单
export function getResellerOrderByNo(
  resellerId: number,
  orderNoOrDownstream: string
): ResellerOrderRecord | null {
  const q = orderNoOrDownstream.trim();
  if (!q) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM reseller_orders
       WHERE reseller_id = ? AND (order_no = ? OR downstream_order_no = ?)
       ORDER BY id DESC LIMIT 1`
    )
    .get(resellerId, q, q) as ResellerOrderRow | undefined;
  return row ? mapResellerOrderRow(row) : null;
}

// 【功能】脱敏终端买家充值邮箱（仅保留首尾字符用于分销商售后核对，保护终端买家隐私）
function maskBuyerEmailForReseller(rawEmail?: string | null): string | undefined {
  const email = (rawEmail || "").trim();
  if (!email) return undefined;
  const atIdx = email.indexOf("@");
  if (atIdx <= 0) {
    return email.length <= 3 ? "***" : `${email.slice(0, 2)}***`;
  }
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  const safeLocal =
    local.length <= 2
      ? `${local[0] || "*"}***`
      : `${local.slice(0, 2)}***${local.slice(-1)}`;
  return `${safeLocal}@${domain}`;
}

// 【功能】从自由粘贴文本或卡密数组中提取规范化的卡密列表（上限 50 张）
function extractNormalizedCardCodes(input: string | string[]): string[] {
  const rawText = Array.isArray(input) ? input.join("\n") : String(input || "");
  const matched = rawText.toUpperCase().match(/OC-[A-Z0-9-]{14,56}/g) ?? [];
  const unique: string[] = [];
  for (const c of matched) {
    const clean = c.trim();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
      if (unique.length >= 50) break;
    }
  }
  return unique;
}

// 【功能】校验指定兑换卡密是否归属于当前分销商名下的采购订单（严格租户隔离防越权核销）
export function doesResellerOwnRedeemCode(
  resellerId: number,
  rawCode: string
): boolean {
  const norm = rawCode.trim().toUpperCase().replace(/\s+/g, "");
  if (!norm || !/^OC-[A-Z0-9-]{10,60}$/.test(norm)) {
    return false;
  }
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT cards_json FROM reseller_orders WHERE reseller_id = ? AND cards_json LIKE ? ORDER BY id DESC"
    )
    .all(resellerId, `%${norm}%`) as Array<{ cards_json: string }>;

  for (const r of rows) {
    try {
      const arr = JSON.parse(r.cards_json);
      if (
        Array.isArray(arr) &&
        arr.some(
          (item) =>
            typeof item === "string" &&
            item.trim().toUpperCase() === norm
        )
      ) {
        return true;
      }
    } catch {}
  }
  return false;
}

// 【功能】查询当前分销商名下已采购卡密的实时核销状态与售后失败原因（严格租户归属隔离，防跨租户越权探测）
export function inspectResellerCardsStatus(
  resellerId: number,
  rawCodesInput: string | string[]
): ResellerCardStatusItem[] {
  const codes = extractNormalizedCardCodes(rawCodesInput);
  if (codes.length === 0) {
    return [];
  }

  const db = getDb();
  const orderRows = db
    .prepare(
      "SELECT order_no, downstream_order_no, cards_json, created_at FROM reseller_orders WHERE reseller_id = ? ORDER BY id DESC"
    )
    .all(resellerId) as Array<{
    order_no: string;
    downstream_order_no: string | null;
    cards_json: string;
    created_at: string;
  }>;

  const ownedMap = new Map<
    string,
    { wsOrderNo: string; downstreamOrderNo?: string; purchasedAt: string }
  >();
  for (const r of orderRows) {
    try {
      const arr = JSON.parse(r.cards_json);
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === "string") {
            const norm = item.trim().toUpperCase();
            if (norm && !ownedMap.has(norm)) {
              ownedMap.set(norm, {
                wsOrderNo: r.order_no,
                downstreamOrderNo: r.downstream_order_no || undefined,
                purchasedAt: r.created_at,
              });
            }
          }
        }
      }
    } catch {}
  }

  const selectCardStmt = db.prepare(
    `SELECT code, service_code, plan_type, plan_name, payment_region, status, order_no, used_at
     FROM redeem_codes WHERE code = ?`
  );
  const selectOrderByNoStmt = db.prepare(
    `SELECT status, subscription_succeeded, target_email, failure_message, updated_at
     FROM orders
     WHERE order_no = ?`
  );
  const selectLatestRedeemOrderStmt = db.prepare(
    `SELECT status, subscription_succeeded, target_email, failure_message, updated_at
     FROM orders
     WHERE redeem_code = ?
     ORDER BY rowid DESC LIMIT 1`
  );

  const results: ResellerCardStatusItem[] = [];
  for (const code of codes) {
    const ownerMeta = ownedMap.get(code);
    if (!ownerMeta) {
      results.push({
        code,
        owned: false,
        stage: "not_owned",
        stageLabel: "非本账号采购卡密",
      });
      continue;
    }

    const cardRow = selectCardStmt.get(code) as
      | {
          code: string;
          service_code: ServiceCode;
          plan_type: string;
          plan_name: string;
          payment_region: string;
          status: string;
          order_no: string | null;
          used_at: string | null;
        }
      | undefined;

    if (!cardRow) {
      results.push({
        code,
        owned: false,
        stage: "not_owned",
        stageLabel: "卡密记录不存在",
      });
      continue;
    }

    type BoundOrderSummary = {
      status: string;
      subscription_succeeded: number | null;
      target_email: string | null;
      failure_message: string | null;
      updated_at: string;
    };

    const latestOrder = (
      cardRow.order_no
        ? (selectOrderByNoStmt.get(cardRow.order_no) as
            | BoundOrderSummary
            | undefined)
        : undefined
    ) ??
      (selectLatestRedeemOrderStmt.get(code) as BoundOrderSummary | undefined);

    if (cardRow.status === "disabled") {
      results.push({
        code,
        owned: true,
        stage: "disabled",
        stageLabel: "已作废",
        wsOrderNo: ownerMeta.wsOrderNo,
        downstreamOrderNo: ownerMeta.downstreamOrderNo,
        purchasedAt: ownerMeta.purchasedAt,
        serviceCode: cardRow.service_code,
        planType: cardRow.plan_type,
        planName: cardRow.plan_name,
        paymentRegion: cardRow.payment_region,
      });
      continue;
    }

    if (cardRow.status === "unused") {
      const hadFailedAttempt = Boolean(
        latestOrder &&
          (latestOrder.status === "failed" || Boolean(latestOrder.failure_message))
      );
      results.push({
        code,
        owned: true,
        stage: hadFailedAttempt ? "unused_returned" : "unused_fresh",
        stageLabel: hadFailedAttempt
          ? "未核销（上次失败已自动退回，可重兑）"
          : "未核销（全新可用）",
        wsOrderNo: ownerMeta.wsOrderNo,
        downstreamOrderNo: ownerMeta.downstreamOrderNo,
        purchasedAt: ownerMeta.purchasedAt,
        serviceCode: cardRow.service_code,
        planType: cardRow.plan_type,
        planName: cardRow.plan_name,
        paymentRegion: cardRow.payment_region,
        maskedTargetEmail: maskBuyerEmailForReseller(latestOrder?.target_email),
        lastFailureReason: hadFailedAttempt
          ? sanitizePublicFailureMessage(latestOrder?.failure_message) ||
            "买家上次提交的充值凭证校验未通过"
          : undefined,
      });
      continue;
    }

    const isConfirmedSucceeded = Boolean(
      latestOrder &&
        (latestOrder.status === "succeeded" ||
          latestOrder.subscription_succeeded === 1)
    );

    if (isConfirmedSucceeded) {
      results.push({
        code,
        owned: true,
        stage: "redeemed_succeeded",
        stageLabel: "已核销充值成功",
        wsOrderNo: ownerMeta.wsOrderNo,
        downstreamOrderNo: ownerMeta.downstreamOrderNo,
        purchasedAt: ownerMeta.purchasedAt,
        serviceCode: cardRow.service_code,
        planType: cardRow.plan_type,
        planName: cardRow.plan_name,
        paymentRegion: cardRow.payment_region,
        usedAt: cardRow.used_at || latestOrder?.updated_at,
        maskedTargetEmail: maskBuyerEmailForReseller(latestOrder?.target_email),
      });
      continue;
    }

    results.push({
      code,
      owned: true,
      stage: "processing",
      stageLabel: "买家正在核销开通中",
      wsOrderNo: ownerMeta.wsOrderNo,
      downstreamOrderNo: ownerMeta.downstreamOrderNo,
      purchasedAt: ownerMeta.purchasedAt,
      serviceCode: cardRow.service_code,
      planType: cardRow.plan_type,
      planName: cardRow.plan_name,
      paymentRegion: cardRow.payment_region,
      usedAt: cardRow.used_at || latestOrder?.updated_at,
      maskedTargetEmail: maskBuyerEmailForReseller(latestOrder?.target_email),
      lastFailureReason: sanitizePublicFailureMessage(
        latestOrder?.failure_message
      ),
    });
  }

  return results;
}

// 【功能】列出分销商近期采购订单与资金流水
export function getResellerHistory(resellerId: number): {
  orders: ResellerOrderRecord[];
  ledger: ResellerLedgerItem[];
  topups: Array<{
    orderNo: string;
    amountCny: string;
    status: string;
    createdAt: string;
    creditedAt?: string;
  }>;
} {
  const db = getDb();
  const orderRows = db
    .prepare(
      "SELECT * FROM reseller_orders WHERE reseller_id = ? ORDER BY id DESC LIMIT 80"
    )
    .all(resellerId) as ResellerOrderRow[];

  const ledgerRows = db
    .prepare(
      "SELECT * FROM reseller_ledger WHERE reseller_id = ? ORDER BY id DESC LIMIT 100"
    )
    .all(resellerId) as Array<{
    id: number;
    reseller_id: number;
    type: string;
    delta_cents: number;
    balance_after_cents: number;
    ref_no: string | null;
    note: string | null;
    created_at: string;
  }>;

  const topupRows = db
    .prepare(
      "SELECT * FROM reseller_topups WHERE reseller_id = ? ORDER BY created_at DESC LIMIT 40"
    )
    .all(resellerId) as Array<{
    order_no: string;
    amount_cents: number;
    status: string;
    credited_at: string | null;
    created_at: string;
  }>;

  return {
    orders: orderRows.map(mapResellerOrderRow),
    ledger: ledgerRows.map((l) => ({
      id: l.id,
      resellerId: l.reseller_id,
      type: l.type,
      deltaCents: l.delta_cents,
      deltaCny: `${l.delta_cents >= 0 ? "+" : ""}${centsToCnyString(l.delta_cents)}`,
      balanceAfterCents: l.balance_after_cents,
      balanceAfterCny: centsToCnyString(l.balance_after_cents),
      refNo: l.ref_no || undefined,
      note: l.note || undefined,
      createdAt: l.created_at,
    })),
    topups: topupRows.map((t) => ({
      orderNo: t.order_no,
      amountCny: centsToCnyString(t.amount_cents),
      status: t.status,
      createdAt: t.created_at,
      creditedAt: t.credited_at || undefined,
    })),
  };
}

// 【功能】为分销商创建支付宝/USDT 在线钱包余额充值订单
export function createResellerTopupOrder(
  resellerId: number,
  rawAmountCny: number
): SubscriptionOrder {
  const amountCny = Number(Number(rawAmountCny).toFixed(2));
  if (!Number.isFinite(amountCny) || amountCny < 20 || amountCny > 50_000) {
    throw new Error("单次充值金额需在 ¥20 ~ ¥50,000 之间");
  }
  const amountCents = Math.round(amountCny * 100);
  const fxRate = getEffectiveFxRate();
  const estimatedUsd = Number((amountCny / fxRate).toFixed(2));

  const db = getDb();
  const reseller = db
    .prepare("SELECT id, username, status FROM resellers WHERE id = ?")
    .get(resellerId) as { id: number; username: string; status: string } | undefined;
  if (!reseller || reseller.status !== "active") {
    throw new Error("分销账号无效或已停用");
  }

  const order = createStoredOrder({
    serviceCode: "chatgpt",
    planType: RESELLER_TOPUP_PLAN_TYPE,
    planName: `分销钱包充值 ¥${amountCny.toFixed(2)}`,
    paymentRegion: "CN",
    amountCny,
    estimatedUsd,
    paymentMethod: "direct",
    targetEmail: `reseller:${reseller.username}`,
  });

  db.prepare(
    `INSERT INTO reseller_topups (order_no, reseller_id, amount_cents, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)`
  ).run(order.orderNo, resellerId, amountCents, formatLocalTime());

  return toPublicOrder(order);
}

// 【功能】在买家主动取消未支付的钱包预充单时同步标记 reseller_topups 为已取消
export function cancelPendingResellerTopupOrder(orderNo: string): void {
  const db = getDb();
  db.prepare(
    "UPDATE reseller_topups SET status = 'cancelled' WHERE order_no = ? AND status = 'pending'"
  ).run(orderNo);
}

// 【功能】在支付网关确认收款后幂等结算分销商钱包充值单并入账（CAS 防并发双加款，支持取消临界态补救入账）
export function settleResellerTopupOrder(orderNo: string): SubscriptionOrder {
  const db = getDb();
  const now = formatLocalTime();

  const tx = db.transaction(() => {
    const topup = db
      .prepare("SELECT * FROM reseller_topups WHERE order_no = ?")
      .get(orderNo) as
      | {
          order_no: string;
          reseller_id: number;
          amount_cents: number;
          status: string;
        }
      | undefined;

    if (topup && (topup.status === "pending" || topup.status === "cancelled")) {
      const claim = db
        .prepare(
          "UPDATE reseller_topups SET status = 'credited', credited_at = ? WHERE order_no = ? AND status IN ('pending', 'cancelled')"
        )
        .run(now, orderNo);

      if (claim.changes === 1) {
        db.prepare(
          `UPDATE resellers
           SET balance_cents = balance_cents + ?,
               total_recharged_cents = total_recharged_cents + ?,
               updated_at = ?
           WHERE id = ?`
        ).run(topup.amount_cents, topup.amount_cents, now, topup.reseller_id);

        const afterRow = db
          .prepare("SELECT balance_cents FROM resellers WHERE id = ?")
          .get(topup.reseller_id) as { balance_cents: number } | undefined;

        db.prepare(
          `INSERT INTO reseller_ledger (
            reseller_id, type, delta_cents, balance_after_cents, ref_no, note, created_at
          ) VALUES (?, 'topup', ?, ?, ?, '在线自助充值到账', ?)`
        ).run(
          topup.reseller_id,
          topup.amount_cents,
          afterRow?.balance_cents ?? topup.amount_cents,
          orderNo,
          now
        );
      }
    }

    db.prepare(
      `UPDATE orders
       SET status = 'succeeded',
           subscription_succeeded = 1,
           cost_cny = 0,
           profit_cny = 0,
           updated_at = ?
       WHERE order_no = ?`
    ).run(now, orderNo);
  });

  tx.immediate();
  const updated = getStoredOrder(orderNo) ?? updateStoredOrder(orderNo, { status: "succeeded" })!;
  return toPublicOrder(updated);
}

// 【功能】供管理后台列出全部分销商、默认供货价目控价矩阵、汇总指标与近期批发采购单
export function listAdminResellersOverview(): {
  config: ResellerGlobalConfig;
  fxRate: number;
  summary: {
    totalResellers: number;
    activeResellers: number;
    totalBalanceCny: string;
    totalRechargedCny: string;
    totalSpentCny: string;
    totalWholesaleOrders: number;
    totalCardsSold: number;
  };
  skus: WholesaleSkuView[];
  resellers: ResellerAccount[];
  recentOrders: Array<ResellerOrderRecord & { username: string }>;
} {
  const db = getDb();
  const cfg = getResellerGlobalConfig();
  const rows = db
    .prepare("SELECT * FROM resellers ORDER BY id DESC LIMIT 300")
    .all() as ResellerRow[];

  const agg = db
    .prepare(
      `SELECT
        COUNT(*) AS cnt,
        COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS act,
        COALESCE(SUM(balance_cents), 0) AS bal,
        COALESCE(SUM(total_recharged_cents), 0) AS rech,
        COALESCE(SUM(total_spent_cents), 0) AS spent
       FROM resellers`
    )
    .get() as {
    cnt: number;
    act: number;
    bal: number;
    rech: number;
    spent: number;
  };

  const ordAgg = db
    .prepare(
      "SELECT COUNT(*) AS n, COALESCE(SUM(quantity), 0) AS cards FROM reseller_orders"
    )
    .get() as { n: number; cards: number };

  const recentRows = db
    .prepare(
      `SELECT o.*, r.username
       FROM reseller_orders o
       LEFT JOIN resellers r ON r.id = o.reseller_id
       ORDER BY o.id DESC LIMIT 80`
    )
    .all() as Array<ResellerOrderRow & { username: string | null }>;

  const defaultCatalog = getWholesaleCatalogForReseller(
    cfg.defaultDiscountPercent
  );

  return {
    config: cfg,
    fxRate: getEffectiveFxRate(),
    summary: {
      totalResellers: agg.cnt,
      activeResellers: agg.act,
      totalBalanceCny: centsToCnyString(agg.bal),
      totalRechargedCny: centsToCnyString(agg.rech),
      totalSpentCny: centsToCnyString(agg.spent),
      totalWholesaleOrders: ordAgg.n,
      totalCardsSold: ordAgg.cards,
    },
    skus: defaultCatalog.skus,
    resellers: rows.map(mapResellerRow),
    recentOrders: recentRows.map((r) => ({
      ...mapResellerOrderRow(r),
      username: r.username || `#${r.reseller_id}`,
    })),
  };
}

// 【功能】管理员查询指定分销商的完整财务流水、充值单与提卡记录
export function adminGetResellerDetail(resellerId: number) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM resellers WHERE id = ?")
    .get(resellerId) as ResellerRow | undefined;
  if (!row) throw new Error("分销商不存在");
  return {
    account: mapResellerRow(row),
    ...getResellerHistory(resellerId),
  };
}

// 【功能】管理员手动调整分销商余额、专属折扣率、IP 白名单、重置密码或启用/停用状态
export function adminUpdateReseller(input: {
  resellerId: number;
  displayName?: string;
  contact?: string;
  ipWhitelist?: string;
  newPassword?: string;
  discountPercent?: number;
  status?: "active" | "disabled";
  adjustBalanceCny?: number;
  note?: string;
}): ResellerAccount {
  const db = getDb();
  const now = formatLocalTime();

  const tx = db.transaction(() => {
    const row = db
      .prepare("SELECT * FROM resellers WHERE id = ?")
      .get(input.resellerId) as ResellerRow | undefined;
    if (!row) throw new Error("分销商不存在");

    if (input.displayName !== undefined) {
      db.prepare(
        "UPDATE resellers SET display_name = ?, updated_at = ? WHERE id = ?"
      ).run(input.displayName.trim().slice(0, 48) || row.username, now, input.resellerId);
    }

    if (input.contact !== undefined) {
      db.prepare(
        "UPDATE resellers SET contact = ?, updated_at = ? WHERE id = ?"
      ).run(input.contact.trim().slice(0, 64), now, input.resellerId);
    }

    if (input.ipWhitelist !== undefined) {
      const cleanIps = normalizeIpWhitelist(input.ipWhitelist);
      db.prepare(
        "UPDATE resellers SET ip_whitelist = ?, updated_at = ? WHERE id = ?"
      ).run(cleanIps, now, input.resellerId);
    }

    if (input.newPassword !== undefined && input.newPassword.trim()) {
      if (input.newPassword.trim().length < 8) {
        throw new Error("重置密码长度不能少于 8 位");
      }
      db.prepare(
        "UPDATE resellers SET password_hash = ?, updated_at = ? WHERE id = ?"
      ).run(hashResellerPassword(input.newPassword.trim()), now, input.resellerId);
    }

    if (
      typeof input.discountPercent === "number" &&
      Number.isFinite(input.discountPercent)
    ) {
      const safeDisc = Number(
        Math.min(100, Math.max(50, input.discountPercent)).toFixed(2)
      );
      db.prepare(
        "UPDATE resellers SET discount_percent = ?, updated_at = ? WHERE id = ?"
      ).run(safeDisc, now, input.resellerId);
    }

    if (input.status === "active" || input.status === "disabled") {
      db.prepare(
        "UPDATE resellers SET status = ?, updated_at = ? WHERE id = ?"
      ).run(input.status, now, input.resellerId);
    }

    if (
      typeof input.adjustBalanceCny === "number" &&
      Number.isFinite(input.adjustBalanceCny) &&
      Math.abs(input.adjustBalanceCny) >= 0.01
    ) {
      const deltaCents = Math.round(input.adjustBalanceCny * 100);
      const cur = db
        .prepare("SELECT balance_cents FROM resellers WHERE id = ?")
        .get(input.resellerId) as { balance_cents: number };
      const nextBal = cur.balance_cents + deltaCents;
      if (nextBal < 0) {
        throw new Error("扣减金额不能超过该分销商当前可用余额");
      }
      db.prepare(
        `UPDATE resellers
         SET balance_cents = ?,
             total_recharged_cents = total_recharged_cents + ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        nextBal,
        deltaCents > 0 ? deltaCents : 0,
        now,
        input.resellerId
      );
      db.prepare(
        `INSERT INTO reseller_ledger (
          reseller_id, type, delta_cents, balance_after_cents, ref_no, note, created_at
        ) VALUES (?, 'admin_adjust', ?, ?, 'ADMIN', ?, ?)`
      ).run(
        input.resellerId,
        deltaCents,
        nextBal,
        (input.note || "站长后台手动调账").trim().slice(0, 120),
        now
      );
    }

    const updated = db
      .prepare("SELECT * FROM resellers WHERE id = ?")
      .get(input.resellerId) as ResellerRow;
    return mapResellerRow(updated);
  });

  return tx.immediate();
}
