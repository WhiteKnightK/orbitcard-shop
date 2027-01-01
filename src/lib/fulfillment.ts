import crypto from "crypto";
import {
  createCard,
  createSubscription,
  getCardDetail,
  getCardList,
  getProductCode,
  getSubscription,
  isOrbitcardConfigured,
  rechargeCard,
  refundCard,
} from "@/lib/orbitcard";
import {
  claimOrderPaymentTransition,
  consumeOrderCredential,
  countActiveUpstreamOrders,
  getDedicatedUsedCardIds,
  getInFlightOrdersSet,
  getLockedCardsSet,
  getStoredOrder,
  peekOrderCredential,
  StoredOrder,
  toPublicOrder,
  updateStoredOrder,
} from "@/lib/order-store";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import { queryCryptoOrderPaid } from "@/lib/crypto-pay";
import { queryEpayOrderPaid } from "@/lib/payment-hook";
import { releaseRedeemCodeForOrder } from "@/lib/redeem-store";
import {
  RESELLER_TOPUP_PLAN_TYPE,
  settleResellerTopupOrder,
} from "@/lib/reseller-store";
import { notifyOrderFailure, notifyPaymentReceived } from "@/lib/pushplus";
import { CaptchaTask, SubscriptionOrder } from "@/types/subscription";

const MAX_UPSTREAM_CONCURRENCY = 5;
const POLL_THROTTLE_MS = 4_500;
const DEFAULT_MAX_AUTO_CARDS = 50;
const MAX_CARD_ROTATIONS = 2;
const CARD_COOLDOWN_MS = 30 * 60 * 1000;
const DEFAULT_CARD_KEEP_USD = 2;

// 【功能】判断套餐是否强制要求“一卡一付”专属新卡（Pro 全系严禁复用老卡）
function isDedicatedFreshCardPlan(planType: string): boolean {
  return /^gpt-pro-/i.test(planType.trim());
}

const globalCardCreateState = globalThis as unknown as {
  __orbitCreatingCard?: boolean;
  __orbitServiceCooldownCards?: Map<string, number>;
  __orbitOrderFailedBins?: Map<string, Set<string>>;
  __orbitSyncPollsInFlight?: Set<string>;
};

// 【功能】获取正在执行上游状态轮询的订单并发锁集合
function getSyncPollsInFlightSet(): Set<string> {
  if (!globalCardCreateState.__orbitSyncPollsInFlight) {
    globalCardCreateState.__orbitSyncPollsInFlight = new Set();
  }
  return globalCardCreateState.__orbitSyncPollsInFlight;
}

// 【功能】获取单笔订单在异步换卡过程中已尝试失败过的卡段集合（确保每次换卡跨不同 BIN）
function getOrderFailedBins(orderNo: string): Set<string> {
  if (!globalCardCreateState.__orbitOrderFailedBins) {
    globalCardCreateState.__orbitOrderFailedBins = new Map();
  }
  const map = globalCardCreateState.__orbitOrderFailedBins;
  if (map.size > 500) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  let set = map.get(orderNo);
  if (!set) {
    set = new Set<string>();
    map.set(orderNo, set);
  }
  return set;
}

// 【功能】获取按服务平台隔离的支付卡冷却表（如 Grok 失败不影响该卡继续充 ChatGPT 或 Gemini）
function getCooldownCardsMap(): Map<string, number> {
  if (!globalCardCreateState.__orbitServiceCooldownCards) {
    globalCardCreateState.__orbitServiceCooldownCards = new Map();
  }
  return globalCardCreateState.__orbitServiceCooldownCards;
}

// 【功能】判断卡片在指定服务平台下是否处于失败冷却期
function isCardCoolingDown(serviceCode: string, cardId: number): boolean {
  const map = getCooldownCardsMap();
  const key = `${serviceCode}:${cardId}`;
  const until = map.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    map.delete(key);
    return false;
  }
  return true;
}

// 【功能】将卡片在指定服务平台下标记进入 30 分钟冷却期（不影响其他平台复用）
function markCardCooldown(serviceCode: string, cardId: number): void {
  getCooldownCardsMap().set(
    `${serviceCode}:${cardId}`,
    Date.now() + CARD_COOLDOWN_MS
  );
}

// 【功能】判断上游报错是否明显属于用户凭证或目标账号问题（此类错误换卡无效）
function isCredentialOrAccountError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("session") ||
    lower.includes("cookie") ||
    lower.includes("token") ||
    lower.includes("credential") ||
    lower.includes("login") ||
    lower.includes("unauthorized") ||
    lower.includes("already subscribed") ||
    lower.includes("invalid json") ||
    message.includes("凭证") ||
    message.includes("登录态") ||
    message.includes("已过期") ||
    message.includes("已有订阅")
  );
}

// 【功能】判断产品码当前是否具备可开卡库存
function hasAvailableInventory(
  remaining: number | string | null | undefined,
  mode: string | undefined
): boolean {
  if (String(mode || "").toLowerCase() === "unlimited") return true;
  if (remaining === null || remaining === undefined || remaining === "") {
    return true;
  }
  const n = Number(remaining);
  return Number.isFinite(n) ? n > 0 : true;
}

