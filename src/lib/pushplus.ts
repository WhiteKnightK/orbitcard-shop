import { notifyLocalAiBridgeOrderFailure } from "@/lib/ai-support";
import { formatLocalTime, getDb } from "@/lib/db";
import { PaymentMethod } from "@/types/subscription";

const PUSHPLUS_ENDPOINT = "https://www.pushplus.plus/send";
const SETTING_KEY_ENABLED = "pushplus_enabled";

// 【功能】解析环境变量中配置的 PushPlus 接收人 Token 列表
export function getPushPlusTokens(): string[] {
  const raw = process.env.PUSHPLUS_TOKENS || "";
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// 【功能】读取 PushPlus 推送开关状态与接收人数量
export function getPushPlusConfig(): {
  enabled: boolean;
  recipients: number;
} {
  const tokens = getPushPlusTokens();
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(SETTING_KEY_ENABLED) as { value: string } | undefined;

  // If never toggled manually, default to enabled when tokens are configured
  const enabled =
    row !== undefined ? row.value === "true" : tokens.length > 0;

  return {
    enabled,
    recipients: tokens.length,
  };
}

// 【功能】管理员开启或关闭 PushPlus 推送投递
export function setPushPlusEnabled(enabled: boolean): {
  enabled: boolean;
  recipients: number;
} {
  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(SETTING_KEY_ENABLED, enabled ? "true" : "false", now);

  return getPushPlusConfig();
}

// 【功能】向所有配置的 PushPlus Token 发送 Markdown 通知（不阻塞主流程）
export async function sendPushPlusMessage(
  title: string,
  markdownContent: string,
  options?: { force?: boolean }
): Promise<{ sent: number; failed: number; skipped?: string }> {
  const tokens = getPushPlusTokens();
  if (tokens.length === 0) {
    return { sent: 0, failed: 0, skipped: "No PUSHPLUS_TOKENS configured" };
  }

  const cfg = getPushPlusConfig();
  if (!options?.force && !cfg.enabled) {
    return { sent: 0, failed: 0, skipped: "PushPlus delivery is disabled" };
  }

  let sent = 0;
  let failed = 0;

  await Promise.all(
    tokens.map(async (token) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8_000);
        try {
          const res = await fetch(PUSHPLUS_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token,
              title,
              content: markdownContent,
              template: "markdown",
            }),
            signal: controller.signal,
            cache: "no-store",
          });
          const data = (await res.json().catch(() => null)) as {
            code?: number;
          } | null;
          if (res.ok && (!data || data.code === 200)) {
            sent += 1;
          } else {
            failed += 1;
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        failed += 1;
      }
    })
  );

  return { sent, failed };
}

// 【功能】触发“新付款 / 卡密核销”PushPlus 推送（若加密货币超付则醒目提醒管理员备查退差）
export function notifyPaymentReceived(params: {
  orderNo: string;
  planName: string;
  paymentRegion: string;
  amountCny: number;
  paymentMethod: PaymentMethod;
  redeemCode?: string;
  targetEmail?: string;
  cryptoPaidUsd?: string;
  cryptoOverpaidUsd?: string;
}): void {
  const methodLabel =
    params.paymentMethod === "redeem_code"
      ? "卡密兑换"
      : params.cryptoPaidUsd
      ? "加密货币 (USDT/USDC)"
      : "平台直付";
  const overpaidNum = Number(params.cryptoOverpaidUsd || "0");
  const hasOverpay = Number.isFinite(overpaidNum) && overpaidNum > 0.01;
  const title = hasOverpay
    ? `[AI代充·超付提醒] 新付款 ¥${params.amountCny.toFixed(2)} (+$${overpaidNum.toFixed(2)}) · ${params.planName}`
    : `[AI代充] 新付款 ¥${params.amountCny.toFixed(2)} · ${params.planName}`;
  const lines = [
    `### 收到新订单付款`,
    `- **订单号**：\`${params.orderNo}\``,
    `- **套餐规格**：${params.planName}（${params.paymentRegion} 区）`,
    `- **支付方式**：${methodLabel}${
      params.redeemCode ? `（\`${params.redeemCode}\`）` : ""
    }`,
    `- **成交金额**：¥${params.amountCny.toFixed(2)}${
      params.cryptoPaidUsd ? `（链上实收 **$${params.cryptoPaidUsd} USD**）` : ""
    }`,
    ...(hasOverpay
      ? [
          `- **⚠️ 客户多付提醒**：多付 **+$${overpaidNum.toFixed(
            2
          )} USD**（如客户联系管理员请核实后退还差额）`,
        ]
      : []),
    `- **目标账号**：${params.targetEmail || "未解析"}`,
    `- **时间**：${formatLocalTime()}`,
  ];
  void sendPushPlusMessage(title, lines.join("\n"));
}

// 【功能】触发“客户在平台客服发消息”PushPlus 推送
export function notifySupportVisitorMessage(params: {
  sessionId: string;
  content: string;
  orderNo?: string;
}): void {
  const shortId = params.sessionId.slice(0, 12);
  const title = `[AI代充客服] 客户新消息 (${shortId})`;
  const lines = [
    `### 收到客户客服消息`,
    `- **访客会话**：\`${shortId}\``,
    ...(params.orderNo ? [`- **关联订单**：\`${params.orderNo}\``] : []),
    `- **消息内容**：\n\n> ${params.content.replace(/\n/g, "\n> ")}`,
    `- **时间**：${formatLocalTime()}`,
    `\n请前往 \`/admin\` →「客服消息」回复。`,
  ];
  void sendPushPlusMessage(title, lines.join("\n"));
}

