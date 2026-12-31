import crypto from "crypto";
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "shop.db");
const LEGACY_ORDERS_FILE = path.join(DATA_DIR, "orders.json");
const INTERNAL_HMAC_KEY = "__internal_hmac_secret_v1";

const globalDb = globalThis as unknown as {
  __orbitSqliteDb?: Database.Database;
  __orbitInternalHmacSecret?: string;
};

// 【功能】格式化本地时间字符串（YYYY-MM-DD HH:mm:ss）
export function formatLocalTime(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )}`;
}

// 【功能】读取记账用美元兑人民币汇率
export function getAccountingFxRate(): number {
  const raw = Number(process.env.USD_TO_CNY_RATE || "6.63");
  return Number.isFinite(raw) && raw > 0 ? raw : 6.63;
}

// 【功能】获取或初始化持久化在服务端 SQLite 中的 256 位随机内部签名密钥（与管理员口令彻底隔离，消除离线撞库预言机）
export function getInternalHmacSecret(): string {
  if (globalDb.__orbitInternalHmacSecret) {
    return globalDb.__orbitInternalHmacSecret;
  }
  const db = getDb();
  const generated = crypto.randomBytes(32).toString("hex");
  db.prepare(
    `INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`
  ).run(INTERNAL_HMAC_KEY, generated, formatLocalTime());
  const row = db
    .prepare(`SELECT value FROM app_settings WHERE key = ?`)
    .get(INTERNAL_HMAC_KEY) as { value?: string } | undefined;
  const secret = row?.value && row.value.length >= 32 ? row.value : generated;
  globalDb.__orbitInternalHmacSecret = secret;
  return secret;
}

// 【功能】初始化 SQLite 数据库与表结构，并兼容迁移历史 JSON 订单
export function getDb(): Database.Database {
  if (globalDb.__orbitSqliteDb) {
    return globalDb.__orbitSqliteDb;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new Database(DB_FILE);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      order_no TEXT PRIMARY KEY,
      service_code TEXT NOT NULL,
      plan_type TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      payment_region TEXT NOT NULL,
      seat_configuration TEXT,
      seat_quantity INTEGER,
      amount_cny REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'direct',
      redeem_code TEXT,
      status TEXT NOT NULL,
      subscription_succeeded INTEGER,
      subscription_cancelled INTEGER,
      target_email TEXT,
      failure_message TEXT,
      estimated_usd REAL NOT NULL DEFAULT 0,
      actual_cost_usd REAL,
      service_fee_usdt TEXT,
      fee_status TEXT,
      fx_rate REAL NOT NULL DEFAULT 7.25,
      cost_cny REAL NOT NULL DEFAULT 0,
      profit_cny REAL NOT NULL DEFAULT 0,
      card_id INTEGER,
      upstream_task_no TEXT,
      create_card_idempotency_key TEXT,
      create_card_product_code TEXT,
      create_card_initial_amount TEXT,
      recharge_idempotency_key TEXT NOT NULL,
      subscription_idempotency_key TEXT NOT NULL,
      last_polled_at INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_redeem_code ON orders(redeem_code);

    CREATE TABLE IF NOT EXISTS redeem_codes (
      code TEXT PRIMARY KEY,
      service_code TEXT NOT NULL,
      plan_type TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      payment_region TEXT NOT NULL,
      seat_quantity INTEGER,
      price_cny REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'unused',
      note TEXT,
      order_no TEXT,
      used_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_redeem_status_created ON redeem_codes(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      service_code TEXT,
      plan_type TEXT,
      plan_name TEXT,
      payment_region TEXT,
      amount_cny REAL,
      payment_method TEXT,
      path TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_analytics_created_type ON analytics_events(created_at DESC, event_type);
    CREATE INDEX IF NOT EXISTS idx_analytics_visitor ON analytics_events(visitor_id);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      content TEXT NOT NULL,
      order_no TEXT,
      read_by_admin INTEGER NOT NULL DEFAULT 0,
      read_by_visitor INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_support_session_created ON support_messages(session_id, id ASC);
    CREATE INDEX IF NOT EXISTS idx_support_unread_admin ON support_messages(read_by_admin, sender);

    CREATE TABLE IF NOT EXISTS support_exhibited_sessions (
      session_id TEXT PRIMARY KEY,
      attack_tag TEXT NOT NULL DEFAULT '恶意试探',
      custom_note TEXT,
      exhibited_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resellers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      balance_cents INTEGER NOT NULL DEFAULT 0 CHECK(balance_cents >= 0),
      total_recharged_cents INTEGER NOT NULL DEFAULT 0,
      total_spent_cents INTEGER NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 95,
      api_key TEXT NOT NULL UNIQUE,
      api_secret_enc TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reseller_topups (
      order_no TEXT PRIMARY KEY,
      reseller_id INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      status TEXT NOT NULL DEFAULT 'pending',
      credited_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reseller_topups_reseller ON reseller_topups(reseller_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS reseller_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT NOT NULL UNIQUE,
      reseller_id INTEGER NOT NULL,
      downstream_order_no TEXT,
      sku_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      service_code TEXT NOT NULL,
      plan_type TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      payment_region TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity >= 1 AND quantity <= 100),
      unit_price_cents INTEGER NOT NULL,
      total_price_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      cards_json TEXT NOT NULL,
      payload_text TEXT NOT NULL,
      callback_url TEXT,
      trace_id TEXT,
      created_at TEXT NOT NULL,
      delivered_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_reseller_downstream_idem
      ON reseller_orders(reseller_id, downstream_order_no)
      WHERE downstream_order_no IS NOT NULL AND downstream_order_no <> '';
    CREATE INDEX IF NOT EXISTS idx_reseller_orders_reseller ON reseller_orders(reseller_id, id DESC);

    CREATE TABLE IF NOT EXISTS reseller_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      delta_cents INTEGER NOT NULL,
      balance_after_cents INTEGER NOT NULL,
      ref_no TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reseller_ledger_reseller ON reseller_ledger(reseller_id, id DESC);
  `);

  migrateLegacyJsonOrders(db);
  ensureOrdersExtraColumns(db);
  ensureResellersExtraColumns(db);

  globalDb.__orbitSqliteDb = db;
  return db;
}

