import { formatLocalTime, getDb } from "@/lib/db";

const KEY_EPAY_CONFIG = "epay_gateway_config";
const KEY_SITE_CONTACTS = "site_contacts";
const KEY_FIXED_QR_CODES = "epay_fixed_qr_codes";
const KEY_SITE_BRANDING = "site_branding_config";

export type SiteThemePreset = "obsidian" | "stone" | "emerald" | "dafeiyu";

export interface SiteBrandingConfig {
  brandName: string;
  logoUrl: string;
  defaultTheme: SiteThemePreset;
  mascotUrl?: string;
  mascotGreeting?: string;
}

export interface FixedQrCodeItem {
  id: string;
  channel: "alipay" | "wxpay";
  amount: string; // Normalized to 2 decimals, e.g. "104.00"
  qrValue: string; // Either QR text URL (https://qr.alipay.com/...) or data:image/...
  note?: string;
}

export type EnabledEpayChannel = "alipay" | "wxpay";

export interface EpayGatewayConfig {
  apiUrl: string;
  pid: string;
  key: string;
  siteBaseUrl: string;
  enabledChannels: EnabledEpayChannel[];
}

export interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

// 【功能】解析并规范化已启用的易支付收款渠道列表（默认仅开启支付宝，避免未配微信时误导买家）
function normalizeEnabledChannels(raw: unknown): EnabledEpayChannel[] {
  const tokens: string[] = Array.isArray(raw)
    ? raw.map((x) => String(x).trim().toLowerCase())
    : typeof raw === "string" && raw.trim()
    ? raw.split(",").map((x) => x.trim().toLowerCase())
    : [];
  const valid = Array.from(
    new Set(
      tokens.filter(
        (x): x is EnabledEpayChannel => x === "alipay" || x === "wxpay"
      )
    )
  );
  return valid.length > 0 ? valid : ["alipay"];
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
    enabledChannels: normalizeEnabledChannels(
      stored.enabledChannels ?? process.env.EPAY_CHANNELS
    ),
  };
}

// 【功能】判断是否已完整配置易支付三要素
export function isEpayConfigured(): boolean {
  const cfg = getEpayGatewayConfig();
  return Boolean(cfg.apiUrl && cfg.pid && cfg.key);
}

// 【功能】校验并规范化外部网关 URL（阻断内网回环地址防 SSRF）
function sanitizeExternalHttpUrl(raw: string, allowEmpty = true): string {
  let trimmed = raw.trim();
  while (trimmed.endsWith("/")) {
    trimmed = trimmed.slice(0, -1);
  }
  if (!trimmed) {
    if (allowEmpty) return "";
    throw new Error("Gateway URL cannot be empty");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http and https URLs are supported");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isPrivate =
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (isPrivate) {
    throw new Error("Private or loopback gateway URLs are not allowed");
  }
  return trimmed;
}

// 【功能】保存易支付配置到 SQLite（密钥留空时保留原有已保存密钥）
export function saveEpayGatewayConfig(
  patch: Partial<EpayGatewayConfig>
): EpayGatewayConfig {
  const current = getEpayGatewayConfig();
  const next: EpayGatewayConfig = {
    apiUrl:
      patch.apiUrl !== undefined
        ? sanitizeExternalHttpUrl(patch.apiUrl)
        : current.apiUrl,
    pid: patch.pid !== undefined ? patch.pid.trim().slice(0, 64) : current.pid,
    key:
      patch.key !== undefined && patch.key.trim() !== ""
        ? patch.key.trim().slice(0, 256)
        : current.key,
    siteBaseUrl:
      patch.siteBaseUrl !== undefined
        ? sanitizeExternalHttpUrl(patch.siteBaseUrl)
        : current.siteBaseUrl,
    enabledChannels:
      patch.enabledChannels !== undefined
        ? normalizeEnabledChannels(patch.enabledChannels)
        : current.enabledChannels,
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
    enabledChannels: cfg.enabledChannels,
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

// 【功能】将金额字符串规范化为两位小数（如 "104" -> "104.00"）
export function normalizeAmountKey(raw: string | number): string | null {
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toFixed(2);
}

// 【功能】读取后台配置的按金额匹配的固额收款码列表
export function getFixedQrCodes(): FixedQrCodeItem[] {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_FIXED_QR_CODES) as { value: string } | undefined;

  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FixedQrCodeItem =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as FixedQrCodeItem).amount === "string" &&
          typeof (item as FixedQrCodeItem).qrValue === "string"
      )
      .map((item, idx) => {
        const norm = normalizeAmountKey(item.amount);
        return {
          id: item.id || `fqr_${idx}`,
          channel: item.channel === "wxpay" ? ("wxpay" as const) : ("alipay" as const),
          amount: norm || "",
          qrValue: item.qrValue.trim(),
          note: item.note?.trim().slice(0, 60) || undefined,
        };
      })
      .filter((item) => item.amount && item.qrValue);
  } catch {
    return [];
  }
}

