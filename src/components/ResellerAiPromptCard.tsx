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
    return "| 10001 | ChatGPT Plus (月付) | PH | ¥106.31 | ¥108.00 |";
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

  if (params.scenario === "universal_json") {
    return `你现在是资深全栈工程师。请帮我在当前项目中完整接入「AI 官方会员自动直充上游供货 API」，实现买家付款后自动向上游扣余额拿卡并发货。请直接阅读我项目的现有代码结构并完成代码编写与自测，不要只给伪代码。

## 一、上游连接配置（请写入环境变量 / 配置文件，严禁硬编码到前端）
- 上游网关根地址 (UPSTREAM_BASE_URL): \`${origin}\`
- 统一 JSON 接口地址: \`POST ${origin}/api/reseller/open\`
- 请求头鉴权（每次调用必传）:
  - \`Content-Type: application/json\`
  - \`X-Api-Key: ${params.apiKey}\`
  - \`X-Api-Secret: ${secretDisplay}\`
- 终端买家 100% 无痕白标自助核销页（零上游店名、零价格露出）: \`${origin}/redeem?code=<卡密>\`

## 二、接口协议契约（全部为 POST JSON，超时请设为 >= 15 秒）

### 1. 查询分销钱包可用余额
请求体:
\`\`\`json
{ "action": "balance" }
\`\`\`
成功响应 (HTTP 200):
\`\`\`json
{ "ok": true, "username": "merchant01", "balance": "500.00", "currency": "CNY", "discount_percent": 95 }
\`\`\`

### 2. 查询全量实时在售 SKU 与专属拿货价
请求体:
\`\`\`json
{ "action": "products" }
\`\`\`

### 3. 自动扣款实时提卡发货（核心，天然支持 out_trade_no 幂等防重扣！）
请求体:
\`\`\`json
{
  "action": "purchase",
  "sku_id": ${sampleSkuId},
  "quantity": 1,
  "out_trade_no": "我方系统唯一订单号_必传用于幂等防重扣"
}
\`\`\`
成功响应 (HTTP 200):
\`\`\`json
{
  "ok": true,
  "order_id": 12,
  "order_no": "WS-839201-A1B2C3D4E5",
  "downstream_order_no": "我方系统唯一订单号",
  "amount": "106.31",
  "currency": "CNY",
  "cards": ["OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"],
  "payload": "卡密：OC-GPT-PH-XXXX-XXXX-XXXX-XXXX ｜ 自助充值地址：${origin}/redeem?code=OC-GPT-PH-XXXX-XXXX-XXXX-XXXX",
  "delivered_at": "2026-12-31T12:00:00.000Z"
}
\`\`\`
说明：
- 直接将返回的 \`payload\` 原样展示或发给买家即可（多张卡密时以 \`\\n\` 换行，每行自带一键无痕白标核销链接）。
- 若网络超时重试，请务必传入**相同的 \`out_trade_no\`**：上游会直接幂等返回同一批卡密，绝不会二次扣款！
- 常见错误码：HTTP \`402\` (\`error_code: "insufficient_balance"\` 上游预存余额不足，请触发管理员告警并转待人工补发)；HTTP \`403\` (服务器 IP 未加入上游白名单)；HTTP \`429\` (触发限流，按退避重试)。

### 4. 按订单号回查已出卡密
请求体:
\`\`\`json
{ "action": "order", "out_trade_no": "我方系统唯一订单号" }
\`\`\`

### 5. 售后自助核查卡密核销状态（可接入我方订单详情页或售后机器人）
请求体:
\`\`\`json
{ "action": "card_status", "codes": ["OC-GPT-PH-XXXX-XXXX-XXXX-XXXX"] }
\`\`\`
返回每个卡密的 \`stage\`（\`unused_fresh\` 未核销可用 / \`unused_returned\` 买家上次凭证有误失败已自动退回重兑，含 \`lastFailureReason\` / \`processing\` 正在充值中 / \`redeemed_succeeded\` 已充值成功，含脱敏账号 \`maskedTargetEmail\`）。

## 三、当前实时可售商品 \`sku_id\` 对照表
${skuTable}

## 四、请立即帮我完成以下工作
1. 先检查我当前项目的技术栈、订单支付成功回调逻辑与商品表结构；
2. 封装一个高可靠的上游供货客户端模块（读取环境变量 \`UPSTREAM_BASE_URL\`、\`UPSTREAM_API_KEY\`、\`UPSTREAM_API_SECRET\`，带 15s 超时与基于 \`out_trade_no\` 的安全幂等重试）；
3. 将支付成功的订单按商品绑定的 \`sku_id\` 自动调用 \`purchase\` 取卡并发货给买家，遇到 \`402\` 余额不足时记录明确日志通知管理员；
4. 写一个最小自测命令（调用 \`balance\` 与 \`products\` 验证签名与连通性正常）。`;
  }

  if (params.scenario === "dujiaoka_php") {
    return `你现在是精通 Laravel 与经典版 PHP 独角数卡（assimon/dujiaoka）的高级工程师。请帮我在当前独角数卡（dujiaoka）项目中接入「AI 会员上游实时自动拉卡发货」，无需手搓卡密库存，买家付款后自动从上游实时扣余额提卡并发货。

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
  "out_trade_no": "<独角数卡订单号 order_sn>"
}
\`\`\`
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
- 返回的 \`payload\` 已是独角数卡标准的一行一卡文本（自带 100% 无痕白标买家核销页 \`${origin}/redeem\`）。

## 三、实时商品 \`sku_id\` 对照表
${skuTable}

## 四、请在我当前的 dujiaoka 代码库中完成以下改造
1. 检查当前项目 \`app/Service/OrderProcessService.php\`（及发货相关 Job / Service）的订单完结发货链路；
2. 新增 \`app/Service/UpstreamCardSupplyService.php\`（使用 Guzzle / Laravel Http 客户端，15 秒超时，支持 \`balance()\`、\`purchase(int $skuId, int $qty, string $orderSn)\`、\`cardStatus(array $codes)\`）；
3. 支持在商品映射标识（如商品某配置字段或 \`sku_id\` 映射配置表，例如识别形如 \`UPSTREAM_SKU:10001\` 的配置）命中时，支付回调自动向上游拉取 \`buy_amount\` 张卡密，将返回的 \`payload\` 写入订单发货内容 \`$order->info\` 并将订单置为已完成，同时正常触发独角数卡自带的邮件/页面展示；
4. 若上游返回 HTTP 402（预存余额不足）或网络异常，请保留订单为待处理/异常状态并记录 Laravel 错误日志，切勿吞单；
5. 提供一条 \`php artisan\` 测试命令（如 \`php artisan upstream:ping\`）用于一键打印当前上游连接状态与可用余额。`;
  }

  if (params.scenario === "dujiao_next") {
    return `你现在是精通新版 Dujiao-Next (Go + Vue) 上游供货协议的资深工程师。以下是我方上游供货站点的完整标准协议凭证与签名规范，请协助我完成对接配置、二开扩展或联调排障。

## 一、若使用官方原版 Dujiao-Next 后台（零代码 30 秒直连）
直接在 Dujiao-Next 管理后台进入「站点连接 / 上游管理」新建连接：
- 连接协议：\`Dujiao-Next\`
- 上游站点地址 (Base URL，末尾不加斜杠)：\`${origin}\`
- API Key：\`${params.apiKey}\`
- API Secret：\`${secretDisplay}\`
点击「测试连接」通过后，进入「上游商品同步」一键拉取全部分类、官方模型 SVG 图标与区服 SKU 即可上架！

## 二、若需自定义二开或调试 Dujiao-Next HMAC-SHA256 协议
1. 每次请求需携带 3 个 HTTP 头：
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
   - \`POST /api/v1/upstream/orders\` — 幂等下单扣款并秒级返回卡密（支持 \`sku_id\`, \`quantity\`, \`downstream_order_no\`, 以及公网 HTTPS \`callback_url\` 固定路径 \`/api/v1/upstream/callback\`）
   - \`GET  /api/v1/upstream/orders/:id\` — 订单与已发卡密回查

## 三、当前实时商品与 \`sku_id\` 对照表
${skuTable}`;
  }

  return `你现在是顶尖的数字商品电商运营与高转化发卡网文案专家。我已对接好全自动 AI 官方会员直充货源，请根据下方我的真实拿货成本表与产品优势，帮我一次性生成可直接上架到独角数卡 / 发卡网的：
1. 各主力商品的【高点击率标题 + 建议零售定价（帮我留出合理利润且有竞争力）】
2. 商品详情页【核心卖点介绍 + 买家 3 步无痕自助充值教程】
3. 店铺公告与【常见售后 FAQ 话术（含失败自动退卡重兑说明）】

## 一、我方货源核心卖点（请融入文案）
- 免账号密码、免验证码：买家绝不需要提供自己的 OpenAI / Google / Grok 账号密码，隐私 100% 安全。
- 24 小时全自动 30 秒直充官网：下单自动发放「一次性充值卡密 + 专属无痕自助核销网址 \`${origin}/redeem\`」，打开网址粘贴一次性 Session/Cookie 凭证即刻由正规官方独立卡直付官网开通。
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
              个商品 SKU 对照表，复制粘给您的 AI 即可自动写好全套对接代码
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
