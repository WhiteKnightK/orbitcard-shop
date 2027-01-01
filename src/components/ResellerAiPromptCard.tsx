"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCode2,
  KeyRound,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  ConsoleBadge,
  ConsoleButton,
  ConsoleCard,
  ConsoleCardBody,
  ConsoleCardHeader,
  ConsoleSwitch,
  ConsoleTabs,
  ConsoleTabsList,
  ConsoleTabsTrigger,
} from "@/components/console-ui";
import {
  getRegionDisplayMeta,
  WholesaleBrandLogo,
} from "@/components/WholesaleBrandVisuals";
import { SERVICE_META } from "@/lib/catalog";
import { ServiceCode } from "@/types/subscription";

export interface PromptSkuInput {
  skuId: number;
  productId: number;
  skuCode: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  billingCycle: string;
  regionCode: string;
  regionName: string;
  wholesalePriceText: string;
  retailPriceText: string;
}

export interface CardStatusRow {
  code: string;
  owned: boolean;
  stage:
    | "unused_fresh"
    | "unused_returned"
    | "processing"
    | "redeemed_succeeded"
    | "disabled"
    | "not_owned";
  stageLabel: string;
  wsOrderNo?: string;
  downstreamOrderNo?: string;
  purchasedAt?: string;
  serviceCode?: ServiceCode;
  planType?: string;
  planName?: string;
  paymentRegion?: string;
  usedAt?: string;
  maskedTargetEmail?: string;
  lastFailureReason?: string;
}

type PromptScenario =
  | "universal_json"
  | "dujiaoka_php"
  | "dujiao_next"
  | "store_copywriting";

// 【功能】生成供下游 AI 编码助手直接读取的实时 SKU 映射 Markdown 简表
function buildSkuMarkdownTable(skus: PromptSkuInput[]): string {
  if (skus.length === 0) {
    return "| 10001 | ChatGPT Plus (月付) | PH | ¥105.00 | ¥108.00 |";
  }
  const header = [
    "| sku_id (整数) | 品牌与套餐名称 | 区服代码 | 拿货批发价 (CNY) | 官方零售参考价 (CNY) |",
    "|---|---|---|---|---|",
  ];
  const rows = skus.map((s) => {
    const svc = SERVICE_META[s.serviceCode]?.label || s.serviceCode;
    return `| ${s.skuId} | ${svc} ${s.planName} (${s.billingCycle}) | ${s.regionCode} | ¥${s.wholesalePriceText} | ¥${s.retailPriceText} |`;
  });
  return [...header, ...rows].join("\n");
}