// 【功能】触发“平台客服回复消息”PushPlus 推送
export function notifySupportAdminReply(params: {
  sessionId: string;
  content: string;
  orderNo?: string;
}): void {
  const shortId = params.sessionId.slice(0, 12);
  const title = `[AI代充客服] 管理员已回复 (${shortId})`;
  const lines = [
    `### 客服已回复客户消息`,
    `- **访客会话**：\`${shortId}\``,
    ...(params.orderNo ? [`- **关联订单**：\`${params.orderNo}\``] : []),
    `- **回复内容**：\n\n> ${params.content.replace(/\n/g, "\n> ")}`,
    `- **时间**：${formatLocalTime()}`,
  ];
  void sendPushPlusMessage(title, lines.join("\n"));
}

// 【功能】触发“Base 归集主热钱包缺原生 ETH Gas”PushPlus 推送告警
export function notifyHotWalletLowGas(params: {
  hotWalletAddress: string;
  targetNetwork: string;
  tokenSymbol: string;
  amountUsd: string;
  orderNo?: string;
  hasBaseEth?: string;
  neededBaseEth?: string;
}): void {
  const title = `[AI代充] Base 主热钱包缺 ETH Gas 待补充`;
  const lines = [
    `### ⚠️ Base 主热钱包需补充少量原生 ETH`,
    `- **只需补充网络**：**Base (Chain 8453 · 原生 ETH)**`,
    `- **热钱包地址**：\`${params.hotWalletAddress}\``,
    ...(params.orderNo ? [`- **待归集订单**：\`${params.orderNo}\``] : []),
    `- **待归集资产**：$${params.amountUsd} ${params.tokenSymbol} (${params.targetNetwork})`,
    ...(params.hasBaseEth
      ? [`- **当前 Base ETH**：\`${params.hasBaseEth} ETH\`（需约 \`${params.neededBaseEth || "0.0005"} ETH\`）`]
      : []),
    `- **说明**：无需在其他链存 Gas！只需往 **Base 链**上述热钱包地址转入少量 ETH（如 $5~$10），系统将按需自动跨链补 Gas 到目标子钱包并完成全链归集（不影响买家订单实时开通）。`,
  ];
  void sendPushPlusMessage(title, lines.join("\n"));
}

// 【功能】触发“订单履约失败 / 上游异常”PushPlus 告警推送
export function notifyOrderFailure(params: {
  orderNo: string;
  planName: string;
  paymentRegion: string;
  amountCny: number;
  targetEmail?: string;
  reason: string;
}): void {
  const title = `[AI代充异常] 开通失败 · ${params.orderNo}`;
  const lines = [
    `### ⚠️ 订单自动开通失败告警`,
    `- **订单号**：\`${params.orderNo}\``,
    `- **套餐规格**：${params.planName}（${params.paymentRegion} 区 · ¥${params.amountCny.toFixed(2)}）`,
    `- **目标账号**：${params.targetEmail || "未解析"}`,
    `- **失败原因**：\n\n> ${params.reason.replace(/\n/g, "\n> ")}`,
    `- **时间**：${formatLocalTime()}`,
    `\n买家可在页面直接重新粘贴正确凭证自助重试；如属上游卡池/余额异常请登录 \`/admin\` 检查。`,
  ];
  void sendPushPlusMessage(title, lines.join("\n"));
  notifyLocalAiBridgeOrderFailure({
    orderNo: params.orderNo,
    planName: params.planName,
    paymentRegion: params.paymentRegion,
    amountCny: params.amountCny,
    reason: params.reason,
  });
}
