import crypto from "crypto";
import { getServerActivationGuide } from "@/lib/activation-guide";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { formatLocalTime, getDb } from "@/lib/db";
import { fulfillPaidOrder, syncOrderWithUpstream } from "@/lib/fulfillment";
import {
  computeOrderEconomics,
  consumeOrderCredential,
  getStoredOrder,
  setOrderCredential,
  StoredOrder,
} from "@/lib/order-store";
import {
  getEffectiveCatalogPlans,
  getEffectiveFxRate,
} from "@/lib/pricing-store";
import { notifyPaymentReceived } from "@/lib/pushplus";
import {
  getRedeemCode,
  normalizeRedeemCode,
  releaseRedeemCodeForOrder,
} from "@/lib/redeem-store";
import {
  doesResellerOwnRedeemCode,
  inspectResellerCardsStatus,
  ResellerCardLifecycleStage,
} from "@/lib/reseller-store";
import {
  ActivationGuideInfo,
  CaptchaTask,
  OrderStatus,
  RedeemCodeRecord,
  RedeemCodeStatus,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

export interface PublicRedeemCodeInfo {
  code: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  status: RedeemCodeStatus;
  activationGuide: ActivationGuideInfo;
}

export interface WhiteLabelRedeemOrderView {
  orderNo: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  status: OrderStatus;
  subscriptionSucceeded: boolean | null;
  subscriptionCancelled: boolean | null;
  targetEmail?: string;
  failureMessage?: string;
  captcha?: CaptchaTask;
  createdAt: string;
  updatedAt: string;
}

// 【功能】将公开订单结构转换为零价格、零渠道痕迹的白标核销订单视图
export function toWhiteLabelRedeemOrder(
  order: SubscriptionOrder
): WhiteLabelRedeemOrderView {
  return {
    orderNo: order.orderNo,
    serviceCode: order.serviceCode,
    planType: order.planType,
    planName: order.planName,
    paymentRegion: order.paymentRegion,
    seatQuantity: order.seatQuantity,
    status: order.status,
    subscriptionSucceeded: order.subscriptionSucceeded,
    subscriptionCancelled: order.subscriptionCancelled,
    targetEmail: order.targetEmail,
    failureMessage: order.failureMessage,
    captcha: order.captcha,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

const MAX_CREDENTIAL_BYTES = 524_288;

// 【功能】统一校验并解析目标账号一次性充值凭证（全平台 512KB 字节上限、非空结构校验、邮箱提取与超长 ChatGPT Session JSON 裁剪）
export function validateAndParseActivationCredential(
  serviceCode: ServiceCode,
  rawSessionJson: unknown,
  fallbackEmail?: string
):
  | {
      ok: true;
      parsedCredential: string | Record<string, unknown>;
      targetEmail?: string;
    }
  | { ok: false; httpStatus: number; error: string } {
  let targetEmail: string | undefined = fallbackEmail;

  if (serviceCode === "chatgpt" || serviceCode === "google-one") {
    let parsedObj: Record<string, unknown> | null = null;
    if (typeof rawSessionJson === "string") {
      const trimmed = rawSessionJson.trim();
      if (
        !trimmed ||
        Buffer.byteLength(trimmed, "utf8") > MAX_CREDENTIAL_BYTES
      ) {
        return {
          ok: false,
          httpStatus: 400,
          error: "请先粘贴有效的账号充值凭证（内容不能为空且不超过 512KB）",
        };
      }
      try {
        const candidate: unknown = JSON.parse(trimmed);
        if (
          typeof candidate === "object" &&
          candidate !== null &&
          !Array.isArray(candidate)
        ) {
          parsedObj = candidate as Record<string, unknown>;
        }
      } catch {
        return {
          ok: false,
          httpStatus: 400,
          error:
            "凭证不是完整的 JSON 格式（须以 { 开头、以 } 结尾），请全选复制后重试",
        };
      }
    } else if (
      typeof rawSessionJson === "object" &&
      rawSessionJson !== null &&
      !Array.isArray(rawSessionJson)
    ) {
      parsedObj = rawSessionJson as Record<string, unknown>;
    }

    if (!parsedObj || Object.keys(parsedObj).length === 0) {
      return {
        ok: false,
        httpStatus: 400,
        error: "请提供非空且合法的 JSON 对象凭证（请确认已在浏览器登录目标账号）",
      };
    }

    const serialized = JSON.stringify(parsedObj);
    if (Buffer.byteLength(serialized, "utf8") > MAX_CREDENTIAL_BYTES) {
      return {
        ok: false,
        httpStatus: 400,
        error: "账号充值凭证体积超过 512KB 上限",
      };
    }

    const userObj = parsedObj.user as Record<string, unknown> | undefined;
    if (typeof userObj?.email === "string" && userObj.email.trim()) {
      targetEmail = userObj.email.trim();
    } else if (
      typeof parsedObj.email === "string" &&
      parsedObj.email.trim()
    ) {
      targetEmail = parsedObj.email.trim();
    }

    let finalObj: Record<string, unknown> = parsedObj;
    if (serviceCode === "chatgpt" && serialized.length > 60_000) {
      const slimUser = userObj
        ? {
            id: userObj.id,
            name: userObj.name,
            email: userObj.email,
            idp: userObj.idp,
            iat: userObj.iat,
            mfa: userObj.mfa,
          }
        : undefined;
      finalObj = {
        ...(slimUser ? { user: slimUser } : {}),
        ...(parsedObj.expires ? { expires: parsedObj.expires } : {}),
        ...(parsedObj.accessToken
          ? { accessToken: parsedObj.accessToken }
          : {}),
        ...(parsedObj.authProvider
          ? { authProvider: parsedObj.authProvider }
          : {}),
        ...(parsedObj.account ? { account: parsedObj.account } : {}),
      };
    }

    return {
      ok: true,
      parsedCredential: finalObj,
      targetEmail,
    };
  }

  if (typeof rawSessionJson !== "string") {
    return {
      ok: false,
      httpStatus: 400,
      error: "请粘贴有效的目标账号 Cookie 凭证文本",
    };
  }
  const trimmedStr = rawSessionJson.trim();
  if (
    !trimmedStr ||
    trimmedStr === "{}" ||
    Buffer.byteLength(trimmedStr, "utf8") > MAX_CREDENTIAL_BYTES
  ) {
    return {
      ok: false,
      httpStatus: 400,
      error: "请先粘贴有效的账号充值凭证（内容不能为空且不超过 512KB）",
    };
  }

  return {
    ok: true,
    parsedCredential: trimmedStr,
    targetEmail,
  };
}

// 【功能】校验兑换卡密状态并返回无拿货价、无上游品牌露出的公开白标套餐信息
export function lookupPublicRedeemCode(input: {
  rawCode: string;
  resellerId?: number;
  visitorId?: string;
  analyticsPath?: string;
}):
  | {
      ok: true;
      record: RedeemCodeRecord;
      codeInfo: PublicRedeemCodeInfo;
    }
  | {
      ok: false;
      httpStatus: number;
      error: string;
      status?: RedeemCodeStatus;
    } {
  const normalized = normalizeRedeemCode(input.rawCode);
  if (!normalized) {
    return {
      ok: false,
      httpStatus: 400,
      error: "Redeem code is required",
    };
  }

  if (
    typeof input.resellerId === "number" &&
    !doesResellerOwnRedeemCode(input.resellerId, normalized)
  ) {
    return {
      ok: false,
      httpStatus: 403,
      error: "Card does not belong to your reseller account",
    };
  }

  const record = getRedeemCode(normalized);
  if (!record) {
    return {
      ok: false,
      httpStatus: 404,
      error: "卡密不存在，请核对后重试",
    };
  }

  if (input.visitorId) {
    recordAnalyticsEvent({
      visitorId: input.visitorId,
      eventType: "redeem_lookup",
      serviceCode: record.serviceCode,
      planType: record.planType,
      planName: record.planName,
      paymentRegion: record.paymentRegion,
      amountCny: record.priceCny,
      paymentMethod: "redeem_code",
      path: input.analyticsPath || "/",
    });
  }

  if (record.status === "used") {
    return {
      ok: false,
      httpStatus: 409,
      error: "该卡密已被核销使用",
      status: record.status,
    };
  }

  if (record.status === "disabled") {
    return {
      ok: false,
      httpStatus: 410,
      error: "该卡密已被作废，请联系售后处理",
      status: record.status,
    };
  }

  return {
    ok: true,
    record,
    codeInfo: {
      code: record.code,
      serviceCode: record.serviceCode,
      planType: record.planType,
      planName: record.planName,
      paymentRegion: record.paymentRegion,
      seatQuantity: record.seatQuantity,
      status: record.status,
      activationGuide: getServerActivationGuide(record.serviceCode),
    },
  };
}

// 【功能】在单个 IMMEDIATE SQLite 事务中原子锁定卡密并创建已核销待履约订单（杜绝并发孤儿 pending_payment 订单）
function claimCardAndInsertRedeemOrderAtomic(params: {
  record: RedeemCodeRecord;
  resolvedRegion: string;
  estimatedUsd: number;
  targetEmail?: string;
}): StoredOrder | null {
  const db = getDb();
  const now = formatLocalTime();
  const suffix = crypto.randomBytes(6).toString("hex").toUpperCase();
  const orderNo = `OP-${Date.now().toString().slice(-6)}-${suffix}`;
  const fxRate = getEffectiveFxRate();
  const { costCny, profitCny } = computeOrderEconomics({
    amountCny: params.record.priceCny,
    estimatedUsd: params.estimatedUsd,
    fxRate,
  });

  const createCardIdempotencyKey = `crd_${orderNo}_${crypto
    .randomBytes(6)
    .toString("hex")}`;
  const rechargeIdempotencyKey = `rcg_${orderNo}_${crypto
    .randomBytes(6)
    .toString("hex")}`;
  const subscriptionIdempotencyKey = `sub_${orderNo}_${crypto
    .randomBytes(6)
    .toString("hex")}`;

  const tx = db.transaction(() => {
    const claimRes = db
      .prepare(
        `UPDATE redeem_codes
         SET status = 'used', order_no = ?, used_at = ?, updated_at = ?
         WHERE code = ? AND status = 'unused'`
      )
      .run(orderNo, now, now, params.record.code);

    if (claimRes.changes !== 1) {
      return false;
    }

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
        NULL, @seat_quantity, @amount_cny, 'redeem_code', @redeem_code,
        'awaiting_credential', NULL, NULL, @target_email,
        NULL, @estimated_usd, NULL, NULL, NULL,
        @fx_rate, @cost_cny, @profit_cny, NULL, NULL,
        @create_card_idempotency_key, NULL, NULL,
        @recharge_idempotency_key, @subscription_idempotency_key, NULL,
        @created_at, @updated_at
      )`
    ).run({
      order_no: orderNo,
      service_code: params.record.serviceCode,
      plan_type: params.record.planType,
      plan_name: params.record.planName,
      payment_region: params.resolvedRegion,
      seat_quantity: params.record.seatQuantity ?? null,
      amount_cny: params.record.priceCny,
      redeem_code: params.record.code,
      target_email: params.targetEmail ?? null,
      estimated_usd: params.estimatedUsd,
      fx_rate: fxRate,
      cost_cny: costCny,
      profit_cny: profitCny,
      create_card_idempotency_key: createCardIdempotencyKey,
      recharge_idempotency_key: rechargeIdempotencyKey,
      subscription_idempotency_key: subscriptionIdempotencyKey,
      created_at: now,
      updated_at: now,
    });

    return true;
  });

  const claimed = tx.immediate();
  if (!claimed) {
    return null;
  }
  return getStoredOrder(orderNo);
}

// 【功能】统一执行卡密归属校验、凭证内存暂存、原子核销建单与自动直充履约
export async function submitRedeemCodeAndFulfill(input: {
  rawCode: string;
  rawSessionJson: unknown;
  paymentRegion?: string;
  resellerId?: number;
  visitorId?: string;
  analyticsPath?: string;
}): Promise<
  | {
      ok: true;
      order: SubscriptionOrder;
      whiteLabelOrder: WhiteLabelRedeemOrderView;
      mode: "live" | "demo";
    }
  | {
      ok: false;
      httpStatus: number;
      error: string;
    }
> {
  const normalizedCode = normalizeRedeemCode(input.rawCode);
  if (!normalizedCode) {
    return {
      ok: false,
      httpStatus: 400,
      error: "请输入有效的兑换卡密",
    };
  }

  if (
    typeof input.resellerId === "number" &&
    !doesResellerOwnRedeemCode(input.resellerId, normalizedCode)
  ) {
    return {
      ok: false,
      httpStatus: 403,
      error: "Card does not belong to your reseller account",
    };
  }

  const record = getRedeemCode(normalizedCode);
  if (!record) {
    return {
      ok: false,
      httpStatus: 404,
      error: "卡密不存在，请检查是否输入有误",
    };
  }
  if (record.status === "used") {
    return {
      ok: false,
      httpStatus: 409,
      error: "该卡密已被使用，无法重复兑换",
    };
  }
  if (record.status === "disabled") {
    return {
      ok: false,
      httpStatus: 410,
      error: "该卡密已作废，请联系售后处理",
    };
  }

  const credCheck = validateAndParseActivationCredential(
    record.serviceCode,
    input.rawSessionJson
  );
  if (!credCheck.ok) {
    return credCheck;
  }

  const resolvedRegion =
    record.paymentRegion === "ANY"
      ? (typeof input.paymentRegion === "string" && input.paymentRegion.trim()
          ? input.paymentRegion
          : "US"
        )
          .trim()
          .toUpperCase()
      : record.paymentRegion.toUpperCase();

  const localPlan = getEffectiveCatalogPlans().find(
    (p) => p.type === record.planType
  );
  const localRegion = localPlan?.regions.find(
    (r) => r.code.toUpperCase() === resolvedRegion
  );

  const seats = record.seatQuantity;
  const fxRate = getEffectiveFxRate();
  const unitUsd =
    localRegion?.refUsd ?? Number((record.priceCny / fxRate).toFixed(2));
  const estimatedUsd = seats
    ? Number((unitUsd * seats).toFixed(2))
    : Number(unitUsd.toFixed(2));

  const storedOrder = claimCardAndInsertRedeemOrderAtomic({
    record,
    resolvedRegion,
    estimatedUsd,
    targetEmail: credCheck.targetEmail,
  });

  if (!storedOrder) {
    return {
      ok: false,
      httpStatus: 409,
      error: "卡密刚刚已被其他请求核销，请勿重复提交",
    };
  }

  setOrderCredential(storedOrder.orderNo, credCheck.parsedCredential);

  recordAnalyticsEvent({
    visitorId: input.visitorId || "anonymous",
    eventType: "order_paid",
    serviceCode: storedOrder.serviceCode,
    planType: storedOrder.planType,
    planName: storedOrder.planName,
    paymentRegion: storedOrder.paymentRegion,
    amountCny: storedOrder.amountCny,
    paymentMethod: "redeem_code",
    path: input.analyticsPath || "/",
  });
  notifyPaymentReceived({
    orderNo: storedOrder.orderNo,
    planName: storedOrder.planName,
    paymentRegion: storedOrder.paymentRegion,
    amountCny: storedOrder.amountCny,
    paymentMethod: "redeem_code",
    redeemCode: storedOrder.redeemCode,
    targetEmail: storedOrder.targetEmail,
  });

  try {
    const result = await fulfillPaidOrder(storedOrder.orderNo);
    return {
      ok: true,
      order: result.order,
      whiteLabelOrder: toWhiteLabelRedeemOrder(result.order),
      mode: result.mode,
    };
  } catch {
    consumeOrderCredential(storedOrder.orderNo);
    releaseRedeemCodeForOrder(record.code, storedOrder.orderNo);
    return {
      ok: false,
      httpStatus: 500,
      error: "Redeem fulfillment failed",
    };
  }
}

// 【功能】供已鉴权分销商按 order_no 或 code 轮询名下卡密的实时核销进度、人机验证链接与失败退卡状态
export async function pollResellerRedeemOrder(
  resellerId: number,
  input: {
    orderNo?: string;
    code?: string;
    force?: boolean;
  }
): Promise<
  | {
      ok: true;
      order: WhiteLabelRedeemOrderView | null;
      cardStage: ResellerCardLifecycleStage;
    }
  | {
      ok: false;
      httpStatus: number;
      error: string;
    }
> {
  const rawOrderNo = (input.orderNo || "").trim().toUpperCase();
  const normalizedCode = input.code ? normalizeRedeemCode(input.code) : "";

  if (!rawOrderNo && !normalizedCode) {
    return {
      ok: false,
      httpStatus: 400,
      error: "order_no or code is required",
    };
  }

  let targetCardCode = normalizedCode;
  let targetOrderNo = rawOrderNo;

  if (targetOrderNo) {
    if (!/^OP-[A-Z0-9-]{6,40}$/i.test(targetOrderNo)) {
      return {
        ok: false,
        httpStatus: 404,
        error: "Order not found",
      };
    }
    const stored = getStoredOrder(targetOrderNo);
    if (
      !stored ||
      stored.paymentMethod !== "redeem_code" ||
      !stored.redeemCode
    ) {
      return {
        ok: false,
        httpStatus: 403,
        error: "Card does not belong to your reseller account",
      };
    }
    const boundCode = normalizeRedeemCode(stored.redeemCode);
    if (!doesResellerOwnRedeemCode(resellerId, boundCode)) {
      return {
        ok: false,
        httpStatus: 403,
        error: "Card does not belong to your reseller account",
      };
    }
    if (targetCardCode && targetCardCode !== boundCode) {
      return {
        ok: false,
        httpStatus: 400,
        error: "order_no does not match the provided code",
      };
    }
    targetCardCode = boundCode;
  } else {
    if (!doesResellerOwnRedeemCode(resellerId, targetCardCode)) {
      return {
        ok: false,
        httpStatus: 403,
        error: "Card does not belong to your reseller account",
      };
    }
    const cardRecord = getRedeemCode(targetCardCode);
    if (!cardRecord) {
      return {
        ok: false,
        httpStatus: 404,
        error: "Card not found",
      };
    }
    if (cardRecord.orderNo) {
      targetOrderNo = cardRecord.orderNo;
    } else {
      const db = getDb();
      const latestRow = db
        .prepare(
          "SELECT order_no FROM orders WHERE redeem_code = ? ORDER BY rowid DESC LIMIT 1"
        )
        .get(targetCardCode) as { order_no: string } | undefined;
      if (latestRow?.order_no) {
        targetOrderNo = latestRow.order_no;
      }
    }
  }

  if (!targetOrderNo) {
    const stageItem = inspectResellerCardsStatus(resellerId, [targetCardCode])[0];
    return {
      ok: true,
      order: null,
      cardStage: stageItem?.stage ?? "unused_fresh",
    };
  }

  const synced = await syncOrderWithUpstream(targetOrderNo, Boolean(input.force));
  const stageItem = inspectResellerCardsStatus(resellerId, [targetCardCode])[0];

  return {
    ok: true,
    order: synced ? toWhiteLabelRedeemOrder(synced) : null,
    cardStage:
      stageItem?.stage ??
      (synced?.status === "succeeded" ? "redeemed_succeeded" : "processing"),
  };
}
