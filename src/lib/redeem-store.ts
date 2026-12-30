import crypto from "crypto";
import { formatLocalTime, getDb } from "@/lib/db";
import {
  RedeemCodeRecord,
  RedeemCodeStatus,
  ServiceCode,
} from "@/types/subscription";

interface RedeemCodeRow {
  code: string;
  service_code: ServiceCode;
  plan_type: string;
  plan_name: string;
  payment_region: string;
  seat_quantity: number | null;
  price_cny: number;
  status: RedeemCodeStatus;
  note: string | null;
  order_no: string | null;
  used_at: string | null;
  created_at: string;
  updated_at: string;
}

// 【功能】将数据库卡密行映射为业务对象
function mapRow(row: RedeemCodeRow): RedeemCodeRecord {
  return {
    code: row.code,
    serviceCode: row.service_code,
    planType: row.plan_type,
    planName: row.plan_name,
    paymentRegion: row.payment_region,
    seatQuantity: row.seat_quantity ?? undefined,
    priceCny: row.price_cny,
    status: row.status,
    note: row.note ?? undefined,
    orderNo: row.order_no ?? undefined,
    usedAt: row.used_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const globalRedeemState = globalThis as unknown as {
  __orbitKnownRedeemCodes?: Set<string>;
  __orbitEphemeralRedeemKey?: string;
};

// 【功能】收集所有可用的卡密 HMAC 校验密钥（优先固定密钥并兼容后台密码轮换）
function getRedeemHmacSecrets(): string[] {
  const candidates = [
    process.env.REDEEM_HMAC_SECRET?.trim(),
    process.env.ORBITCARD_API_SECRET?.trim(),
    process.env.ADMIN_PASSWORD?.trim(),
  ].filter((v): v is string => Boolean(v));
  if (candidates.length > 0) {
    return Array.from(new Set(candidates));
  }
  if (!globalRedeemState.__orbitEphemeralRedeemKey) {
    globalRedeemState.__orbitEphemeralRedeemKey = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return [globalRedeemState.__orbitEphemeralRedeemKey];
}

// 【功能】使用指定密钥为卡密主体计算 4 位 Base32 HMAC-SHA256 防伪校验尾码
function computeCodeHmacTagWithSecret(payload: string, secret: string): string {
  const digest = crypto
    .createHmac("sha256", `orbitcard-redeem-tag:${secret}`)
    .update(payload, "utf8")
    .digest();
  let tag = "";
  for (let i = 0; i < 4; i++) {
    tag += CODE_ALPHABET[digest[i] & 31];
  }
  return tag;
}

// 【功能】为新生成卡密主体计算默认 4 位 Base32 HMAC-SHA256 防伪校验尾码
function computeCodeHmacTag(payload: string): string {
  return computeCodeHmacTagWithSecret(payload, getRedeemHmacSecrets()[0]);
}

// 【功能】在内存常量时间内校验带防伪尾码卡密的 HMAC 合法性（拦截伪造卡密免查库）
function verifyTaggedRedeemCodeHmac(code: string): boolean {
  const parts = code.split("-");
  if (parts.length === 7 && parts[0] === "OC") {
    const tag = parts[6];
    if (tag.length !== 4) return false;
    const payload = parts.slice(0, 6).join("-");
    const tagBuf = Buffer.from(tag, "utf8");
    for (const secret of getRedeemHmacSecrets()) {
      const expected = computeCodeHmacTagWithSecret(payload, secret);
      if (crypto.timingSafeEqual(tagBuf, Buffer.from(expected, "utf8"))) {
        return true;
      }
    }
    return false;
  }
  return parts.length === 5 || parts.length === 6;
}

// 【功能】获取进程内卡密 O(1) 存在性哈希索引（伪造卡密零 SQLite 查询直接拦截）
function getKnownCodesIndex(): Set<string> {
  if (!globalRedeemState.__orbitKnownRedeemCodes) {
    const db = getDb();
    const rows = db
      .prepare("SELECT code FROM redeem_codes")
      .all() as Array<{ code: string }>;
    globalRedeemState.__orbitKnownRedeemCodes = new Set(
      rows.map((r) => r.code)
    );
  }
  return globalRedeemState.__orbitKnownRedeemCodes;
}

// 【功能】规范化卡密文本（去空白并转大写）
export function normalizeRedeemCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

// 【功能】生成带服务与地区前缀、60-bit 随机熵及 4 位 HMAC 防伪校验码的卡密
function generateCodeString(serviceCode: ServiceCode, region: string): string {
  const svcTag =
    serviceCode === "chatgpt"
      ? "GPT"
      : serviceCode === "grok"
      ? "GRK"
      : "G1";
  const regTag = region.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "US";
  const randomPart = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = "";
    for (let i = 0; i < len; i++) {
      out += CODE_ALPHABET[bytes[i] & 31];
    }
    return out;
  };
  const payload = `OC-${svcTag}-${regTag}-${randomPart(4)}-${randomPart(4)}-${randomPart(4)}`;
  return `${payload}-${computeCodeHmacTag(payload)}`;
}

// 【功能】批量生成绑定指定账号类型、套餐与地区的卡密
export function createRedeemCodesBatch(input: {
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  priceCny: number;
  quantity: number;
  note?: string;
}): RedeemCodeRecord[] {
  const db = getDb();
  const count = Math.max(1, Math.min(200, Math.floor(input.quantity)));
  const now = formatLocalTime();
  const region = (input.paymentRegion || "US").trim().toUpperCase();

  const insertStmt = db.prepare(`
    INSERT INTO redeem_codes (
      code, service_code, plan_type, plan_name, payment_region,
      seat_quantity, price_cny, status, note, order_no, used_at,
      created_at, updated_at
    ) VALUES (
      @code, @service_code, @plan_type, @plan_name, @payment_region,
      @seat_quantity, @price_cny, 'unused', @note, NULL, NULL,
      @created_at, @updated_at
    )
  `);

  const knownIndex = getKnownCodesIndex();
  const created: RedeemCodeRecord[] = [];
  const tx = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      let code = generateCodeString(input.serviceCode, region);
      for (let retry = 0; retry < 5; retry++) {
        if (!knownIndex.has(code)) break;
        code = generateCodeString(input.serviceCode, region);
      }

      insertStmt.run({
        code,
        service_code: input.serviceCode,
        plan_type: input.planType,
        plan_name: input.planName,
        payment_region: region,
        seat_quantity: input.seatQuantity ?? null,
        price_cny: Number(input.priceCny.toFixed(2)),
        note: input.note?.trim() || null,
        created_at: now,
        updated_at: now,
      });

      created.push({
        code,
        serviceCode: input.serviceCode,
        planType: input.planType,
        planName: input.planName,
        paymentRegion: region,
        seatQuantity: input.seatQuantity,
        priceCny: Number(input.priceCny.toFixed(2)),
        status: "unused",
        note: input.note?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  tx();
  for (const item of created) {
    knownIndex.add(item.code);
  }
  return created;
}

// 【功能】按卡密查询详情（前置 HMAC 防伪校验与内存 O(1) 哈希索引拦截，伪造卡密零数据库访问）
export function getRedeemCode(rawCode: string): RedeemCodeRecord | null {
  const code = normalizeRedeemCode(rawCode);
  if (!code || code.length < 12 || code.length > 64 || !/^[A-Z0-9-]+$/.test(code)) {
    return null;
  }
  if (!verifyTaggedRedeemCodeHmac(code)) {
    return null;
  }
  if (!getKnownCodesIndex().has(code)) {
    return null;
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM redeem_codes WHERE code = ?")
    .get(code) as RedeemCodeRow | undefined;
  return row ? mapRow(row) : null;
}

// 【功能】原子核销卡密并绑定订单号（前置 O(1) 校验防穿透，防止并发重复兑换）
export function claimRedeemCode(
  rawCode: string,
  orderNo: string
): RedeemCodeRecord | null {
  const code = normalizeRedeemCode(rawCode);
  if (
    !code ||
    !verifyTaggedRedeemCodeHmac(code) ||
    !getKnownCodesIndex().has(code)
  ) {
    return null;
  }
  const db = getDb();
  const now = formatLocalTime();

  const result = db
    .prepare(
      `UPDATE redeem_codes
       SET status = 'used', order_no = ?, used_at = ?, updated_at = ?
       WHERE code = ? AND status = 'unused'`
    )
    .run(orderNo, now, now, code);

  if (result.changes !== 1) {
    return null;
  }

  return getRedeemCode(code);
}

// 【功能】将因上游拒单失败而未消费的卡密退回可用状态
export function releaseRedeemCodeForOrder(
  rawCode: string,
  orderNo: string
): boolean {
  const code = normalizeRedeemCode(rawCode);
  const db = getDb();
  const now = formatLocalTime();

  const result = db
    .prepare(
      `UPDATE redeem_codes
       SET status = 'unused', order_no = NULL, used_at = NULL, updated_at = ?
       WHERE code = ? AND status = 'used' AND order_no = ?`
    )
    .run(now, code, orderNo);

  return result.changes === 1;
}

// 【功能】管理员更新卡密状态（支持作废或重置为未使用）
export function updateRedeemCodeStatus(
  rawCode: string,
  nextStatus: RedeemCodeStatus
): RedeemCodeRecord | null {
  const code = normalizeRedeemCode(rawCode);
  const db = getDb();
  const now = formatLocalTime();

  if (nextStatus === "unused") {
    db.prepare(
      `UPDATE redeem_codes
       SET status = 'unused', order_no = NULL, used_at = NULL, updated_at = ?
       WHERE code = ?`
    ).run(now, code);
  } else {
    db.prepare(
      `UPDATE redeem_codes
       SET status = ?, updated_at = ?
       WHERE code = ?`
    ).run(nextStatus, now, code);
  }

  return getRedeemCode(code);
}

// 【功能】分页与条件查询卡密列表（管理后台使用）
export function listRedeemCodes(options?: {
  status?: RedeemCodeStatus | "all";
  query?: string;
  limit?: number;
}): RedeemCodeRecord[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (options?.status && options.status !== "all") {
    where.push("status = ?");
    params.push(options.status);
  }
  const q = options?.query?.trim();
  if (q) {
    where.push("(code LIKE ? OR plan_name LIKE ? OR note LIKE ? OR order_no LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const limit = Math.max(1, Math.min(500, options?.limit ?? 200));
  const sql = `
    SELECT * FROM redeem_codes
    ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_at DESC
    LIMIT ?
  `;
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as RedeemCodeRow[];
  return rows.map(mapRow);
}