// 【功能】构造双核销模式选择引导与自有域名直传核销 JSON 协议完整契约说明块
function buildDualModeRedemptionSection(
  origin: string,
  apiKey: string,
  secretDisplay: string
): string {
  return `## 【第 0 步：先向店主提问二选一，确认核销模式后再动手写代码（强制必做！）】
在开始修改任何业务代码之前，你**必须先暂停并向我（店主）提问**，让我从以下两种买家核销体验模式中二选一：

- **模式 A（推荐有网站 / 二开能力的店主 · 自有域名 API 直传核销，买家 100% 零跳转）**：
  - 由你在我自己的网站 / 发卡网里自动生成一个专属核销页（例如 \`https://我自己的域名/redeem\`）以及对应的后端转发接口，后端携带 \`X-Api-Key\` + \`X-Api-Secret\` 调用上游 \`POST ${origin}/api/reseller/open\` 的 \`redeem_lookup\`、\`redeem_submit\`、\`redeem_poll\` 三个动作，完成验卡、传一次性 Session JSON / Cookie 直充与实时进度轮询。
  - 提卡时可传 \`"delivery_mode": "code_only"\` 获取纯卡密（或取 \`cards\` 数组），拼接为 \`https://我自己的域名/redeem?code=<卡密>\` 发给买家。
  - **核心优势**：终端买家从买卡到充值到账 **100% 全程留在店主自己的域名内**，绝不跳转到任何外部网页，品牌独立性与复购留存拉满！

- **模式 B（推荐零代码 / 原版独角数卡店主 · 直接用上游 100% 隐藏无痕白标核销页，0 前端开发）**：
  - 我无需开发任何核销前端页面，提卡时默认返回 \`payload\`（格式：\`卡密：OC-... ｜ 自助充值地址：${origin}/redeem?code=OC-...\`），直接把 \`payload\` 原样发给买家即可。
  - **核心优势**：开箱即卖零前端开发；且上游 \`${origin}/redeem\` 已做 **100% 深度无痕白标隐藏**（无任何上游店名、无客服悬浮窗、无拿货批发价、无回流外链，F12 网络面板也绝不返回任何成本金额或上游渠道名）。

> 请先向我确认选择「模式 A」还是「模式 B」，等我回复确认后，再按下方完整接口契约一次性完成全部代码开发与自测！

---

## 模式 A 专用：自有域名直传核销 3 个后端转发接口完整契约（全部请求 \`POST ${origin}/api/reseller/open\`）
所有请求均须由**店主后端服务器**发起（严禁在浏览器前端暴露 \`X-Api-Secret\`），固定请求头：
- \`Content-Type: application/json\`
- \`X-Api-Key: ${apiKey}\`
- \`X-Api-Secret: ${secretDisplay}\`
- 鉴权与多租户安全保证：上游严格校验租户卡密归属权（只能查询/核销本分销账号名下采购的卡密，跨账号卡密返回 HTTP \`403\` \`"Card does not belong to your reseller account"\`）；且针对已鉴权分销商启用高并发专属配额（\`redeem_lookup\` 120 次/分钟、\`redeem_submit\` 60 次/分钟、\`redeem_poll\` 240 次/分钟），店主单台服务器代理全站买家请求绝不会被误限流 \`429\`。

### A1. 校验卡密并返回平台专属充值指引 (\`action: "redeem_lookup"\`)
请求体:
\`\`\`json
{
  "action": "redeem_lookup",
  "code": "OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"
}
\`\`\`
成功响应 (HTTP 200，无任何拿货价字段):
\`\`\`json
{
  "ok": true,
  "codeInfo": {
    "code": "OC-GPT-PH-XXXX-XXXX-XXXX-XXXX",
    "serviceCode": "chatgpt",
    "planType": "gpt-plus",
    "planName": "Plus",
    "paymentRegion": "PH",
    "status": "unused",
    "activationGuide": {
      "label": "ChatGPT",
      "credentialTitle": "目标账号开通资料 JSON",
      "credentialBarLabel": "开通资料 JSON",
      "credentialPlaceholder": "粘贴浏览器页面返回的完整 {...} JSON 文本",
      "guideTitle": "如何获取开通资料？",
      "guideSteps": [
        "在电脑浏览器登录需要开通会员的 ChatGPT 账号（chatgpt.com）。",
        "在当前浏览器新标签页访问 https://chatgpt.com/api/auth/session。",
        "全选并复制页面返回的完整 JSON 文本，粘贴到输入框提交即可。"
      ],
      "supportsJsonFormat": true,
      "showExtensionDownload": false,
      "extensionDownloadUrl": "/api/redeem/google-extension",
      "quickLinkUrl": "https://chatgpt.com/api/auth/session",
      "quickLinkLabel": "一键跳转获取"
    }
  }
}
\`\`\`
> 注意：当 \`serviceCode === "google-one"\` 时，\`activationGuide.showExtensionDownload\` 为 \`true\`，\`extensionDownloadUrl\` 为相对路径 \`"/api/redeem/google-extension"\`，你可在店主后端代理转发 \`GET ${origin}/api/redeem/google-extension\` 以提供浏览器导出插件 zip 下载。常见错误状态码：\`404\` 卡密不存在、\`409\` 卡密已核销使用、\`410\` 卡密已作废、\`403\` 非本分销商名下卡密。

### A2. 提交一次性凭证并原子核销直充 (\`action: "redeem_submit"\`)
请求体（\`session_json\` 支持传原始字符串或 JSON 对象；ChatGPT / Google One 为完整 JSON，Grok 为 \`sso\` Cookie 字符串）:
\`\`\`json
{
  "action": "redeem_submit",
  "code": "OC-GPT-PH-XXXX-XXXX-XXXX-XXXX",
  "session_json": "{\\"user\\":{\\"email\\":\\"buyer@example.com\\"},\\"accessToken\\":\\"...\\"}"
}
\`\`\`
成功响应 (HTTP 200，零价格字段，凭证在上游仅暂存内存充完即焚):
\`\`\`json
{
  "ok": true,
  "order": {
    "orderNo": "OP-839201-A1B2C3D4E5F6",
    "serviceCode": "chatgpt",
    "planType": "gpt-plus",
    "planName": "Plus",
    "paymentRegion": "PH",
    "status": "processing",
    "subscriptionSucceeded": null,
    "subscriptionCancelled": null,
    "targetEmail": "bu***@example.com",
    "createdAt": "2026-12-31 20:00:00",
    "updatedAt": "2026-12-31 20:00:02"
  }
}
\`\`\`

### A3. 轮询直充进度、人机验证链接与失败自动退卡状态 (\`action: "redeem_poll"\`)
建议前端每 3 秒轮询一次（可传 \`order_no\` 或 \`code\`）：
\`\`\`json
{
  "action": "redeem_poll",
  "order_no": "OP-839201-A1B2C3D4E5F6",
  "code": "OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"
}
\`\`\`
成功响应 (HTTP 200):
\`\`\`json
{
  "ok": true,
  "cardStage": "processing",
  "order": {
    "orderNo": "OP-839201-A1B2C3D4E5F6",
    "serviceCode": "chatgpt",
    "planType": "gpt-plus",
    "planName": "Plus",
    "paymentRegion": "PH",
    "status": "awaiting_captcha",
    "subscriptionSucceeded": null,
    "subscriptionCancelled": null,
    "targetEmail": "bu***@example.com",
    "failureMessage": null,
    "captcha": {
      "id": "cap_01",
      "status": "pending",
      "url": "https://...",
      "expiresAt": "2026-12-31T12:05:00.000Z"
    },
    "createdAt": "2026-12-31 20:00:00",
    "updatedAt": "2026-12-31 20:00:10"
  }
}
\`\`\`
前端状态机处理规范：
- \`order.status === "succeeded"\`（且 \`cardStage === "redeemed_succeeded"\`）：提示买家充值成功并已自动关闭次月续费！
- \`order.status === "awaiting_captcha"\` 且存在 \`order.captcha.url\`：展示「点击完成官网人机验证」按钮，新窗口打开 \`order.captcha.url\`，验证后继续自动轮询即可。
- \`order.status === "failed"\`：展示 \`order.failureMessage\`；此时若 \`cardStage === "unused_returned"\`，代表**卡密额度未扣除且已自动退回可用状态**，提示买家重新复制正确凭证后用**同一张卡密**直接再次提交即可！`;
}