// 【功能】保存固额收款码映射列表到 SQLite（同渠道同金额自动去重保留最新项）
export function saveFixedQrCodes(items: FixedQrCodeItem[]): FixedQrCodeItem[] {
  const dedup = new Map<string, FixedQrCodeItem>();
  items.forEach((item, idx) => {
    const norm = normalizeAmountKey(item.amount);
    const qrValue = (item.qrValue || "").trim();
    if (!norm || !qrValue || qrValue.length > 600_000) return;
    const channel: "alipay" | "wxpay" =
      item.channel === "wxpay" ? "wxpay" : "alipay";
    dedup.set(`${channel}:${norm}`, {
      id: item.id?.trim() || `fqr_${Date.now()}_${idx}`,
      channel,
      amount: norm,
      qrValue,
      note: item.note?.trim().slice(0, 60) || undefined,
    });
  });

  const clean = Array.from(dedup.values())
    .sort((a, b) => Number(a.amount) - Number(b.amount))
    .slice(0, 60);

  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_FIXED_QR_CODES, JSON.stringify(clean), now);

  return clean;
}

// 【功能】按支付渠道与精确应付金额查找匹配的固额收款码
export function findFixedQrCode(
  channel: "alipay" | "wxpay",
  money: string | number
): FixedQrCodeItem | null {
  const norm = normalizeAmountKey(money);
  if (!norm) return null;
  const list = getFixedQrCodes();
  return list.find((item) => item.channel === channel && item.amount === norm) ?? null;
}

// 【功能】校验并规范化站点主题预设标识（默认回退清爽亮白 stone 主题）
export function normalizeSiteThemePreset(raw: unknown): SiteThemePreset {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "obsidian" || s === "dark") return "obsidian";
  if (s === "emerald") return "emerald";
  if (s === "dafeiyu") return "dafeiyu";
  return "stone";
}

// 【功能】校验自定义品牌 Logo 地址是否安全（仅允许站内单斜杠相对路径、HTTPS/HTTP 图片或位图 Data URL，拦截协议相对路径 // 与 SVG 脚本）
function isSafeBrandLogoUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  if (/^https?:\/\//i.test(url)) return true;
  if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(url)) return true;
  return false;
}

// 【功能】读取站点白标品牌与默认主题配置（未自定义时开源默认使用中性 OrbitPay + stone 极简亮白主题）
export function getSiteBrandingConfig(): SiteBrandingConfig {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(KEY_SITE_BRANDING) as { value: string } | undefined;

  let stored: Partial<SiteBrandingConfig> = {};
  if (row?.value) {
    try {
      stored = JSON.parse(row.value) as Partial<SiteBrandingConfig>;
    } catch {
      stored = {};
    }
  }
  const defaultTheme = normalizeSiteThemePreset(
    stored.defaultTheme || process.env.SITE_DEFAULT_THEME || "stone"
  );
  const rawBrandName = (
    stored.brandName ??
    process.env.SITE_BRAND_NAME ??
    ""
  )
    .trim()
    .slice(0, 32);
  const rawLogoUrl = (stored.logoUrl ?? process.env.SITE_BRAND_LOGO ?? "")
    .trim()
    .slice(0, 300_000);
  const rawMascotUrl = (stored.mascotUrl ?? "")
    .trim()
    .slice(0, 400_000);
  const rawMascotGreeting = (stored.mascotGreeting ?? "")
    .trim()
    .slice(0, 120);

  return {
    brandName: rawBrandName,
    logoUrl: isSafeBrandLogoUrl(rawLogoUrl) ? rawLogoUrl : "",
    defaultTheme,
    mascotUrl: isSafeBrandLogoUrl(rawMascotUrl) ? rawMascotUrl : "",
    mascotGreeting: rawMascotGreeting,
  };
}

// 【功能】保存站点品牌名称、Logo、看板娘形象与默认主题预设到 SQLite
export function saveSiteBrandingConfig(
  patch: Partial<SiteBrandingConfig>
): SiteBrandingConfig {
  const current = getSiteBrandingConfig();
  const brandName =
    patch.brandName !== undefined
      ? String(patch.brandName).trim().slice(0, 32)
      : current.brandName;
  const rawLogo =
    patch.logoUrl !== undefined
      ? String(patch.logoUrl).trim().slice(0, 300_000)
      : current.logoUrl;
  const safeLogo = isSafeBrandLogoUrl(rawLogo) ? rawLogo : current.logoUrl;
  const rawMascot =
    patch.mascotUrl !== undefined
      ? String(patch.mascotUrl).trim().slice(0, 400_000)
      : current.mascotUrl || "";
  const safeMascot = isSafeBrandLogoUrl(rawMascot)
    ? rawMascot
    : current.mascotUrl || "";
  const mascotGreeting =
    patch.mascotGreeting !== undefined
      ? String(patch.mascotGreeting).trim().slice(0, 120)
      : current.mascotGreeting || "";
  const defaultTheme =
    patch.defaultTheme !== undefined
      ? normalizeSiteThemePreset(patch.defaultTheme)
      : current.defaultTheme;

  const next: SiteBrandingConfig = {
    brandName,
    logoUrl: safeLogo,
    defaultTheme,
    mascotUrl: safeMascot,
    mascotGreeting,
  };

  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(KEY_SITE_BRANDING, JSON.stringify(next), now);

  return next;
}