// 【功能】申请一张全新虚拟支付卡并直接充入所需金额（支持按重试轮次隔离幂等键与自动切换卡段）
async function autoCreateAvailableCard(
  order: StoredOrder,
  activeCardCount: number,
  attemptIndex = 0,
  excludeProductCodes: Set<string> = new Set()
): Promise<{
  cardId: number;
  balanceUsd: number;
  minRetainedUsd: number;
  productCode: string;
}> {
  const autoCreateEnabled = process.env.ORBITCARD_AUTO_CREATE_CARD !== "false";
  if (!autoCreateEnabled) {
    throw new Error("No available ACTIVE payment card in card pool");
  }

  const maxCards = Math.max(
    10,
    Number(
      process.env.ORBITCARD_AUTO_CREATE_MAX_CARDS ||
        String(DEFAULT_MAX_AUTO_CARDS)
    )
  );
  if (activeCardCount >= maxCards) {
    throw new Error(
      `Card pool reached auto-create limit (${maxCards}) and all cards are busy; please retry shortly`
    );
  }

  for (let waitTurn = 0; waitTurn < 8; waitTurn++) {
    if (!globalCardCreateState.__orbitCreatingCard) break;
    await sleep(1_500);
  }
  if (globalCardCreateState.__orbitCreatingCard) {
    throw new Error("Another card creation is already in progress; please retry shortly");
  }

  globalCardCreateState.__orbitCreatingCard = true;
  try {
    let baseIdempotencyKey = order.createCardIdempotencyKey;
    if (!baseIdempotencyKey) {
      baseIdempotencyKey = `crd_${order.orderNo}_${crypto.randomBytes(6).toString("hex")}`;
      updateStoredOrder(order.orderNo, {
        createCardIdempotencyKey: baseIdempotencyKey,
      });
    }
    const idempotencyKey =
      attemptIndex === 0
        ? baseIdempotencyKey
        : `${baseIdempotencyKey}_r${attemptIndex}`;

    let productCode =
      attemptIndex === 0 ? order.createCardProductCode : undefined;
    let amountStr =
      attemptIndex === 0 ? order.createCardInitialAmount : undefined;

    if (!productCode || !amountStr) {
      const prodRes = await getProductCode();
      if (prodRes.httpStatus !== 200 || prodRes.envelope.code !== 0) {
        throw new Error(
          prodRes.envelope.msg || "Failed to fetch Orbitcard card product codes"
        );
      }

      const list = prodRes.envelope.data?.list ?? [];
      const pinnedCode = process.env.ORBITCARD_AUTO_CREATE_PRODUCT_CODE?.trim();
      const availableList = list
        .filter((p) =>
          Boolean(p.product_code) &&
          hasAvailableInventory(
            p.remaining_open_card_num,
            p.open_card_inventory_mode
          )
        )
        .sort((a, b) => {
          const minDiff =
            parseBalance(a.min_initial_amount) -
            parseBalance(b.min_initial_amount);
          if (minDiff !== 0) return minDiff;
          return (
            parseBalance(b.remaining_open_card_num ?? 0) -
            parseBalance(a.remaining_open_card_num ?? 0)
          );
        });

      const chosen =
        pinnedCode && !excludeProductCodes.has(pinnedCode)
          ? availableList.find((p) => p.product_code === pinnedCode)
          : availableList.find(
              (p) => p.product_code && !excludeProductCodes.has(p.product_code)
            ) ?? availableList[0];

      if (!chosen || !chosen.product_code) {
        throw new Error(
          pinnedCode
            ? `Configured product_code "${pinnedCode}" is unavailable`
            : "No available virtual card product code for auto-creation"
        );
      }

      const fxBuffer = Math.max(1, Number(process.env.ORBITCARD_FX_BUFFER || "1.05"));
      const minInitial = parseBalance(chosen.min_initial_amount);
      const minRetained = parseBalance(chosen.min_retained_balance);
      const neededForOrder =
        order.estimatedUsd > 0
          ? Math.ceil((order.estimatedUsd * fxBuffer + minRetained) * 100) / 100
          : 0;
      const initialUsd = Math.max(minInitial, neededForOrder, 1);

      productCode = chosen.product_code;
      amountStr = initialUsd.toFixed(2);
      if (attemptIndex === 0) {
        updateStoredOrder(order.orderNo, {
          createCardProductCode: productCode,
          createCardInitialAmount: amountStr,
        });
      }
    }

    const locked = getLockedCardsSet();
    for (let pollAttempt = 0; pollAttempt < 6; pollAttempt++) {
      const res = await createCard(
        { product_code: productCode, amount: amountStr, quantity: 1 },
        idempotencyKey
      );
      if (res.httpStatus !== 200 || res.envelope.code !== 0) {
        throw new Error(
          `Auto card creation failed (${res.envelope.code}): ${res.envelope.msg || "unknown error"}`
        );
      }

      const data = res.envelope.data;
      const st = String(data?.status || "").toLowerCase();
      const completed = data?.completed === true;
      const cardId = Number(data?.card_id ?? 0);

      if (st === "success" && completed && Number.isInteger(cardId) && cardId > 0) {
        locked.add(cardId);
        try {
          const fresh = await getCardDetail(cardId);
          if (
            fresh.httpStatus === 200 &&
            fresh.envelope.code === 0 &&
            fresh.envelope.data
          ) {
            return {
              cardId,
              balanceUsd: parseBalance(
                fresh.envelope.data.available_amount ??
                  fresh.envelope.data.available_balance ??
                  fresh.envelope.data.balance
              ),
              minRetainedUsd: parseBalance(
                fresh.envelope.data.min_retained_balance
              ),
              productCode,
            };
          }
        } catch {}
        return {
          cardId,
          balanceUsd: parseBalance(amountStr),
          minRetainedUsd: 0,
          productCode,
        };
      }

      if (st === "failed" || st === "refunded") {
        throw new Error(`Auto card creation ended with terminal status: ${st}`);
      }

      const retrySec = Number(data?.retry_after_seconds ?? 5);
      const waitMs = Math.min(10, Math.max(3, Number.isFinite(retrySec) ? retrySec : 5)) * 1000;
      await sleep(waitMs);
    }

    throw new Error("Auto card creation is still pending confirmation; please retry shortly");
  } finally {
    globalCardCreateState.__orbitCreatingCard = false;
  }
}