// 【功能】按不同下游架构场景组装可直接粘贴给 Cursor / Claude Code / Codex / ChatGPT 的完整自动对接提示词
export function generateDownstreamAiPrompt(params: {
  scenario: PromptScenario;
  siteOrigin: string;
  apiKey: string;
  apiSecret?: string;
  embedRealSecret: boolean;
  skus: PromptSkuInput[];
}): string {
  const origin = params.siteOrigin || "https://your-upstream-domain.example";
  const secretDisplay =
    params.embedRealSecret && params.apiSecret
      ? params.apiSecret
      : "<请从环境变量 UPSTREAM_API_SECRET 读取，勿硬编码>";
  const skuTable = buildSkuMarkdownTable(params.skus);
  const sampleSkuId = params.skus[0]?.skuId ?? 10001;
  const dualModeBlock = buildDualModeRedemptionSection(
    origin,
    params.apiKey,
    secretDisplay
  );

  if (params.scenario === "universal_json") {
    return `你现在是资深全栈工程师。请帮我在当前项目中完整接入「AI 官方会员自动直充上游供货与核销 API」，实现买家付款后自动向上游扣余额拿卡发货及自助充值核销。请阅读我项目的现有代码结构并完成代码编写与自测，不要只给伪代码。

${dualModeBlock}

---

## 一、上游连接配置（请写入服务端环境变量 / 配置文件，严禁暴露到前端）
- 上游网关根地址 (UPSTREAM_BASE_URL): \`${origin}\`
- 统一 JSON 接口地址: \`POST ${origin}/api/reseller/open\`
- 请求头鉴权（每次服务端调用必传）:
  - \`Content-Type: application/json\`
  - \`X-Api-Key: ${params.apiKey}\`
  - \`X-Api-Secret: ${secretDisplay}\`

## 二、供货提卡与售后查卡接口契约（全部为 \`POST ${origin}/api/reseller/open\`，超时请设为 >= 15 秒）

### 1. 查询分销钱包可用余额 (\`action: "balance"\`)
请求体:
\`\`\`json
{ "action": "balance" }
\`\`\`
成功响应 (HTTP 200):
\`\`\`json
{ "ok": true, "username": "merchant01", "balance": "500.00", "currency": "CNY", "discount_percent": 95 }
\`\`\`

### 2. 查询全量实时在售 SKU 与专属拿货价 (\`action: "products"\`)
请求体:
\`\`\`json
{ "action": "products" }
\`\`\`

### 3. 自动扣款实时提卡发货 (\`action: "purchase"\`，天然支持 \`out_trade_no\` 幂等防重扣！)
请求体（若选**模式 A** 自建核销页，建议传 \`"delivery_mode": "code_only"\` 让 \`payload\` 只返回纯卡密；若选**模式 B** 免开发白标页，传 \`"whitelabel_link"\` 或省略即可）:
\`\`\`json
{
  "action": "purchase",
  "sku_id": ${sampleSkuId},
  "quantity": 1,
  "out_trade_no": "我方系统唯一订单号_必传用于幂等防重扣",
  "delivery_mode": "whitelabel_link"
}
\`\`\`
成功响应 (HTTP 200):
\`\`\`json
{
  "ok": true,
  "order_id": 12,
  "order_no": "WS-839201-A1B2C3D4E5",
  "downstream_order_no": "我方系统唯一订单号",
  "amount": "105.00",
  "currency": "CNY",
  "cards": ["OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"],
  "payload": "卡密：OC-GPT-PH-XXXX-XXXX-XXXX-XXXX ｜ 自助充值地址：${origin}/redeem?code=OC-GPT-PH-XXXX-XXXX-XXXX-XXXX",
  "delivered_at": "2026-12-31T12:00:00.000Z"
}
\`\`\`
说明：
- 当 \`"delivery_mode": "code_only"\` 时，\`payload\` 返回纯换行分隔的 \`OC-...\` 卡密文本（不含 \`${origin}/redeem\`），方便直接拼接店主自有域名 \`https://店主自己的域名/redeem?code=<卡密>\`。
- 若网络超时重试，请务必传入**相同的 \`out_trade_no\`**：上游会直接幂等返回同一批卡密，绝不会二次扣款！
- 常见错误码：HTTP \`402\` (\`error_code: "insufficient_balance"\` 上游预存余额不足，请触发管理员告警并转待人工补发)；HTTP \`403\` (服务器 IP 未加入上游白名单)；HTTP \`429\` (触发限流，按退避重试)。

### 4. 按订单号回查已出卡密 (\`action: "order"\`)
请求体:
\`\`\`json
{ "action": "order", "out_trade_no": "我方系统唯一订单号" }
\`\`\`

### 5. 批量核查卡密核销状态 (\`action: "card_status"\`)
请求体:
\`\`\`json
{ "action": "card_status", "codes": ["OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"] }
\`\`\`
返回每个卡密的 \`stage\`（\`unused_fresh\` 未核销可用 / \`unused_returned\` 买家上次凭证有误失败已自动退回重兑，含脱敏 \`lastFailureReason\` / \`processing\` 正在充值中 / \`redeemed_succeeded\` 已充值成功，含脱敏账号 \`maskedTargetEmail\`）。

## 三、当前实时可售商品 \`sku_id\` 对照表
${skuTable}

## 四、实施步骤要求
1. **第一步必须先向我提问确认采用「模式 A（自有域名直传核销，0 跳转）」还是「模式 B（直接用上游无痕白标核销页，0 前端开发）」**；
2. 确认后检查我当前项目的技术栈、支付成功回调逻辑与路由结构；
3. 封装高可靠的上游客户端模块（读取环境变量 \`UPSTREAM_BASE_URL\`、\`UPSTREAM_API_KEY\`、\`UPSTREAM_API_SECRET\`，带 15s 超时与 \`out_trade_no\` 幂等重试）；
4. 实现自动提卡发货（若选模式 A，同时实现我方自有域名下的 \`/redeem\` 核销页面与后端 \`redeem_lookup\` / \`redeem_submit\` / \`redeem_poll\` 代理路由）；
5. 运行最小自测命令（调用 \`balance\` 与 \`products\` 验证连通性正常）。`;
  }

  if (params.scenario === "dujiaoka_php") {
    return `你现在是精通 Laravel 与经典版 PHP 独角数卡（assimon/dujiaoka）的高级工程师。请帮我在当前独角数卡（dujiaoka）项目中接入「AI 会员上游实时自动拉卡发货 + 双模式可选核销」，无需手搓卡密库存，买家付款后自动从上游实时扣余额提卡并发货。

${dualModeBlock}

---

## 一、上游极简 JSON 接口信息
- 接口地址: \`POST ${origin}/api/reseller/open\`
- 环境变量（请帮我加进 \`.env.example\` 与 \`config/services.php\`）:
  - \`UPSTREAM_SUPPLY_URL=${origin}/api/reseller/open\`
  - \`UPSTREAM_SUPPLY_KEY=${params.apiKey}\`
  - \`UPSTREAM_SUPPLY_SECRET=${secretDisplay}\`
- 请求头:
  - \`Content-Type: application/json\`
  - \`X-Api-Key: <UPSTREAM_SUPPLY_KEY>\`
  - \`X-Api-Secret: <UPSTREAM_SUPPLY_SECRET>\`

## 二、自动拉卡协议
1. 提卡请求 (\`POST ${origin}/api/reseller/open\`):
\`\`\`json
{
  "action": "purchase",
  "sku_id": ${sampleSkuId},
  "quantity": 1,
  "out_trade_no": "<独角数卡订单号 order_sn>",
  "delivery_mode": "whitelabel_link"
}
\`\`\`
> 若我选择**模式 A（在独角数卡内自建 \`/redeem\` Blade 核销页，买家 0 跳转）**，请传 \`"delivery_mode": "code_only"\` 并在发货文本中拼接 \`url('/redeem?code=' . $card)\`，同时在 Laravel 中新增 \`RedeemController\` 转发 \`redeem_lookup\`、\`redeem_submit\`、\`redeem_poll\`！若我选择**模式 B（0 前端开发）**，保持 \`"delivery_mode": "whitelabel_link"\` 直接将返回的 \`payload\` 写入 \`$order->info\` 即可。

2. 成功返回 (HTTP 200):
\`\`\`json
{
  "ok": true,
  "order_no": "WS-...",
  "cards": ["OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"],
  "payload": "卡密：OC-GPT-PH-XXXX-XXXX-XXXX-XXXX ｜ 自助充值地址：${origin}/redeem?code=OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"
}
\`\`\`
- 上游对 \`out_trade_no\` 做强幂等保护，同一笔 \`order_sn\` 重试绝不重复扣款。

## 三、实时商品 \`sku_id\` 对照表
${skuTable}

## 四、请在我当前的 dujiaoka 代码库中按序执行
1. **先向我提问二选一：确认选择「模式 A（独角数卡自有域名 \`/redeem\` 直传核销，0 跳转）」还是「模式 B（直接用上游无痕白标核销页，0 前端开发）」**；
2. 检查当前项目 \`app/Service/OrderProcessService.php\` 的订单完结发货链路，新增 \`app/Service/UpstreamCardSupplyService.php\`（15 秒超时，支持 \`balance()\`、\`purchase()\`、\`cardStatus()\`，若选模式 A 则一并封装 \`redeemLookup()\`、\`redeemSubmit()\`、\`redeemPoll()\`）；
3. 支持在商品命中上游映射标识（如 \`UPSTREAM_SKU:10001\`）时，支付回调自动拉取 \`buy_amount\` 张卡密写入 \`$order->info\` 完成发货；遇到 HTTP 402（余额不足）或网络异常时保留待处理状态并记日志，切勿吞单；
4. 若选模式 A，在 Laravel \`routes/web.php\` 与 \`resources/views/\` 下生成自适应手机/电脑的 \`/redeem\` 自有域名核销页（含自动读取 \`?code=\`、展示获取指引、一键粘贴凭证、每 3 秒轮询进度与人机验证跳转）；
5. 提供 \`php artisan upstream:ping\` 命令用于一键自测上游连通性与可用余额。`;
  }

  if (params.scenario === "dujiao_next") {
    return `你现在是精通新版 Dujiao-Next (Go + Vue) 上游供货协议的资深工程师。以下是我方上游供货站点的完整标准协议凭证、签名规范与自有域名直传核销扩展接口，请协助我完成对接配置或二开定制。

${dualModeBlock}

---

## 一、若选择「模式 B」且使用官方原版 Dujiao-Next 后台（零代码 30 秒直连）
直接在 Dujiao-Next 管理后台进入「站点连接 / 上游管理」新建连接：
- 连接协议：\`Dujiao-Next\`
- 上游站点地址 (Base URL，末尾不加斜杠)：\`${origin}\`
- API Key：\`${params.apiKey}\`
- API Secret：\`${secretDisplay}\`
点击「测试连接」通过后，进入「上游商品同步」一键拉取全部分类、官方模型 SVG 图标与区服 SKU 即可上架！发货 \`payload\` 自带 100% 隐藏无痕白标核销链接 \`${origin}/redeem?code=<卡密>\`。

## 二、若选择「模式 A」在 Dujiao-Next 自有域名内内嵌 \`/redeem\` 零跳转核销页
- 商品同步与自动提卡继续走 Dujiao-Next 原生协议（或在下单请求体可选传 \`"delivery_mode": "code_only"\`）；
- 在你的 Dujiao-Next Go 后端新增 3 个轻量化转发接口（调用上游 \`POST ${origin}/api/reseller/open\` 的 \`redeem_lookup\`、\`redeem_submit\`、\`redeem_poll\`，请求头传 \`X-Api-Key\` 与 \`X-Api-Secret\`），并在 Vue 前端新增 \`/redeem\` 页面，即可让买家 100% 全程留在你自己的域名内完成充值！

## 三、Dujiao-Next 官方 HMAC-SHA256 签名协议规范（二开参考）
1. 每次请求携带 3 个 HTTP 头：
   - \`Dujiao-Next-Api-Key\`: \`${params.apiKey}\`
   - \`Dujiao-Next-Timestamp\`: 当前 Unix 秒级时间戳（允许 ±120 秒偏差）
   - \`Dujiao-Next-Signature\`: 小写十六进制 HMAC-SHA256 签名
2. 签名原文拼接规则（换行符为 \`\\n\`，GET 请求 rawBody 为空串 \`""\`）：
   \`signString = UPPER(METHOD) + "\\n" + PATHNAME + "\\n" + TIMESTAMP + "\\n" + MD5_HEX(RAW_BODY)\`
   \`signature = HMAC_SHA256_HEX(apiSecret, signString)\`
   （注意：\`PATHNAME\` 仅含路径如 \`/api/v1/upstream/products\`，不含 query string）
3. 已实现的全部标准端点：
   - \`POST /api/v1/upstream/ping\` — 连通性与实时 CNY 余额校验
   - \`GET  /api/v1/upstream/categories\` — 获取分类列表（101=ChatGPT, 102=xAI Grok, 103=Gemini/Google One）
   - \`GET  /api/v1/upstream/products?page=1&page_size=50\` — 分页同步全部商品、官方图标与 SKU 价格
   - \`GET  /api/v1/upstream/products/:id\` — 单个商品详情
   - \`POST /api/v1/upstream/orders\` — 幂等下单扣款并秒级返回卡密（支持 \`sku_id\`, \`quantity\`, \`downstream_order_no\`, 可选 \`delivery_mode: "code_only" | "whitelabel_link"\`, 以及公网 HTTPS \`callback_url\` 固定路径 \`/api/v1/upstream/callback\`）
   - \`GET  /api/v1/upstream/orders/:id\` — 订单与已发卡密回查

## 四、当前实时商品与 \`sku_id\` 对照表
${skuTable}`;
  }

  return `你现在是顶尖的数字商品电商运营与高转化发卡网文案专家。我已对接好全自动 AI 官方会员直充货源，请先向我确认我店铺当前使用的买家核销入口地址：
- **第 0 步请先问我**：我采用的是「**模式 A · 自有域名核销页**（如 \`https://我自己的域名/redeem\`，买家全程 0 跳转）」还是「**模式 B · 无痕白标核销页**（\`${origin}/redeem\`，零店名零价格露出）」？

确认核销网址后，请根据下方我的真实拿货成本表与产品优势，帮我一次性生成可直接上架到独角数卡 / 发卡网的：
1. 各主力商品的【高点击率标题 + 建议零售定价（帮我留出合理利润且有竞争力）】
2. 商品详情页【核心卖点介绍 + 买家 3 步自助充值教程（带入我选定的核销入口说明）】
3. 店铺公告与【常见售后 FAQ 话术（含失败自动退卡重兑说明）】

## 一、我方货源核心卖点（请融入文案）
- 免账号密码、免邮箱验证码：买家绝不需要提供自己的 OpenAI / Google / Grok 账号密码，隐私 100% 安全。
- 24 小时全自动 30 秒直充官网：下单自动发放「一次性充值卡密 + 自助核销地址」，打开核销页验证卡密后按页面指引粘贴一次性开通资料，即刻由正规官方独立卡直付官网开通并自动关闭次月续费。
- 正规官方卡段防封：Pro 全系独立新卡一卡一付零关联；ChatGPT 不限账号原注册地（美区/日区老号也能直接充菲律宾/埃及等特惠区，模型权限配额与美区原价 100% 一致，立省几十元）；Grok 需未开过会员的干净新号。
- 售后零风险兜底：若买家凭证粘贴有误导致未充上，系统会自动将卡密退回未使用状态，买家修正凭证后用同一张卡密即可免费重新兑换！

## 二、我的实时批发拿货价目表
${skuTable}`;
}

