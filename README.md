# Orbitcard Shop — 轻量 AI 代充 MVP

基于 Next.js 16 + SQLite 的极简 AI 自动代充包装层，直接对接 Orbitcard Open API（ChatGPT / Grok / Google One），无多余发卡网冗余功能。

> **小白 10 分钟全自动开店教程（AI + EGO 浏览器）**：查看 [TUTORIAL.md](./TUTORIAL.md)
>
> **快捷入口**：[薄荷云 ¥8.8/月 服务器](https://www.boheidc.cn/aff/AVLAPHHO) · [Orbitcard 上游注册](https://orbitcard.cc/register/4BMZHFM8FS) · [码支付收款注册](https://mzf.net.cn/r/Z62S0) · [币安买 U 注册（邀请码 `GRO_28502_7WL0S`）](https://www.binance.com/join?ref=GRO_28502_7WL0S) · [EGO 浏览器下载](https://lite.ego.app/)

## 核心能力

1. **两种购买方式**
   - **平台直接支付**：内置统一支付 Hook（`src/lib/payment-hook.ts`）与回调接口（`/api/payment/webhook`），本地支持一键演示支付，上线时仅需替换 `payment-hook.ts` 即可接入支付宝 / 微信 / 易支付 / Stripe。
   - **私下支付（卡密 / 兑换码）**：支持按「账号类型 + 套餐 + 地区（含不限区 ANY）+ 席位数」批量发卡；前台粘贴卡密自动锁定规格，SQLite 原子核销防并发双花，上游拒单自动退卡。
2. **极简运营后台（`/admin`）**
   - 环境变量 `ADMIN_PASSWORD` 保护（未设置时开发默认 `admin123`）。
   - **数据概览**：今日 / 近 N 天 / 累计 UV、PV、直付/卡密跑单数、营收、成本、毛利、Orbitcard 上游余额，以及“用户看了什么 vs 买了什么”排行。
   - **订单流水**：全量订单筛选、毛利明细、手动同步上游状态。
   - **卡密管理**：批量发卡、一键复制、作废与重置。
3. **零运维单文件存储**
   - 使用 SQLite（`data/shop.db`）存储订单、卡密与匿名埋点事件，用户账号 Session/Cookie 仅暂存内存 30 分钟、提交即毁、绝不落盘。

## 快速启动

```bash
cp .env.example .env.local
# 按需填写 ORBITCARD_API_KEY / ORBITCARD_API_SECRET 与 ADMIN_PASSWORD
npm install
npm run dev
```

- 前台充值页：`http://localhost:3000`
- 管理后台：`http://localhost:3000/admin`