// 【功能】解析上游卡片对象中的数字余额
function parseBalance(val: string | number | undefined): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

// 【功能】等待指定毫秒数
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 【功能】获取支付卡（Pro 套餐或老卡失败重试时强制开新卡；Plus/GO 首轮优先复用老卡）
async function acquireAvailableCard(
  order: StoredOrder,
  excludeCardIds: Set<number> = new Set(),
  options?: {
    forceFreshCard?: boolean;
    attemptIndex?: number;
    excludeProductCodes?: Set<string>;
  }
): Promise<{
  cardId: number;
  balanceUsd: number;
  minRetainedUsd: number;
  productCode?: string;
  isFreshCard: boolean;
}> {
  const forceFresh = Boolean(options?.forceFreshCard);
  const attemptIndex = options?.attemptIndex ?? 0;
  const excludeProductCodes = options?.excludeProductCodes ?? new Set<string>();
  const locked = getLockedCardsSet();
  const dedicatedUsed = getDedicatedUsedCardIds();

  if (!forceFresh) {
    const preferredRaw = process.env.ORBITCARD_PREFERRED_CARD_ID?.trim();
    if (preferredRaw && /^\d+$/.test(preferredRaw)) {
      const preferredId = Number(preferredRaw);
      if (
        !locked.has(preferredId) &&
        !excludeCardIds.has(preferredId) &&
        !dedicatedUsed.has(preferredId) &&
        !isCardCoolingDown(order.serviceCode, preferredId)
      ) {
        const detail = await getCardDetail(preferredId);
        const prefCode = (
          detail.envelope.data as { product_code?: string } | undefined
        )?.product_code;
        if (
          detail.httpStatus === 200 &&
          detail.envelope.code === 0 &&
          detail.envelope.data &&
          String(detail.envelope.data.status || "").toUpperCase() === "ACTIVE" &&
          (!prefCode || !excludeProductCodes.has(prefCode))
        ) {
          locked.add(preferredId);
          return {
            cardId: preferredId,
            balanceUsd: parseBalance(
              detail.envelope.data.available_amount ??
                detail.envelope.data.available_balance ??
                detail.envelope.data.balance
            ),
            minRetainedUsd: parseBalance(
              detail.envelope.data.min_retained_balance
            ),
            productCode: prefCode,
            isFreshCard: false,
          };
        }
      }
    }
  }

  const listRes = await getCardList({ page: 1, page_size: 50, status: "ACTIVE" });
  if (listRes.httpStatus !== 200 || listRes.envelope.code !== 0) {
    throw new Error(
      listRes.envelope.msg || "Failed to fetch Orbitcard payment card list"
    );
  }

  const allActiveCards = (listRes.envelope.data?.list ?? [])
    .map((c) => ({
      cardId: Number(c.card_id ?? c.id ?? 0),
      status: String(c.status || "").toUpperCase(),
      productCode: typeof c.product_code === "string" ? c.product_code : undefined,
      balanceUsd: parseBalance(
        c.available_amount ?? c.available_balance ?? c.balance
      ),
      minRetainedUsd: parseBalance(c.min_retained_balance),
    }))
    .filter((c) => c.cardId > 0 && c.status === "ACTIVE");

  if (forceFresh) {
    const created = await autoCreateAvailableCard(
      order,
      allActiveCards.length,
      attemptIndex,
      excludeProductCodes
    );
    return { ...created, isFreshCard: true };
  }

  const cards = allActiveCards
    .filter(
      (c) =>
        !locked.has(c.cardId) &&
        !excludeCardIds.has(c.cardId) &&
        !dedicatedUsed.has(c.cardId) &&
        !isCardCoolingDown(order.serviceCode, c.cardId) &&
        (!c.productCode || !excludeProductCodes.has(c.productCode))
    )
    .sort((a, b) => b.balanceUsd - a.balanceUsd);

  if (cards.length === 0) {
    const created = await autoCreateAvailableCard(
      order,
      allActiveCards.length,
      attemptIndex,
      excludeProductCodes
    );
    return { ...created, isFreshCard: true };
  }

  const chosen = cards[0];
  locked.add(chosen.cardId);

  try {
    const fresh = await getCardDetail(chosen.cardId);
    if (fresh.httpStatus === 200 && fresh.envelope.code === 0 && fresh.envelope.data) {
      return {
        cardId: chosen.cardId,
        balanceUsd: parseBalance(
          fresh.envelope.data.available_amount ??
            fresh.envelope.data.available_balance ??
            fresh.envelope.data.balance
        ),
        minRetainedUsd: parseBalance(
          fresh.envelope.data.min_retained_balance ?? chosen.minRetainedUsd
        ),
        productCode: chosen.productCode,
        isFreshCard: false,
      };
    }
  } catch {}
  return {
    cardId: chosen.cardId,
    balanceUsd: chosen.balanceUsd,
    minRetainedUsd: chosen.minRetainedUsd,
    productCode: chosen.productCode,
    isFreshCard: false,
  };
}

