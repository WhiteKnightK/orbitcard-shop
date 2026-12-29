# Orbitcard Shop — 开源轻量 AI 自动代充系统

基于 Next.js 16 + SQLite（`better-sqlite3`）构建的开箱即用 AI 自动代充站点，原生对接 Orbitcard Open API（支持 ChatGPT / Grok / Google One 全系套餐与低价区），无需部署 MySQL 或 Redis。

> **小白 10 分钟全自动开店提示词（AI + EGO 浏览器）**：查看 [TUTORIAL.md](./TUTORIAL.md)
>
> **快捷入口**：[薄荷云 ¥8.8/月 免备案服务器](https://www.boheidc.cn/aff/AVLAPHHO) · [Dynadot 免实名域名](https://www.dynadot.com/zh/) · [Orbitcard 上游注册](https://orbitcard.cc/register/4BMZHFM8FS) · [码支付收款注册](https://mzf.net.cn/r/Z62S0) · [币安买 U 注册（邀请码 `GRO_28502_7WL0S`）](https://www.binance.com/join?ref=GRO_28502_7WL0S) · [EGO 浏览器下载](https://lite.ego.app/)

## 核心特性

1. **高转化双购买模式**
   - **在线扫码直付（先付款、后填凭证激活）**：原生内置标准易支付 V1（MD5）协议，开箱兼容码支付 / 嘟噜支付等平台（支持支付宝与微信按需开关、移动端支付宝官方 HTTPS 通用唤起、固额收款码按金额自动映射、到账秒级回调保存订单）；买家付款成功后按引导一键获取并粘贴 `Session JSON` 即可 30 秒自动开通，凭证填错可免费自助重试。
   - **卡密 / 兑换码核销（闲鱼 / 微信私域零门槛卖货）**：后台支持按「平台 + 套餐 + 地区 + 席位数」一键批量发卡并导出 TXT；SQLite 原子核销防并发双花，上游拒单自动退回卡密。
2. **全自动虚拟卡池与坏卡轮换**
   - 自动挑选余额最高的活跃虚拟卡并按需补款（默认 `+5%` 汇率缓冲），无可用卡自动开新卡；单卡扣款失败自动冷却 30 分钟、自动调用 `refundCard` 将本单补款退回主钱包并轮换下一张卡重试。
3. **精简专业运营后台（直接访问 `/admin`，前台无暴露入口）**
   - **数据概览**：今日 / 近 N 天 / 累计 UV、PV、跑单数、营收、成本、毛利、上游实时美元余额与热门套餐排行。
   - **订单管理 & 卡密发卡**：全量订单检索、上游状态同步、CSV 导出与批量发卡管理。
   - **商品在线改价**：实时拉取上游 `reference_price` 折算人民币成本并自动计算单笔预估毛利，改价保存即时生效。
   - **内置在线客服 & PushPlus 微信推送**：自带跨设备会话找回码，新成交、客户留言及充值异常实时推送到管理员微信。
4. **安全与零隐私留存**
   - 买家账号凭证仅用于提交上游履约，绝不落盘存储；内置管理端防爆破锁定、下单与查单接口滑动窗口限流、Webhook 严格验签（默认 fail-closed）以及禁止全量订单枚举。

## 本地快速启动

```bash
cp .env.example .env.local
# 按需填写 ORBITCARD_API_KEY / ORBITCARD_API_SECRET 与强随机 ADMIN_PASSWORD
npm install
npm run dev
```

- 前台充值页：`http://localhost:3000`
- 运营管理后台：`http://localhost:3000/admin`（生产环境请务必在环境变量设置 `ALLOW_MOCK_PAYMENT=false` 与高强度 `ADMIN_PASSWORD`）
