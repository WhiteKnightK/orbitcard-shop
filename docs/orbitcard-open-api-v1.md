# Orbitcard Open API

版本：V1

格式：JSON over HTTPS

签名：HMAC-SHA256

## 基础信息

- Base URL：`https://orbitcard.cc`
- 所有接口均使用 `POST`。
- 请求为 `application/json`，不接受 URL Query。
- 所有金额都以十进制定点**字符串**传递，例如 `"100.00"`。
- 每个响应均使用统一信封：`{ "code": 0, "msg": "ok", "data": {} }`。

## 认证与签名

### 公共请求头

| Header | 要求 | 说明 |
| --- | --- | --- |
| `X-API-Key` | 必填 | 在开发者页面创建的完整 API Key。 |
| `X-Timestamp` | 必填 | UTC Unix 秒；服务端允许 ±300 秒误差。 |
| `X-Nonce` | 必填 | 16–128 位 URL-safe 随机字符串；同一 Key 下 10 分钟内不得重复。 |
| `X-Signature` | 必填 | Canonical Request 的 HMAC-SHA256 小写十六进制摘要。 |
| `Idempotency-Key` | 按接口 | 写操作必填，8–128 字节；参与签名。 |

### Canonical Request

按以下 **10 行**严格拼接，末尾不要添加换行。即使没有 Query，空行也必须保留。

```text
ORBITCARD-HMAC-SHA256-V1
{api_key}
{timestamp}
{nonce}
{method}
{host}
{path}
{query}
{sha256_hex(raw_body)}
{idempotency_key}
```

## 接口目录

| 分类 | 接口 | Path | Scope | 幂等键 |
| --- | --- | --- | --- | --- |
| 账户与产品 | 获取账号余额 | `/api/open/v1/getAccountBalance` | `account:read` | 否 |
| 账户与产品 | 获取卡产品码 | `/api/open/v1/getProductCode` | `products:read` | 否 |
| 卡生命周期 | 申请卡 / 批量开卡 | `/api/open/v1/createCard` | `cards:create` | 是 |
| 卡生命周期 | 卡详情 | `/api/open/v1/cardDetail` | `cards:read` | 否 |
| 卡生命周期 | 冻结 / 解冻卡 | `/api/open/v1/freezeCard` | `cards:manage` | 是 |
| 卡生命周期 | 删卡 | `/api/open/v1/deleteCard` | `cards:manage` | 是 |
| 卡生命周期 | 卡列表 | `/api/open/v1/getCardList` | `cards:read` | 否 |
| 储值资金 | 卡充值 | `/api/open/v1/rechargeCard` | `cards:fund` | 是 |
| 储值资金 | 卡退款 | `/api/open/v1/refundCard` | `cards:fund` | 是 |
| 交易数据 | 交易记录 | `/api/open/v1/cardTransaction` | `transactions:read` | 否 |
| 交易数据 | 获取卡流水 | `/api/open/v1/getCardFlow` | `transactions:read` | 否 |

详见同目录 [orbitcard-subscription-api-v1.md](./orbitcard-subscription-api-v1.md)。