// 【功能】按需给目标支付卡补齐差额（含最低补款额 $1/$5 自适应兜底，返回实际补款金额便于换卡退回）
async function ensureCardBalance(
  cardId: number,
  currentBalanceUsd: number,
  requiredUsd: number,
  rechargeIdempotencyKey: string,
  minRetainedUsd = 0
): Promise<number> {
  const fxBuffer = Math.max(1, Number(process.env.ORBITCARD_FX_BUFFER || "1.05"));
  const safeRetained = Number.isFinite(minRetainedUsd) && minRetainedUsd > 0 ? minRetainedUsd : 0;
  const targetUsd = Math.ceil((requiredUsd * fxBuffer + safeRetained) * 100) / 100;
  const rawDelta = Math.ceil((targetUsd - currentBalanceUsd) * 100) / 100;
  if (rawDelta <= 0) return 0;

  let effectiveDelta = Math.max(1, rawDelta);
  let keyToUse = rechargeIdempotencyKey;

  for (let attempt = 0; attempt < 4; attempt++) {
    const amountStr = effectiveDelta.toFixed(2);
    const res = await rechargeCard(cardId, amountStr, keyToUse);
    if (res.envelope.code === 50009 && effectiveDelta < 10) {
      effectiveDelta = effectiveDelta < 5 ? Math.max(5, rawDelta) : Math.max(10, rawDelta);
      keyToUse = `${rechargeIdempotencyKey}_m${Math.round(effectiveDelta)}`;
      continue;
    }
    if (res.httpStatus !== 200 || res.envelope.code !== 0) {
      throw new Error(
        `Card recharge failed (${res.envelope.code}): ${res.envelope.msg || "unknown error"}`
      );
    }

    const st = String(res.envelope.data?.status || "").toLowerCase();
    if (st === "success" || st === "succeeded" || st === "completed") {
      return effectiveDelta;
    }
    if (st === "failed" || st === "refunded") {
      throw new Error("Upstream card recharge ended in failed status");
    }
    await sleep(3_000);
  }

  throw new Error("Card recharge is still pending confirmation, please retry shortly");
}

// 【功能】保留卡内设定保底金额（默认 $2）并将多余可退余额全部提回主钱包，全程保留卡片绝不删卡
async function sweepExcessCardBalanceToWallet(
  cardId: number,
  idempotencyTag: string
): Promise<void> {
  try {
    const detail = await getCardDetail(cardId);
    if (
      detail.httpStatus !== 200 ||
      detail.envelope.code !== 0 ||
      !detail.envelope.data
    ) {
      return;
    }
    const avail = parseBalance(
      detail.envelope.data.available_amount ??
        detail.envelope.data.available_balance ??
        detail.envelope.data.balance
    );
    const minRet = parseBalance(detail.envelope.data.min_retained_balance);
    const configuredKeep = Number(
      process.env.ORBITCARD_CARD_KEEP_USD ?? String(DEFAULT_CARD_KEEP_USD)
    );
    const safeKeep =
      Number.isFinite(configuredKeep) && configuredKeep >= 0
        ? Math.max(minRet, configuredKeep)
        : Math.max(minRet, DEFAULT_CARD_KEEP_USD);
    const withdrawable = Math.floor(Math.max(0, avail - safeKeep) * 100) / 100;
    if (withdrawable >= 0.5) {
      await refundCard(
        cardId,
        withdrawable.toFixed(2),
        `rfd_${idempotencyTag}_c${cardId}`
      );
    }
  } catch {}
}

// 【功能】在当前服务平台下冷却失败卡片并提回超出保底额度的余额（保留卡片供其他平台继续复用）
async function cooldownAndSweepFailedCard(
  serviceCode: string,
  cardId: number,
  orderNo: string,
  attemptIndex: number
): Promise<void> {
  markCardCooldown(serviceCode, cardId);
  await sweepExcessCardBalanceToWallet(
    cardId,
    `${orderNo}_a${attemptIndex}`
  );
}

