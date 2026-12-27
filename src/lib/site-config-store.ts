import { formatLocalTime, getDb } from "@/lib/db";

const KEY_EPAY_CONFIG = "epay_gateway_config";
const KEY_SITE_CONTACTS = "site_contacts";

export interface EpayGatewayConfig {
  apiUrl: string;
  pid: string;
  key: string;
  siteBaseUrl: string;
}

export interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

// 【功能】读取易支付/码支付/嘟噜支付配置（优先 SQLite 后台配置，回退环境变量）
export function getEpayGatewayConfig(): EpayGatewayConfig {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_EPAY_CONFIG) as { value: string } | undefined;

  let stored: Partial<EpayGatewayConfig> = {};
  if (row?.value) {
    try {
      stored = JSON.parse(row.value) as Partial<EpayGatewayConfig>;
    } catch {
      stored = {};
    }
  }

  return {
    apiUrl: (stored.apiUrl || process.env.EPAY_API_URL || "").trim(),
    pid: (stored.pid || process.env.EPAY_PID || "").trim(),
    key: (stored.key || process.env.EPAY_KEY || "").trim(),
    siteBaseUrl: (
      stored.siteBaseUrl ||
      process.env.SITE_BASE_URL ||
      ""
    )
      .trim()
      .replace(/\/+$/, ""),
  };
}

// 【功能】判断是否已完整配置易支付三要素
export function isEpayConfigured(): boolean {
  const cfg = getEpayGatewayConfig();
  return Boolean(cfg.apiUrl && cfg.pid && cfg.key);
}

// 【功能】保存易支付配置到 SQLite（密钥留空时保留原有已保存密钥）
export function saveEpayGatewayConfig(
  patch: Partial<EpayGatewayConfig>
): EpayGatewayConfig {
  const current = getEpayGatewayConfig();
  const next: EpayGatewayConfig = {
    apiUrl:
      patch.apiUrl !== undefined ? patch.apiUrl.trim() : current.apiUrl,
    pid: patch.pid !== undefined ? patch.pid.trim() : current.pid,
    key:
      patch.key !== undefined && patch.key.trim() !== ""
        ? patch.key.trim()
        : current.key,
    siteBaseUrl:
      patch.siteBaseUrl !== undefined
        ? patch.siteBaseUrl.trim().replace(/\/+$/, "")
        : current.siteBaseUrl,
  };

  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_EPAY_CONFIG, JSON.stringify(next), now);

  return next;
}

// 【功能】读取脱敏后的易支付配置供后台界面回显
export function getMaskedEpayConfig() {
  const cfg = getEpayGatewayConfig();
  const maskedKey = cfg.key
    ? cfg.key.length > 8
      ? `${cfg.key.slice(0, 4)}****${cfg.key.slice(-4)}`
      : "****"
    : "";
  return {
    configured: Boolean(cfg.apiUrl && cfg.pid && cfg.key),
    apiUrl: cfg.apiUrl,
    pid: cfg.pid,
    hasKey: Boolean(cfg.key),
    maskedKey,
    siteBaseUrl: cfg.siteBaseUrl,
  };
}

// 【功能】读取后台自由配置的平台联系方式列表
export function getSiteContacts(): SiteContactItem[] {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_SITE_CONTACTS) as { value: string } | undefined;

  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SiteContactItem =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as SiteContactItem).label === "string" &&
          typeof (item as SiteContactItem).value === "string"
      )
      .map((item, idx) => ({
        id: item.id || `c_${idx}`,
        label: item.label.trim().slice(0, 40),
        value: item.value.trim().slice(0, 300),
        note: item.note?.trim().slice(0, 100) || undefined,
      }))
      .filter((item) => item.label && item.value);
  } catch {
    return [];
  }
}

// 【功能】保存平台联系方式列表到 SQLite
export function saveSiteContacts(items: SiteContactItem[]): SiteContactItem[] {
  const clean = items
    .map((item, idx) => ({
      id: item.id?.trim() || `c_${Date.now()}_${idx}`,
      label: item.label.trim().slice(0, 40),
      value: item.value.trim().slice(0, 300),
      note: item.note?.trim().slice(0, 100) || undefined,
    }))
    .filter((item) => item.label && item.value)
    .slice(0, 20);

  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_SITE_CONTACTS, JSON.stringify(clean), now);

  return clean;
}