// 【功能】幂等补齐 resellers 表的新增 IP 白名单字段
function ensureResellersExtraColumns(db: Database.Database): void {
  const cols = db
    .prepare("PRAGMA table_info(resellers)")
    .all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  if (!existing.has("ip_whitelist")) {
    db.exec("ALTER TABLE resellers ADD COLUMN ip_whitelist TEXT NOT NULL DEFAULT ''");
  }
}

// 【功能】幂等补齐 orders 表的新增加密货币实收与超付字段
function ensureOrdersExtraColumns(db: Database.Database): void {
  const cols = db
    .prepare("PRAGMA table_info(orders)")
    .all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  if (!existing.has("crypto_paid_usd")) {
    db.exec("ALTER TABLE orders ADD COLUMN crypto_paid_usd TEXT");
  }
  if (!existing.has("crypto_overpaid_usd")) {
    db.exec("ALTER TABLE orders ADD COLUMN crypto_overpaid_usd TEXT");
  }
}

// 【功能】将旧版 data/orders.json 一次性导入 SQLite（幂等忽略已存在记录）
function migrateLegacyJsonOrders(db: Database.Database): void {
  try {
    if (!fs.existsSync(LEGACY_ORDERS_FILE)) return;
    const raw = fs.readFileSync(LEGACY_ORDERS_FILE, "utf8");
    const list = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(list) || list.length === 0) return;

    const fxRate = getAccountingFxRate();
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO orders (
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
        @status, @subscription_succeeded, @subscription_cancelled, @target_email,
        @failure_message, @estimated_usd, @actual_cost_usd, @service_fee_usdt, @fee_status,
        @fx_rate, @cost_cny, @profit_cny, @card_id, @upstream_task_no,
        @create_card_idempotency_key, @create_card_product_code, @create_card_initial_amount,
        @recharge_idempotency_key, @subscription_idempotency_key, @last_polled_at,
        @created_at, @updated_at
      )
    `);

    const tx = db.transaction((items: Array<Record<string, unknown>>) => {
      for (const item of items) {
        if (typeof item.orderNo !== "string" || !item.orderNo) continue;
        const amountCny = Number(item.amountCny || 0);
        const estimatedUsd = Number(item.estimatedUsd || 0);
        const serviceFee = Number(item.serviceFeeUsdt || 0);
        const costCny = Number(((estimatedUsd + (Number.isFinite(serviceFee) ? serviceFee : 0)) * fxRate).toFixed(2));
        const profitCny = Number((amountCny - costCny).toFixed(2));
        stmt.run({
          order_no: item.orderNo,
          service_code: String(item.serviceCode || "chatgpt"),
          plan_type: String(item.planType || ""),
          plan_name: String(item.planName || ""),
          payment_region: String(item.paymentRegion || "US"),
          seat_configuration: typeof item.seatConfiguration === "string" ? item.seatConfiguration : null,
          seat_quantity: typeof item.seatQuantity === "number" ? item.seatQuantity : null,
          amount_cny: amountCny,
          payment_method: item.paymentMethod === "redeem_code" ? "redeem_code" : "direct",
          redeem_code: typeof item.redeemCode === "string" ? item.redeemCode : null,
          status: String(item.status || "pending_payment"),
          subscription_succeeded:
            typeof item.subscriptionSucceeded === "boolean"
              ? item.subscriptionSucceeded ? 1 : 0
              : null,
          subscription_cancelled:
            typeof item.subscriptionCancelled === "boolean"
              ? item.subscriptionCancelled ? 1 : 0
              : null,
          target_email: typeof item.targetEmail === "string" ? item.targetEmail : null,
          failure_message: typeof item.failureMessage === "string" ? item.failureMessage : null,
          estimated_usd: estimatedUsd,
          actual_cost_usd: null,
          service_fee_usdt: typeof item.serviceFeeUsdt === "string" ? item.serviceFeeUsdt : null,
          fee_status: typeof item.feeStatus === "string" ? item.feeStatus : null,
          fx_rate: fxRate,
          cost_cny: costCny,
          profit_cny: profitCny,
          card_id: typeof item.cardId === "number" ? item.cardId : null,
          upstream_task_no: typeof item.upstreamTaskNo === "string" ? item.upstreamTaskNo : null,
          create_card_idempotency_key:
            typeof item.createCardIdempotencyKey === "string" ? item.createCardIdempotencyKey : null,
          create_card_product_code:
            typeof item.createCardProductCode === "string" ? item.createCardProductCode : null,
          create_card_initial_amount:
            typeof item.createCardInitialAmount === "string" ? item.createCardInitialAmount : null,
          recharge_idempotency_key:
            typeof item.rechargeIdempotencyKey === "string" ? item.rechargeIdempotencyKey : `rcg_${item.orderNo}`,
          subscription_idempotency_key:
            typeof item.subscriptionIdempotencyKey === "string" ? item.subscriptionIdempotencyKey : `sub_${item.orderNo}`,
          last_polled_at: typeof item.lastPolledAt === "number" ? item.lastPolledAt : null,
          created_at: typeof item.createdAt === "string" ? item.createdAt : formatLocalTime(),
          updated_at: typeof item.updatedAt === "string" ? item.updatedAt : formatLocalTime(),
        });
      }
    });

    tx(list);
  } catch {
    // Ignore migration errors on malformed legacy files
  }
}