// 【功能】支付完成后触发真实 Orbitcard 自动选卡补款与订阅下单（支持异步拒付后强制换新卡重提）
export async function fulfillPaidOrder(
  orderNo: string,
  options?: {
    forceFreshFirst?: boolean;
    excludeCardId?: number;
    callerHoldsInFlightLock?: boolean;
  }
): Promise<{ order: SubscriptionOrder; mode: "live" | "demo" }> {
  const preCheck = getStoredOrder(orderNo);
  if (!preCheck) {
    throw new Error("Order not found");
  }

  const inFlight = getInFlightOrdersSet();
  const callerHoldsLock = Boolean(options?.callerHoldsInFlightLock);
  if (!callerHoldsLock) {
    if (inFlight.has(orderNo)) {
      return {
        order: toPublicOrder(preCheck),
        mode: isOrbitcardConfigured() ? "live" : "demo",
      };
    }
    inFlight.add(orderNo);
  }
  try {
    const existing = getStoredOrder(orderNo);
    if (!existing) {
      throw new Error("Order not found");
    }

    if (
      existing.status !== "pending_payment" &&
      existing.status !== "cancelled" &&
      existing.status !== "awaiting_credential" &&
      existing.status !== "queued"
    ) {
      return {
        order: toPublicOrder(existing),
        mode: isOrbitcardConfigured() ? "live" : "demo",
      };
    }

    if (existing.planType === RESELLER_TOPUP_PLAN_TYPE) {
      const settled = settleResellerTopupOrder(orderNo);
      return {
        order: settled,
        mode: isOrbitcardConfigured() ? "live" : "demo",
      };
    }

    const credential = peekOrderCredential(orderNo);
    if (!credential) {
      if (existing.paymentMethod === "direct") {
        const waiting = updateStoredOrder(orderNo, {
          status: "awaiting_credential",
          failureMessage: undefined,
        })!;
        return {
          order: toPublicOrder(waiting),
          mode: isOrbitcardConfigured() ? "live" : "demo",
        };
      }

      let failMsg = "账号凭证已过期（超过 30 分钟未支付），请重新下单提交";
      if (existing.paymentMethod === "redeem_code" && existing.redeemCode) {
        const released = releaseRedeemCodeForOrder(existing.redeemCode, orderNo);
        if (released) {
          failMsg = `${failMsg}；卡密已自动退回，可重新兑换`;
        }
      }
      const failed = updateStoredOrder(orderNo, {
        status: "failed",
        subscriptionSucceeded: false,
        failureMessage: failMsg,
      })!;
      return {
        order: toPublicOrder(failed),
        mode: isOrbitcardConfigured() ? "live" : "demo",
      };
    }

    if (!isOrbitcardConfigured()) {
      const updated = updateStoredOrder(orderNo, { status: "processing" })!;
      setTimeout(() => {
        const cur = getStoredOrder(orderNo);
        if (cur && cur.status === "processing") {
          updateStoredOrder(orderNo, {
            status: "awaiting_captcha",
            captcha: {
              id: `cap_${orderNo.slice(-4)}`,
              status: "pending",
              url: "https://chatgpt.com",
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
            },
          });
        }
      }, 1500);
      return { order: toPublicOrder(updated), mode: "demo" };
    }

    if (countActiveUpstreamOrders() >= MAX_UPSTREAM_CONCURRENCY) {
      const queued = updateStoredOrder(orderNo, {
        status: "queued",
        failureMessage: "当前排队人数较多（上限 5 并发），请稍候刷新重试",
      })!;
      return { order: toPublicOrder(queued), mode: "live" };
    }

    const triedCardIds = new Set<number>();
    if (options?.excludeCardId) {
      triedCardIds.add(options.excludeCardId);
    }
    const failedProductCodes = new Set<string>(getOrderFailedBins(orderNo));
    const dedicatedFreshOnly = isDedicatedFreshCardPlan(existing.planType);
    let lastErrorMsg = "支付通道异常，请联系平台在线客服处理";
    updateStoredOrder(orderNo, { status: "processing", failureMessage: undefined });

    for (let attempt = 0; attempt <= MAX_CARD_ROTATIONS; attempt++) {
      let acquiredCardId: number | null = null;
      let acquiredProductCode: string | undefined;

      try {
        const forceFreshCard = dedicatedFreshOnly;
        const {
          cardId,
          balanceUsd,
          minRetainedUsd,
          productCode,
        } = await acquireAvailableCard(existing, triedCardIds, {
          forceFreshCard,
          attemptIndex: attempt,
          excludeProductCodes: failedProductCodes,
        });
        acquiredCardId = cardId;
        acquiredProductCode = productCode;
        triedCardIds.add(cardId);
        updateStoredOrder(orderNo, { cardId });

        const suffix = attempt === 0 ? "" : `_r${attempt}`;
        const rechargeKey = `${existing.rechargeIdempotencyKey}${suffix}`;
        const subKey = `${existing.subscriptionIdempotencyKey}${suffix}`;

        if (existing.estimatedUsd > 0) {
          await ensureCardBalance(
            cardId,
            balanceUsd,
            existing.estimatedUsd,
            rechargeKey,
            minRetainedUsd
          );
        }

        const keyTail = existing.subscriptionIdempotencyKey
          .replace(/^sub_/, "")
          .slice(existing.orderNo.length)
          .replace(/^_+/, "")
          .replace(/_/g, "-")
          .toUpperCase();
        const baseClientNo = keyTail
          ? `${existing.orderNo}-${keyTail}`
          : existing.orderNo;
        const body: Record<string, unknown> = {
          client_order_no:
            attempt === 0 ? baseClientNo : `${baseClientNo}-R${attempt}`,
          plan_type: existing.planType,
          payment_region: existing.paymentRegion,
          card_id: cardId,
          session_json: credential,
          authorized: true,
        };

        if (
          existing.serviceCode === "grok" ||
          existing.serviceCode === "google-one"
        ) {
          body.service_code = existing.serviceCode;
        }
        if (existing.seatConfiguration) {
          body.seat_configuration = existing.seatConfiguration;
        }
        if (existing.seatQuantity) {
          body.seat_quantity = existing.seatQuantity;
        }

        const res = await createSubscription(body, subKey);
        const data = res.envelope.data;
        const taskNo =
          typeof data?.task_no === "string" ? data.task_no : undefined;
        const stage = typeof data?.stage === "string" ? data.stage : undefined;
        const serviceFee =
          typeof data?.service_fee === "string" ? data.service_fee : undefined;
        const feeStatus =
          typeof data?.fee_status === "string" ? data.fee_status : undefined;

        if (res.envelope.code !== 0) {
          const outcome = res.envelope.request_error?.submission_outcome;
          const errMsg =
            res.envelope.msg ||
            res.envelope.request_error?.upstream_message ||
            `上游拒绝受理 (code=${res.envelope.code})`;
          lastErrorMsg = errMsg;

          if (outcome === "rejected" || res.httpStatus === 400) {
            if (isCredentialOrAccountError(errMsg)) {
              consumeOrderCredential(orderNo);
              await sweepExcessCardBalanceToWallet(
                cardId,
                `${orderNo}_cred_a${attempt}`
              );
              let finalErrMsg = errMsg;
              if (existing.paymentMethod === "redeem_code" && existing.redeemCode) {
                const released = releaseRedeemCodeForOrder(
                  existing.redeemCode,
                  orderNo
                );
                if (released) {
                  finalErrMsg = `${errMsg}（卡密已自动退回，核对凭证后可重新使用）`;
                }
              }
              const failed = updateStoredOrder(orderNo, {
                status: "failed",
                subscriptionSucceeded: false,
                upstreamTaskNo: taskNo,
                failureMessage: finalErrMsg,
              })!;
              notifyOrderFailure({
                orderNo: failed.orderNo,
                planName: failed.planName,
                paymentRegion: failed.paymentRegion,
                amountCny: failed.amountCny,
                targetEmail: failed.targetEmail,
                reason: finalErrMsg,
              });
              return { order: toPublicOrder(failed), mode: "live" };
            }

            if (acquiredProductCode) {
              failedProductCodes.add(acquiredProductCode);
              getOrderFailedBins(orderNo).add(acquiredProductCode);
            }
            await cooldownAndSweepFailedCard(
              existing.serviceCode,
              cardId,
              orderNo,
              attempt
            );
            if (attempt < MAX_CARD_ROTATIONS) {
              continue;
            }
            break;
          }

          const pending = updateStoredOrder(orderNo, {
            status: "processing",
            upstreamTaskNo: taskNo,
            serviceFeeUsdt: serviceFee,
            feeStatus,
          })!;
          return { order: toPublicOrder(pending), mode: "live" };
        }

        const nextStatus =
          stage === "awaiting_captcha"
            ? "awaiting_captcha"
            : stage === "captcha_submitted"
            ? "captcha_submitted"
            : "processing";

        const updated = updateStoredOrder(orderNo, {
          status: nextStatus,
          upstreamTaskNo: taskNo,
          serviceFeeUsdt: serviceFee,
          feeStatus,
          actualCostUsd:
            existing.estimatedUsd > 0 ? existing.estimatedUsd : undefined,
          lastPolledAt: Date.now(),
        })!;

        return { order: toPublicOrder(updated), mode: "live" };
      } catch (err) {
        lastErrorMsg =
          err instanceof Error ? err.message : "Fulfillment execution failed";
        if (acquiredCardId !== null) {
          if (acquiredProductCode) {
            failedProductCodes.add(acquiredProductCode);
            getOrderFailedBins(orderNo).add(acquiredProductCode);
          }
          await cooldownAndSweepFailedCard(
            existing.serviceCode,
            acquiredCardId,
            orderNo,
            attempt
          );
        }
        if (attempt < MAX_CARD_ROTATIONS) {
          continue;
        }
      } finally {
        if (acquiredCardId !== null) {
          getLockedCardsSet().delete(acquiredCardId);
        }
      }
    }

    consumeOrderCredential(orderNo);
    let finalMsg = `已自动轮换支付卡重试仍未成功，请联系平台在线客服处理（订单号：${orderNo}；原因：${lastErrorMsg}）`;
    if (existing.paymentMethod === "redeem_code" && existing.redeemCode) {
      const released = releaseRedeemCodeForOrder(existing.redeemCode, orderNo);
      if (released) {
        finalMsg = `${finalMsg}；卡密已自动退回`;
      }
    }
    const failed = updateStoredOrder(orderNo, {
      status: "failed",
      subscriptionSucceeded: false,
      failureMessage: finalMsg,
    })!;
    notifyOrderFailure({
      orderNo: failed.orderNo,
      planName: failed.planName,
      paymentRegion: failed.paymentRegion,
      amountCny: failed.amountCny,
      targetEmail: failed.targetEmail,
      reason: finalMsg,
    });
    return { order: toPublicOrder(failed), mode: "live" };
  } finally {
    if (!callerHoldsLock) {
      inFlight.delete(orderNo);
    }
  }
}

