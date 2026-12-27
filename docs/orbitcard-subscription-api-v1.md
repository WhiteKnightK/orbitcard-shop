# Orbitcard 订阅充值 API V1

本接口支持 ChatGPT、Grok 与 Google One / Gemini，共用订单、鉴权和费用流水，通过 `service_code` 区分服务。

## 接口与权限

| Path | Scope | 请求体 |
| --- | --- | --- |
| `/api/open/v1/getSubscriptionPlans` | `subscriptions:read` | `{}` 默认 GPT；`{"service_code":"grok"|"google-one"|"all"}` |
| `/api/open/v1/getSubscriptionCatalog` | `subscriptions:read` | 同上 |
| `/api/open/v1/getSubscriptionPaymentRegions` | `subscriptions:read` | `{"plan_type":"gpt-plus"}` |
| `/api/open/v1/createSubscription` | `subscriptions:create` | 必填 `Idempotency-Key` |
| `/api/open/v1/getSubscription` | `subscriptions:read` | `{"task_no"}` / `{"client_order_no"}` / `{"orderId"}` 三选一 |
| `/api/open/v1/getSubscriptionList` | `subscriptions:read` | `{"page":1,"page_size":20,"status":"succeeded","plan_type":"gpt-plus","service_code":"all"}` |
| `/api/open/v1/getAccountBalance` | `account:read` | `{}` |

## 小助手接口

| Path | Scope | 参数 |
| --- | --- | --- |
| `/api/open/v1/assistants/gpt/session` | `assistants:read` | `session` |
| `/api/open/v1/assistants/gpt/upgrade-price` | `assistants:read` | `session`, `targetPlan` |
| `/api/open/v1/assistants/gpt/auto-renewal` | `assistants:manage` | `session`, `accountId`, `enabled` |
| `/api/open/v1/assistants/gpt/billing-portal` | `assistants:manage` | `session` |
| `/api/open/v1/assistants/gpt/latest-session` | `assistants:manage` | `session` |

## 关键约束

- 默认处理中 API 订单并发上限：5（超出报 `59016`）。
- 订阅成功判定：以 `getSubscription` 返回 `subscription_succeeded === true` 且 `status === "succeeded"` 为准。
- 人机验证：`stage === "awaiting_captcha"` 且 `captcha.status === "pending"` 时，通过 `window.open(captcha.url, '_blank', 'noopener,noreferrer')` 让用户完成验证，不得使用 iframe，不得持久化验证链接。
- Google One / Gemini 扩展下载：`https://file.orbitcard.cc/extensions/google-cookie.zip`。