// 【功能】渲染分销商控制台“一键复制给 AI 自动对接提示词”交互卡片
export function ResellerAiPromptCard({
  siteOrigin,
  apiKey,
  apiSecret,
  onEnsureSecret,
  skus,
}: {
  siteOrigin: string;
  apiKey: string;
  apiSecret: string;
  onEnsureSecret: () => Promise<string | null>;
  skus: PromptSkuInput[];
}) {
  const [scenario, setScenario] = useState<PromptScenario>("universal_json");
  const [embedRealSecret, setEmbedRealSecret] = useState(false);
  const [loadingSecret, setLoadingSecret] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const promptText = useMemo(
    () =>
      generateDownstreamAiPrompt({
        scenario,
        siteOrigin,
        apiKey,
        apiSecret,
        embedRealSecret,
        skus,
      }),
    [scenario, siteOrigin, apiKey, apiSecret, embedRealSecret, skus]
  );

  const handleToggleEmbedSecret = async (next: boolean) => {
    if (!next) {
      setEmbedRealSecret(false);
      return;
    }
    if (apiSecret) {
      setEmbedRealSecret(true);
      return;
    }
    setLoadingSecret(true);
    try {
      const loaded = await onEnsureSecret();
      if (loaded) {
        setEmbedRealSecret(true);
      }
    } finally {
      setLoadingSecret(false);
    }
  };

  const handleCopyPrompt = () => {
    void navigator.clipboard.writeText(promptText);
    setCopiedId("prompt");
    toast.success("已复制完整 AI 对接提示词！直接粘贴给 Cursor / Claude / ChatGPT 即可自动完成对接");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopyEnvSnippet = async () => {
    let secretVal = apiSecret;
    if (!secretVal) {
      setLoadingSecret(true);
      try {
        secretVal = (await onEnsureSecret()) || "";
      } finally {
        setLoadingSecret(false);
      }
    }
    if (!secretVal) return;
    const envBlock = [
      `UPSTREAM_BASE_URL=${siteOrigin}`,
      `UPSTREAM_API_KEY=${apiKey}`,
      `UPSTREAM_API_SECRET=${secretVal}`,
    ].join("\n");
    void navigator.clipboard.writeText(envBlock);
    setCopiedId("env");
    toast.success("已复制 .env 环境变量配置块（含真实密钥，请直接粘入您服务器的 .env 文件）");
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <ConsoleCard className="overflow-hidden border-indigo-200/90 shadow-sm shadow-indigo-950/5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-blue-50/50 to-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs shadow-indigo-600/25">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                AI 一键自动对接提示词（免看文档 · 直接粘给您的 AI）
              </h3>
              <ConsoleBadge tone="indigo">
                <Sparkles className="h-3 w-3" />
                <span>适配 Cursor / Claude Code / Codex / ChatGPT</span>
              </ConsoleBadge>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              已自动写入您的专属网关地址、API Key 与实时全量{" "}
              <strong className="font-mono text-indigo-700">{skus.length}</strong>{" "}
              个商品 SKU 对照表；AI 会先向您提问二选一：
              <strong className="text-indigo-700">
                「模式 A · 自有域名 API 直传核销（买家 0 跳转）」
              </strong>
              或
              <strong className="text-emerald-700">
                「模式 B · 100% 无痕白标核销页（0 前端开发）」
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ConsoleButton
            tone="outline"
            scale="sm"
            disabled={loadingSecret}
            onClick={() => void handleCopyEnvSnippet()}
          >
            {loadingSecret ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : copiedId === "env" ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
            )}
            <span>单独复制 .env 密钥块</span>
          </ConsoleButton>

          <ConsoleButton tone="primary" scale="sm" onClick={handleCopyPrompt}>
            {copiedId === "prompt" ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>
              {copiedId === "prompt"
                ? "已复制！去粘贴给 AI"
                : "一键复制 AI 对接提示词"}
            </span>
          </ConsoleButton>
        </div>
      </div>

      <ConsoleCardBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ConsoleTabs
            value={scenario}
            onValueChange={(v) => setScenario(v as PromptScenario)}
          >
            <ConsoleTabsList>
              <ConsoleTabsTrigger value="universal_json">
                1. 自研发卡网 / TG 机器人（极简通用）
              </ConsoleTabsTrigger>
              <ConsoleTabsTrigger value="dujiaoka_php">
                2. 老版 PHP 独角数卡二开自动拉卡
              </ConsoleTabsTrigger>
              <ConsoleTabsTrigger value="dujiao_next">
                3. 新版 Dujiao-Next 官方协议
              </ConsoleTabsTrigger>
              <ConsoleTabsTrigger value="store_copywriting">
                4. 让 AI 生成上架商品文案 & 定价
              </ConsoleTabsTrigger>
            </ConsoleTabsList>
          </ConsoleTabs>

          {scenario !== "store_copywriting" && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs">
              <ConsoleSwitch
                checked={embedRealSecret}
                disabled={loadingSecret}
                onCheckedChange={(next) => void handleToggleEmbedSecret(next)}
              />
              <span className="text-slate-700">
                在提示词中直接带入明文 Secret
              </span>
              <span className="text-[11px] text-slate-400">
                (仅粘给本地 Cursor / Claude Code 时开启)
              </span>
            </div>
          )}
        </div>

        {embedRealSecret && scenario !== "store_copywriting" && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-800">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              当前提示词内已包含您的真实{" "}
              <code className="font-mono font-semibold">API Secret</code>
              ，仅建议粘贴给本地可信编码工具；若使用公网网页聊天 AI，建议关闭上方开关改用「单独复制 .env 密钥块」。
            </span>
          </div>
        )}

        <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-[#0f172a] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-sky-100">
          {promptText}
        </pre>
      </ConsoleCardBody>
    </ConsoleCard>
  );
}