// 【功能】节流轮询上游订阅进度并实时透传状态与人机验证链接（含并发防重入换卡锁）
export async function syncOrderWithUpstream(
  orderNo: string,
  force = false
): Promise<SubscriptionOrder | null> {
  const order = getStoredOrder(orderNo);
  if (!order) return null;

  const now = Date.now();
  const inFlight = getInFlightOrdersSet();

  if (order.status === "pending_payment") {
    if (order.paymentMethod !== "direct") {
      return toPublicOrder(order);
    }
    if (inFlight.has(orderNo)) {
      return toPublicOrder(order);
    }
    if (!force && order.lastPolledAt && now - order.lastPolledAt < 6_000) {
      return toPublicOrder(order);
    }
    updateStoredOrder(orderNo, { lastPolledAt: now });
    const [epayCheck, cryptoCheck] = await Promise.all([
      queryEpayOrderPaid(orderNo),
      queryCryptoOrderPaid(orderNo),
    ]);
    const epayPaidValid =
      epayCheck.paid &&
      typeof epayCheck.money === "number" &&
      epayCheck.money + 0.001 >= order.amountCny;
    const cryptoPaidValid =
      cryptoCheck.paid &&
      typeof cryptoCheck.baseUsd === "number" &&
      typeof cryptoCheck.paidUsd === "number" &&
      cryptoCheck.baseUsd > 0 &&
      cryptoCheck.paidUsd + 0.01 >= cryptoCheck.baseUsd;

    if (epayPaidValid || cryptoPaidValid) {
      if (cryptoPaidValid && cryptoCheck.paidUsdText) {
        updateStoredOrder(orderNo, {
          cryptoPaidUsd: cryptoCheck.paidUsdText,
          cryptoOverpaidUsd: cryptoCheck.overpaidUsdText || "0.00",
        });
      }
      const claimedFirstPay = claimOrderPaymentTransition(orderNo);
      const fulfilled = await fulfillPaidOrder(orderNo);
      if (claimedFirstPay) {
        const latest = getStoredOrder(orderNo) ?? order;
        recordAnalyticsEvent({
          visitorId: cryptoPaidValid ? "crypto_active_poll" : "epay_active_poll",
          eventType: "order_paid",
          serviceCode: latest.serviceCode,
          planType: latest.planType,
          planName: latest.planName,
          paymentRegion: latest.paymentRegion,
          amountCny: latest.amountCny,
          paymentMethod: latest.paymentMethod,
          path: "/api/orders/[orderNo]",
        });
        notifyPaymentReceived({
          orderNo: latest.orderNo,
          planName: latest.planName,
          paymentRegion: latest.paymentRegion,
          amountCny: latest.amountCny,
          paymentMethod: latest.paymentMethod,
          redeemCode: latest.redeemCode,
          targetEmail: latest.targetEmail,
          cryptoPaidUsd: latest.cryptoPaidUsd,
          cryptoOverpaidUsd: latest.cryptoOverpaidUsd,
        });
      }
      return fulfilled.order;
    }
    return toPublicOrder(getStoredOrder(orderNo) ?? order);
  }

  if (
    order.status === "awaiting_credential" ||
    order.status === "succeeded" ||
    order.status === "failed" ||
    order.status === "cancelled"
  ) {
    return toPublicOrder(order);
  }

  if (order.status === "queued" && !order.upstreamTaskNo) {
    if (inFlight.has(orderNo)) {
      return toPublicOrder(order);
    }
    const hasCred = Boolean(peekOrderCredential(orderNo));
    if (!hasCred || countActiveUpstreamOrders() < MAX_UPSTREAM_CONCURRENCY) {
      const drained = await fulfillPaidOrder(orderNo);
      return drained.order;
    }
    return toPublicOrder(order);
  }

  if (!isOrbitcardConfigured()) {
    return toPublicOrder(order);
  }
  const syncPolls = getSyncPollsInFlightSet();
  if (inFlight.has(orderNo) || syncPolls.has(orderNo)) {
    return toPublicOrder(order);
  }
  if (!force && order.lastPolledAt && now - order.lastPolledAt < POLL_THROTTLE_MS) {
    return toPublicOrder(order);
  }

  syncPolls.add(orderNo);

  try {
    updateStoredOrder(orderNo, { lastPolledAt: now });

    const query = order.upstreamTaskNo
      ? { task_no: order.upstreamTaskNo }
      : { client_order_no: order.orderNo };

    const res = await getSubscription(query);
    if (res.httpStatus !== 200 || res.envelope.code !== 0 || !res.envelope.data) {
      return toPublicOrder(getStoredOrder(orderNo) ?? order);
    }

    const latestAfterPoll = getStoredOrder(orderNo);
    if (
      !latestAfterPoll ||
      latestAfterPoll.upstreamTaskNo !== order.upstreamTaskNo ||
      latestAfterPoll.status === "succeeded" ||
      latestAfterPoll.status === "failed" ||
      latestAfterPoll.status === "cancelled" ||
      inFlight.has(orderNo)
    ) {
      return toPublicOrder(latestAfterPoll ?? order);
    }

    const d = res.envelope.data;
    const upstreamStatus = String(d.status || "").toLowerCase();
    const taskStatus = String(d.task_status || "").toLowerCase();
    const errorCode = String(
      d.error_code ||
        (d.request_error as { code?: string } | undefined)?.code ||
        ""
    ).toLowerCase();
    const stage = typeof d.stage === "string" ? d.stage : undefined;
    const subSucceeded =
      typeof d.subscription_succeeded === "boolean"
        ? d.subscription_succeeded
        : null;
    const subCancelled =
      typeof d.subscriptionCancelled === "boolean"
        ? d.subscriptionCancelled
        : null;
    const targetEmail =
      typeof d.targetEmail === "string" && d.targetEmail
        ? d.targetEmail
        : latestAfterPoll.targetEmail;
    const failureMessage =
      typeof d.failureMessage === "string" && d.failureMessage
        ? d.failureMessage
        : undefined;
    const nextFeeStatus =
      typeof d.fee_status === "string" ? d.fee_status : latestAfterPoll.feeStatus;

    let ephemeralCaptcha: CaptchaTask | undefined;
    const rawCap = d.captcha as Record<string, unknown> | undefined;
    if (
      rawCap &&
      typeof rawCap.id === "string" &&
      typeof rawCap.url === "string" &&
      /^https:\/\//i.test(rawCap.url.trim())
    ) {
      ephemeralCaptcha = {
        id: rawCap.id,
        status: rawCap.status === "submitted" ? "submitted" : "pending",
        url: rawCap.url.trim(),
        expiresAt:
          typeof rawCap.expires_at === "string"
            ? rawCap.expires_at
            : new Date(Date.now() + 300_000).toISOString(),
      };
    }

    let mappedStatus: StoredOrder["status"] = "processing";
    let resolvedFailureMessage = failureMessage;
    if (upstreamStatus === "succeeded" && subSucceeded === true) {
      mappedStatus = "succeeded";
    } else if (upstreamStatus === "failed" || subSucceeded === false) {
      mappedStatus = "failed";
    } else if (
      taskStatus === "failed" ||
      errorCode === "relay_tracking_timeout"
    ) {
      let unchargedConfirmed = !latestAfterPoll.cardId;
      if (latestAfterPoll.cardId) {
        try {
          const det = await getCardDetail(latestAfterPoll.cardId);
          const avail = parseBalance(
            det.envelope.data?.available_amount ??
              det.envelope.data?.available_balance ??
              det.envelope.data?.balance
          );
          if (avail >= Math.max(0.5, latestAfterPoll.estimatedUsd)) {
            unchargedConfirmed = true;
          }
        } catch {}
      }
      if (unchargedConfirmed) {
        mappedStatus = "failed";
        resolvedFailureMessage =
          "直充通道连接收银台超时未扣款，本次充值未完成，可重新提交凭证或联系客服退款。";
      }
    } else if (stage === "awaiting_captcha") {
      mappedStatus = "awaiting_captcha";
    } else if (stage === "captcha_submitted") {
      mappedStatus = "captcha_submitted";
    }

    if (mappedStatus === "failed") {
      const errReason = resolvedFailureMessage || "上游订阅失败";
      const isUserCredErr = isCredentialOrAccountError(errReason);
      const preRotateSnap = getStoredOrder(orderNo);
      if (
        !preRotateSnap ||
        preRotateSnap.upstreamTaskNo !== order.upstreamTaskNo ||
        preRotateSnap.status === "succeeded" ||
        preRotateSnap.status === "failed" ||
        preRotateSnap.status === "cancelled"
      ) {
        return toPublicOrder(preRotateSnap ?? order);
      }

      const asyncRotations = (
        preRotateSnap.subscriptionIdempotencyKey.match(/_ar\d+/g) ?? []
      ).length;
      const cachedCred = peekOrderCredential(orderNo);

      if (
        !isUserCredErr &&
        cachedCred &&
        asyncRotations < MAX_CARD_ROTATIONS &&
        !inFlight.has(orderNo)
      ) {
        inFlight.add(orderNo);
        try {
          updateStoredOrder(orderNo, {
            status: "processing",
            targetEmail,
            feeStatus: nextFeeStatus,
            lastPolledAt: Date.now(),
          });

          const failedCardId = preRotateSnap.cardId;
          if (preRotateSnap.createCardProductCode) {
            getOrderFailedBins(orderNo).add(preRotateSnap.createCardProductCode);
          } else if (failedCardId) {
            try {
              const det = await getCardDetail(failedCardId);
              const pCode = (
                det.envelope.data as { product_code?: string } | undefined
              )?.product_code;
              if (pCode) getOrderFailedBins(orderNo).add(pCode);
            } catch {}
          }

          const nextAr = asyncRotations + 1;
          if (failedCardId) {
            await cooldownAndSweepFailedCard(
              preRotateSnap.serviceCode,
              failedCardId,
              preRotateSnap.orderNo,
              10 + nextAr
            );
          }

          const verifiedBeforeFulfill = getStoredOrder(orderNo);
          if (
            !verifiedBeforeFulfill ||
            verifiedBeforeFulfill.upstreamTaskNo !== order.upstreamTaskNo ||
            verifiedBeforeFulfill.status !== "processing"
          ) {
            return toPublicOrder(verifiedBeforeFulfill ?? preRotateSnap);
          }

          const arTag = `_ar${nextAr}`;
          updateStoredOrder(orderNo, {
            status: "awaiting_credential",
            upstreamTaskNo: undefined,
            subscriptionSucceeded: null,
            failureMessage: undefined,
            createCardIdempotencyKey: `${verifiedBeforeFulfill.createCardIdempotencyKey}${arTag}`,
            createCardProductCode: undefined,
            createCardInitialAmount: undefined,
            rechargeIdempotencyKey: `${verifiedBeforeFulfill.rechargeIdempotencyKey}${arTag}`,
            subscriptionIdempotencyKey: `${verifiedBeforeFulfill.subscriptionIdempotencyKey}${arTag}`,
          });

          const retried = await fulfillPaidOrder(orderNo, {
            excludeCardId: failedCardId,
            callerHoldsInFlightLock: true,
          });
          return retried.order;
        } finally {
          inFlight.delete(orderNo);
        }
      }

      let finalFailureMsg = errReason;
      consumeOrderCredential(orderNo);
      if (
        preRotateSnap.paymentMethod === "redeem_code" &&
        preRotateSnap.redeemCode
      ) {
        const released = releaseRedeemCodeForOrder(
          preRotateSnap.redeemCode,
          orderNo
        );
        if (released && !finalFailureMsg.includes("卡密已自动退回")) {
          finalFailureMsg = `${finalFailureMsg}；卡密已自动退回`;
        }
      }
      const failedOrder = updateStoredOrder(orderNo, {
        status: "failed",
        subscriptionSucceeded: subSucceeded === null ? false : subSucceeded,
        subscriptionCancelled: subCancelled,
        targetEmail,
        failureMessage: finalFailureMsg,
        feeStatus: nextFeeStatus,
        lastPolledAt: Date.now(),
      })!;

      if (failedOrder.cardId && !isUserCredErr) {
        void cooldownAndSweepFailedCard(
          failedOrder.serviceCode,
          failedOrder.cardId,
          failedOrder.orderNo,
          9
        );
      }
      notifyOrderFailure({
        orderNo: failedOrder.orderNo,
        planName: failedOrder.planName,
        paymentRegion: failedOrder.paymentRegion,
        amountCny: failedOrder.amountCny,
        targetEmail: failedOrder.targetEmail,
        reason: finalFailureMsg,
      });
      return toPublicOrder(failedOrder);
    }

    const updated = updateStoredOrder(orderNo, {
      status: mappedStatus,
      subscriptionSucceeded: subSucceeded,
      subscriptionCancelled: subCancelled,
      targetEmail,
      failureMessage: undefined,
      feeStatus: nextFeeStatus,
      lastPolledAt: Date.now(),
    })!;

    if (mappedStatus === "succeeded") {
      consumeOrderCredential(orderNo);
      if (updated.cardId) {
        void sweepExcessCardBalanceToWallet(
          updated.cardId,
          `done_${updated.orderNo}`
        );
      }
    }

    return toPublicOrder(updated, ephemeralCaptcha);
  } catch {
    return toPublicOrder(getStoredOrder(orderNo) ?? order);
  } finally {
    syncPolls.delete(orderNo);
  }
}
