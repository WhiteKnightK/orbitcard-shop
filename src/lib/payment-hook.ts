import crypto from "crypto";
import QRCode from "qrcode";
import { signOrderClaimToken } from "@/lib/order-store";
import { isOrbitcardConfigured } from "@/lib/orbitcard";
import { sanitizeHttpOrigin } from "@/lib/reseller-store";
import {
  findFixedQrCode,
  getEpayGatewayConfig,
} from "@/lib/site-config-store";
import { SubscriptionOrder } from "@/types/subscription";

// 【功能】解析支付回调与返回链接的安全站点根地址（优先信任 SITE_BASE_URL 与后台配置，剥离异常 Host 头）
function resolveSafePaymentOrigin(
  epaySiteBaseUrl?: string,
  requestOrigin?: string
): string {
  return (
    sanitizeHttpOrigin(process.env.SITE_BASE_URL) ||
    sanitizeHttpOrigin(epaySiteBaseUrl) ||
    sanitizeHttpOrigin(requestOrigin) ||
    "http://localhost:3000"
  );
}

export type EpayChannelType = "alipay" | "wxpay";

export interface EpayQrOrderResult {
  type: EpayChannelType;
  tradeNo?: string;
  money: string;
  qrcode?: string;
  qrcodeDataUrl?: string;
  urlscheme?: string;
  mobileWakeupUrl?: string;
  payUrl?: string;
  fixedAmountMatched?: boolean;
}

export interface DirectPaymentSession {
  provider: string;
  mode: "hook_placeholder" | "epay_redirect";
  orderNo: string;
  amountCny: number;
  enabledChannels?: EpayChannelType[];
  alipayUrl?: string;
  wxpayUrl?: string;
  allowMockPayment: boolean;
  webhookEndpoint: string;
  note: string;
}

// 【功能】判断是否允许演示模拟免付确认（默认 fail-closed：仅在未接真实上游且显式开启时允许）
export function isMockPaymentAllowed(): boolean {
  if (isOrbitcardConfigured()) {
    return false;
  }
  return process.env.ALLOW_MOCK_PAYMENT === "true";
}

// 【功能】识别官方动态锁额收款码（如支付宝当面付 bax 预下单码、微信官方 Native 订单码）
function isAutoLockedDynamicQr(qrcodeText?: string): boolean {
  if (!qrcodeText) return false;
  const trimmed = qrcodeText.trim();
  return (
    /^https?:\/\/qr\.alipay\.com\/bax[a-z0-9_-]+/i.test(trimmed) ||
    /^weixin:\/\/wxpay\/bizpayurl/i.test(trimmed)
  );
}

// 【功能】生成手机浏览器通用的支付宝官方 HTTPS 唤起链接（兼容内置 WebView 与各品牌自带浏览器）
function buildAlipayUniversalWakeupUrl(
  urlscheme?: string,
  qrcodeText?: string
): string | undefined {
  let scheme = urlscheme?.trim();
  if (!scheme && qrcodeText && /^https?:\/\/qr\.alipay\.com\//i.test(qrcodeText)) {
    scheme = `alipays://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(
      qrcodeText
    )}`;
  }
  if (!scheme) return undefined;
  if (/^alipays:\/\//i.test(scheme)) {
    return `https://ds.alipay.com/?from=mobilecodec&scheme=${encodeURIComponent(
      scheme
    )}`;
  }
  if (!/^https?:\/\//i.test(scheme)) {
    return undefined;
  }
  return scheme;
}