// 【功能】渲染分销商卡密核销状态与售后自助排查面板（支持批量粘贴任意交付行）
export function ResellerCardStatusInspector({
  externalCodesSeed,
}: {
  externalCodesSeed?: string;
}) {
  const [inputText, setInputText] = useState(externalCodesSeed || "");
  const [querying, setQuerying] = useState(false);
  const [results, setResults] = useState<CardStatusRow[] | null>(null);

  const runInspect = async (overrideInput?: string) => {
    const target = (overrideInput ?? inputText).trim();
    if (!target) {
      toast.error("请先粘贴至少一张 OC- 开头的卡密（支持直接粘贴整行交付文本）");
      return;
    }
    setQuerying(true);
    try {
      const res = await fetch("/api/reseller/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "inspect_cards",
          codes: target,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        items?: CardStatusRow[];
      };
      if (!res.ok) {
        toast.error(data.error || "查询卡密状态失败");
        return;
      }
      const list = data.items ?? [];
      if (list.length === 0) {
        toast.error("未识别到格式合法的 OC- 卡密");
        return;
      }
      setResults(list);
    } catch {
      toast.error("网络请求异常，请重试");
    } finally {
      setQuerying(false);
    }
  };

  return (
    <ConsoleCard>
      <ConsoleCardHeader
        title="卡密核销状态 & 售后自助排查器"
        description="下游买家反馈“没充上”或询问“卡密有没有被用过”？直接粘贴卡密（最多 50 张，支持整行带链接粘贴），实时核查是否已核销、充值目标账号及失败自动退回原因"
      />
      <ConsoleCardBody className="space-y-4 text-xs">
        <div className="flex flex-col gap-3 sm:flex-row">
          <textarea
            rows={3}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="粘贴一张或多张卡密，例如：OC-GPT-PH-XXXX-XXXX-XXXX-XXXX（直接粘贴整段发货内容也可自动识别）"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 p-3 font-mono text-xs text-slate-900 transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
          />
          <div className="flex shrink-0 flex-col justify-between gap-2 sm:w-40">
            <ConsoleButton
              tone="primary"
              scale="md"
              disabled={querying}
              onClick={() => void runInspect()}
              className="h-full min-h-10 w-full"
            >
              {querying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>立即核查状态</span>
            </ConsoleButton>
          </div>
        </div>

        {results && results.length > 0 && (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {results.map((item) => {
              const reg = item.paymentRegion
                ? getRegionDisplayMeta(item.paymentRegion)
                : null;
              return (
                <div
                  key={item.code}
                  className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3">
                    {item.owned && item.serviceCode ? (
                      <WholesaleBrandLogo
                        serviceCode={item.serviceCode}
                        planType={item.planType}
                        size="sm"
                      />
                    ) : (
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                        <KeyRound className="h-4 w-4" />
                      </span>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-xs font-bold text-slate-900">
                          {item.code}
                        </code>
                        {item.planName && (
                          <span className="text-slate-600">
                            {item.planName}{" "}
                            {reg ? `(${reg.flag} ${reg.code})` : ""}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {item.owned ? (
                          <>
                            所属采购单{" "}
                            <span className="font-mono text-slate-700">
                              {item.wsOrderNo}
                            </span>
                            {item.downstreamOrderNo
                              ? ` · 下游单号 ${item.downstreamOrderNo}`
                              : ""}
                            {item.maskedTargetEmail
                              ? ` · 充值账号 ${item.maskedTargetEmail}`
                              : ""}
                            {item.usedAt ? ` · 核销于 ${item.usedAt}` : ""}
                          </>
                        ) : (
                          "该卡密不属于您当前账号的采购订单"
                        )}
                      </div>
                      {item.lastFailureReason && (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            上次核销未成功（卡密已自动退回可重兑）：
                            {item.lastFailureReason}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    {item.stage === "redeemed_succeeded" && (
                      <ConsoleBadge tone="success">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{item.stageLabel}</span>
                      </ConsoleBadge>
                    )}
                    {item.stage === "unused_fresh" && (
                      <ConsoleBadge tone="info">{item.stageLabel}</ConsoleBadge>
                    )}
                    {item.stage === "unused_returned" && (
                      <ConsoleBadge tone="warning">
                        {item.stageLabel}
                      </ConsoleBadge>
                    )}
                    {item.stage === "processing" && (
                      <ConsoleBadge tone="indigo">
                        <Clock className="h-3 w-3" />
                        <span>{item.stageLabel}</span>
                      </ConsoleBadge>
                    )}
                    {(item.stage === "disabled" ||
                      item.stage === "not_owned") && (
                      <ConsoleBadge tone="danger">
                        {item.stageLabel}
                      </ConsoleBadge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ConsoleCardBody>
    </ConsoleCard>
  );
}
