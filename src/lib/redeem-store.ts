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

// 【功能】规范化卡密文本（去空白并转大写）
export function normalizeRedeemCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

// 【功能】生成带服务与地区前缀的高可读性随机卡密
function generateCodeString(serviceCode: ServiceCode, region: string): string {
  const svcTag =
    serviceCode === "chatgpt"
      ? "GPT"
      : serviceCode === "grok"
      ? "GRK"
      : "G1";
  const regTag = region.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "US";
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const randomPart = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = "";
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `OC-${svcTag}-${regTag}-${randomPart(4)}-${randomPart(4)}-${randomPart(4)}`;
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

  const created: RedeemCodeRecord[] = [];
  const tx = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      let code = generateCodeString(input.serviceCode, region);
      for (let retry = 0; retry < 5; retry++) {
        const exists = db
          .prepare("SELECT 1 FROM redeem_codes WHERE code = ?")
          .get(code);
        if (!exists) break;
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
  return created;
}

// 【功能】按卡密查询详情
export function getRedeemCode(rawCode: string): RedeemCodeRecord | null {
  const code = normalizeRedeemCode(rawCode);
  if (!code) return null;
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM redeem_codes WHERE code = ?")
    .get(code) as RedeemCodeRow | undefined;
  return row ? mapRow(row) : null;
}

// 【功能】原子核销卡密并绑定订单号（防止并发重复兑换）
export function claimRedeemCode(
  rawCode: string,
  orderNo: string
): RedeemCodeRecord | null {
  const code = normalizeRedeemCode(rawCode);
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
