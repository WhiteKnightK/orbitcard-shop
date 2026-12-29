import crypto from "crypto";
import QRCode from "qrcode";
import { isOrbitcardConfigured } from "@/lib/orbitcard";
import {
  findFixedQrCode,
  getEpayGatewayConfig,
} from "@/lib/site-config-store";
import { SubscriptionOrder } from "@/types/subscription";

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
  if (scheme && !/^https?:\/\//i.test(scheme)) {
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
    name: `${params.order.planName} (${params.order.paymentRegion})`,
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

  const origin = (
    epay.siteBaseUrl ||
    requestOrigin ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
  const notifyUrl = `${origin}/api/payment/webhook`;
  const returnUrl = `${origin}/?paidOrderNo=${encodeURIComponent(order.orderNo)}`;

  const base = epay.apiUrl
    .replace(/\/+$/, "")
    .replace(/\/submit\.php$/i, "")
    .replace(/\/mapi\.php$/i, "");
  const endpoint = `${base}/mapi.php`;

  const fields: Record<string, string> = {
    pid: epay.pid,
    type,
    out_trade_no: type === "wxpay" ? `${order.orderNo}_WX` : order.orderNo,
    notify_url: notifyUrl,
    return_url: returnUrl,
    name: `${order.planName} (${order.paymentRegion})`,
    money: order.amountCny.toFixed(2),
    clientip: clientIp || "1.1.1.1",
  };

  const sign = buildEpayMd5Sign(fields, epay.key);
  const body = new URLSearchParams({
    ...fields,
    sign,
    sign_type: "MD5",
  });

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });

  const text = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Unexpected EPay mapi response: ${text.slice(0, 120)}`);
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
    ((qrcodeText && /alipay\.com/i.test(qrcodeText)) ||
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
    const origin = (epay.siteBaseUrl || requestOrigin || "http://localhost:3000").replace(
      /\/+$/,
      ""
    );
    const notifyUrl = `${origin}/api/payment/webhook`;
    const returnUrl = `${origin}/?paidOrderNo=${encodeURIComponent(order.orderNo)}`;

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