// 【功能】计算标准彩虹易支付 / 码支付 / 嘟噜支付 V1 MD5 签名
export function buildEpayMd5Sign(
  params: Record<string, string>,
  secretKey: string
): string {
  const sorted = Object.keys(params)
    .filter((k) => k !== "sign" && k !== "sign_type" && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");

  return crypto
    .createHash("md5")
    .update(`${sorted}${secretKey}`, "utf8")
    .digest("hex");
}

// 【功能】生成发往支付宝/微信账单的合规脱敏商品标题（避免透传海外 AI 品牌关键词触发收单风控）
function buildSafeGatewaySubject(order: SubscriptionOrder): string {
  const prefix =
    process.env.EPAY_ORDER_SUBJECT_PREFIX?.trim() || "商品订单";
  const parts = order.orderNo.split("-");
  const shortRef = parts.length >= 2 ? parts[1] : order.orderNo.slice(-6);
  return `${prefix}-${shortRef}`;
}

// 【功能】拼接易支付 submit.php 收银台跳转链接
function buildEpaySubmitUrl(params: {
  apiUrl: string;
  pid: string;
  key: string;
  type: EpayChannelType;
  order: SubscriptionOrder;
  notifyUrl: string;
  returnUrl: string;
}): string {
  const base = params.apiUrl.replace(/\/+$/, "");
  const endpoint = base.endsWith("submit.php") ? base : `${base}/submit.php`;

  const fields: Record<string, string> = {
    pid: params.pid,
    type: params.type,
    out_trade_no:
      params.type === "wxpay"
        ? `${params.order.orderNo}_WX`
        : params.order.orderNo,
    notify_url: params.notifyUrl,
    return_url: params.returnUrl,
    name: buildSafeGatewaySubject(params.order),
    money: params.order.amountCny.toFixed(2),
  };

  const sign = buildEpayMd5Sign(fields, params.key);
  const query = new URLSearchParams({
    ...fields,
    sign,
    sign_type: "MD5",
  });
  return `${endpoint}?${query.toString()}`;
}

// 【功能】根据订单号派生确定性的独立回退客户端 IP（避免上游易支付/码支付因旧未付单锁死同一真实 IP 的新订单取码）
function deriveOrderScopedFallbackIp(orderNo: string): string {
  const digest = crypto.createHash("sha256").update(orderNo).digest();
  const prefixes = ["198.51.100", "203.0.113"];
  const prefix = prefixes[digest[0] % prefixes.length];
  const hostOctet = (digest[1] % 250) + 2;
  return `${prefix}.${hostOctet}`;
}

// 【功能】向易支付 mapi.php 发送单次建单请求并解析 JSON 响应
async function postEpayMapiRequest(params: {
  endpoint: string;
  pid: string;
  key: string;
  type: EpayChannelType;
  outTradeNo: string;
  notifyUrl: string;
  returnUrl: string;
  subject: string;
  money: string;
  clientIp: string;
}): Promise<Record<string, unknown>> {
  const fields: Record<string, string> = {
    pid: params.pid,
    type: params.type,
    out_trade_no: params.outTradeNo,
    notify_url: params.notifyUrl,
    return_url: params.returnUrl,
    name: params.subject,
    money: params.money,
    clientip: params.clientIp,
  };
  const sign = buildEpayMd5Sign(fields, params.key);
  const body = new URLSearchParams({
    ...fields,
    sign,
    sign_type: "MD5",
  });
  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Unexpected EPay mapi response: ${text.slice(0, 120)}`);
  }
}

// 【功能】调用易支付 mapi.php 获取实时收款二维码与精确金额（电脑手机通用）
export async function createEpayQrOrder(
  order: SubscriptionOrder,
  type: EpayChannelType,
  requestOrigin?: string,
  clientIp?: string
): Promise<EpayQrOrderResult> {
  const epay = getEpayGatewayConfig();
  if (!epay.apiUrl || !epay.pid || !epay.key) {
    throw new Error("EPay gateway is not configured");
  }
  if (!epay.enabledChannels.includes(type)) {
    throw new Error(`Payment channel ${type} is not enabled`);
  }

  const origin = resolveSafePaymentOrigin(epay.siteBaseUrl, requestOrigin);
  const claimToken = signOrderClaimToken(order.orderNo);
  const notifyUrl = `${origin}/api/payment/webhook`;
  const returnUrl = `${origin}/activate?orderNo=${encodeURIComponent(
    order.orderNo
  )}&claim=${encodeURIComponent(claimToken)}`;

  const base = epay.apiUrl
    .replace(/\/+$/, "")
    .replace(/\/submit\.php$/i, "")
    .replace(/\/mapi\.php$/i, "");
  const endpoint = `${base}/mapi.php`;
  const outTradeNo = type === "wxpay" ? `${order.orderNo}_WX` : order.orderNo;
  const subject = buildSafeGatewaySubject(order);
  const moneyStr = order.amountCny.toFixed(2);
  const primaryIp = clientIp || "1.1.1.1";
  const fallbackIp = deriveOrderScopedFallbackIp(order.orderNo);

  let data = await postEpayMapiRequest({
    endpoint,
    pid: epay.pid,
    key: epay.key,
    type,
    outTradeNo,
    notifyUrl,
    returnUrl,
    subject,
    money: moneyStr,
    clientIp: primaryIp,
  });

  if (Number(data.code) !== 1 && primaryIp !== fallbackIp) {
    const retried = await postEpayMapiRequest({
      endpoint,
      pid: epay.pid,
      key: epay.key,
      type,
      outTradeNo,
      notifyUrl,
      returnUrl,
      subject,
      money: moneyStr,
      clientIp: fallbackIp,
    }).catch(() => null);
    if (retried && Number(retried.code) === 1) {
      data = retried;
    }
  }

  if (Number(data.code) !== 1) {
    throw new Error(
      typeof data.msg === "string" && data.msg
        ? data.msg
        : "EPay mapi order creation failed"
    );
  }

  const qrcodeText =
    typeof data.qrcode === "string" && data.qrcode ? data.qrcode : undefined;
  const payUrl =
    typeof data.payurl === "string" && /^https?:\/\//i.test(data.payurl.trim())
      ? data.payurl.trim()
      : undefined;
  const urlscheme =
    typeof data.urlscheme === "string" &&
    /^(alipays|weixin|https?):\/\//i.test(data.urlscheme.trim())
      ? data.urlscheme.trim()
      : undefined;
  const money =
    typeof data.money === "string" && data.money
      ? data.money
      : order.amountCny.toFixed(2);
  const tradeNo =
    typeof data.trade_no === "string" ? data.trade_no : undefined;

  if (
    type === "wxpay" &&
    ((qrcodeText && /^https?:\/\/([a-z0-9-]+\.)*alipay\.com(\/|$)/i.test(qrcodeText.trim())) ||
      (urlscheme && /^alipays:\/\//i.test(urlscheme)))
  ) {
    throw new Error("WeChat Pay channel is currently unavailable");
  }
  if (type === "alipay" && qrcodeText && /^wxp:\/\//i.test(qrcodeText)) {
    throw new Error("Alipay channel is currently unavailable");
  }

  const fixedQr = findFixedQrCode(type, money);
  let qrcodeDataUrl: string | undefined;
  let fixedAmountMatched = false;
  let finalQrcode = qrcodeText;
  let finalUrlscheme = urlscheme;
  let finalPayUrl = payUrl;
  let mobileWakeupUrl: string | undefined;

  if (fixedQr) {
    fixedAmountMatched = true;
    finalUrlscheme = undefined;
    finalPayUrl = undefined;
    if (fixedQr.qrValue.startsWith("data:image/")) {
      qrcodeDataUrl = fixedQr.qrValue;
      finalQrcode = undefined;
    } else {
      finalQrcode = fixedQr.qrValue;
      if (type === "alipay") {
        mobileWakeupUrl = buildAlipayUniversalWakeupUrl(
          undefined,
          fixedQr.qrValue
        );
      }
      qrcodeDataUrl = await QRCode.toDataURL(fixedQr.qrValue, {
        width: 240,
        margin: 2,
        color: { dark: "#141915", light: "#ffffff" },
      });
    }
  } else if (qrcodeText) {
    fixedAmountMatched = isAutoLockedDynamicQr(qrcodeText);
    if (type === "alipay") {
      mobileWakeupUrl = buildAlipayUniversalWakeupUrl(urlscheme, qrcodeText);
    } else {
      mobileWakeupUrl = payUrl || urlscheme;
    }
    qrcodeDataUrl = await QRCode.toDataURL(qrcodeText, {
      width: 240,
      margin: 2,
      color: { dark: "#141915", light: "#ffffff" },
    });
  }

  return {
    type,
    tradeNo,
    money,
    qrcode: finalQrcode,
    qrcodeDataUrl,
    urlscheme: finalUrlscheme,
    mobileWakeupUrl,
    payUrl: finalPayUrl,
    fixedAmountMatched,
  };
}

// 【功能】平台直接支付下单 Hook（已配置易支付三要素时生成支付宝/微信跳转链接，否则走演示占位）
export async function createDirectPaymentSession(
  order: SubscriptionOrder,
  requestOrigin?: string
): Promise<DirectPaymentSession> {
  const allowMockPayment = isMockPaymentAllowed();
  const epay = getEpayGatewayConfig();

  if (epay.apiUrl && epay.pid && epay.key) {
    const origin = resolveSafePaymentOrigin(epay.siteBaseUrl, requestOrigin);
    const claimToken = signOrderClaimToken(order.orderNo);
    const notifyUrl = `${origin}/api/payment/webhook`;
    const returnUrl = `${origin}/activate?orderNo=${encodeURIComponent(
      order.orderNo
    )}&claim=${encodeURIComponent(claimToken)}`;

    return {
      provider: "epay",
      mode: "epay_redirect",
      orderNo: order.orderNo,
      amountCny: order.amountCny,
      enabledChannels: epay.enabledChannels,
      alipayUrl: epay.enabledChannels.includes("alipay")
        ? buildEpaySubmitUrl({
            apiUrl: epay.apiUrl,
            pid: epay.pid,
            key: epay.key,
            type: "alipay",
            order,
            notifyUrl,
            returnUrl,
          })
        : undefined,
      wxpayUrl: epay.enabledChannels.includes("wxpay")
        ? buildEpaySubmitUrl({
            apiUrl: epay.apiUrl,
            pid: epay.pid,
            key: epay.key,
            type: "wxpay",
            order,
            notifyUrl,
            returnUrl,
          })
        : undefined,
      allowMockPayment,
      webhookEndpoint: notifyUrl,
      note: "已接入标准易支付通道，扫码付款后自动回调发货。",
    };
  }

  return {
    provider: process.env.PAYMENT_PROVIDER?.trim() || "hook",
    mode: "hook_placeholder",
    orderNo: order.orderNo,
    amountCny: order.amountCny,
    allowMockPayment,
    webhookEndpoint: "/api/payment/webhook",
    note: "尚未配置易支付三要素，可在 /admin →「系统设置」填入码支付/嘟噜支付的接口地址、PID 与密钥。",
  };
}

// 【功能】校验易支付标准 GET/POST 异步回调的 MD5 签名与支付成功状态
export function verifyEpayCallbackParams(
  params: Record<string, string>
): { ok: boolean; orderNo?: string; money?: number; error?: string } {
  const epay = getEpayGatewayConfig();
  if (!epay.key || !epay.pid) {
    return { ok: false, error: "EPay gateway is not configured" };
  }

  const sign = (params.sign || "").trim().toLowerCase();
  const orderNo = (params.out_trade_no || "").trim();
  const tradeStatus = (params.trade_status || "").trim();
  const pid = (params.pid || "").trim();
  const money = Number(params.money || "0");

  if (!orderNo || !sign) {
    return { ok: false, error: "Missing out_trade_no or sign" };
  }
  if (pid && pid !== epay.pid) {
    return { ok: false, error: "PID mismatch" };
  }
  if (tradeStatus !== "TRADE_SUCCESS") {
    return { ok: false, error: `Ignored non-success status: ${tradeStatus}` };
  }

  const expected = buildEpayMd5Sign(params, epay.key).toLowerCase();
  const a = Buffer.from(sign, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Invalid EPay MD5 signature" };
  }

  const normalizedOrderNo = orderNo.replace(/_(WX|ALI)$/i, "");

  return {
    ok: true,
    orderNo: normalizedOrderNo,
    money: Number.isFinite(money) ? money : undefined,
  };
}

// 【功能】主动向易支付/码支付 api.php?act=order 查询单笔订单是否已支付（防跨境异步回调丢包延迟）
export async function queryEpayOrderPaid(
  orderNo: string
): Promise<{ paid: boolean; money?: number }> {
  const epay = getEpayGatewayConfig();
  if (!epay.apiUrl || !epay.pid || !epay.key) {
    return { paid: false };
  }

  const base = epay.apiUrl
    .replace(/\/+$/, "")
    .replace(/\/submit\.php$/i, "")
    .replace(/\/mapi\.php$/i, "");

  const candidates = epay.enabledChannels.includes("wxpay")
    ? [orderNo, `${orderNo}_WX`]
    : [orderNo];

  for (const outTradeNo of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const qs = new URLSearchParams({
        act: "order",
        pid: epay.pid,
        key: epay.key,
        out_trade_no: outTradeNo,
      });
      const res = await fetch(`${base}/api.php?${qs.toString()}`, {
        method: "GET",
        headers: { "User-Agent": "OrbitcardShop/1.0" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      if (Number(data.code) === 1 && Number(data.status) === 1) {
        const money = Number(data.money ?? "0");
        return {
          paid: true,
          money: Number.isFinite(money) ? money : undefined,
        };
      }
    } catch {
      // Ignore transient network errors during background fallback polling
    } finally {
      clearTimeout(timer);
    }
  }

  return { paid: false };
}

// 【功能】通用 JSON Webhook 回调验签 Hook（默认 fail-closed：未配置 PAYMENT_WEBHOOK_SECRET 时一律拒绝）
export function verifyPaymentWebhookRequest(
  headers: Headers,
  body: Record<string, unknown>
): { ok: boolean; orderNo?: string; error?: string } {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      error: "Invalid webhook signature",
    };
  }

  const token = headers.get("x-webhook-secret")?.trim() || "";
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Invalid webhook signature" };
  }

  const orderNo =
    (typeof body.orderNo === "string" && body.orderNo.trim()) ||
    (typeof body.out_trade_no === "string" && body.out_trade_no.trim()) ||
    undefined;

  if (!orderNo) {
    return { ok: false, error: "Missing orderNo or out_trade_no" };
  }

  return { ok: true, orderNo };
}
