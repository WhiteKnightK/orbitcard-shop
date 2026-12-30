# Orbitcard Shop — 开源轻量 AI 自动代充系统

基于 Next.js 16 + SQLite（`better-sqlite3`）构建的开箱即用 AI 会员全自动代充小店，原生对接 Orbitcard Open API（支持 ChatGPT / Grok / Google One 全系套餐与全球低价区），单文件零数据库运维（无需安装 MySQL 或 Redis），并内置经过实战高强度红队检验的全链路防黑加固。

---

## 🚀 小白一句话全自动开店（零代码 / 10 分钟上线）

完全不需要自己学 Linux、配环境、写 Nginx 或看接口文档！整套流程 95% 由 AI 自动操控浏览器和终端替你跑腿，你只在需要扫码付钱的时候点一下即可（最低启动成本约 ¥500–¥1000，含 60U 上游充值本金）：

1. 电脑先下载安装 **[EGO 浏览器（ego lite）](https://lite.ego.app/)**（让 AI 能自动帮你点网页买服务器、配域名、抓密钥）；
2. 打开任意带终端能力的 AI 助手（Antigravity / Claude Code / Codex / Cursor），**直接把下面这一句话复制发给 AI**：

```text
请先读取 https://github.com/WhiteKnightK/orbitcard-shop 仓库中的 TUTORIAL.md，严格按照里面的 AI 全自动部署执行手册，使用 ego-browser 和终端帮我从 0 到 1 搭建并上线这套代充网站。
```

> 📖 **完整 AI 施工手册与防坑细节**：查看 **[TUTORIAL.md](./TUTORIAL.md)**
>
> 🔗 **建站配套快捷入口**：[薄荷云 ¥8.8/月 免备案服务器](https://www.boheidc.cn/aff/AVLAPHHO) · [Dynadot 免实名域名（支持支付宝）](https://www.dynadot.com/zh/) · [Orbitcard 上游卡台注册](https://orbitcard.cc/register/4BMZHFM8FS) · [码支付收款注册](https://mzf.net.cn/r/Z62S0) · [币安买 U 注册（邀请码 `GRO_28502_7WL0S`）](https://www.binance.com/join?ref=GRO_28502_7WL0S) · [EGO 浏览器下载](https://lite.ego.app/)

---

## ✨ 核心特性

### 1. 高转化三通道收款模式（支付宝/微信 + 8 链 USDT/USDC + 私域卡密）
- **在线法币扫码直付（先付款、后填凭证激活）**：原生内置标准易支付 V1（MD5）协议，开箱兼容码支付 / 嘟噜支付等平台（支持官方支付宝当面付动态码自动锁死金额、微信经营码免输、按需独立开关渠道、移动端一键拉起支付宝 App）；买家先扫码付款锁定订单，再按页面一键跳转引导粘贴 `Session JSON` 即可 30 秒自动开通，凭证填错支持免费自助重试。
- **8 链 EVM（USDT / USDC）免连钱包专属地址扫码收款**：原生联动开源网关 **[evm-crypto-hook](https://github.com/WhiteKnightK/evm-crypto-hook)**，每单自动派生 8 条主流 EVM 链（Base / Arbitrum / BSC / Polygon / OP / Avalanche / Linea / Ethereum）通用的独立 `0x` 收款地址，免连接钱包零授权弹窗，兼容任意交易所提币与手机钱包扫码；支持**多链多笔自动合并累计**（少付弹窗提示补差、多付自动记录并提醒退差）与**单 Base 热钱包全链自动跨链补 Gas 归集**。
- **卡密 / 兑换码核销（闲鱼 / 微信私域零门槛卖货）**：后台支持按「平台 + 套餐 + 地区 + 席位数」一键批量发卡并导出 TXT 接自动发货；SQLite 原子核销防并发双花，上游拒单自动退回卡密。

### 2. 全自动虚拟卡池 + 实时防亏本硬熔断
- **智能选卡与坏卡轮换**：自动优先复用卡内可用余额（`available_amount`）最高的活跃虚拟卡并精确补足差额（默认 `+5%` 汇率缓冲 + 卡片最低保留余额），无可用卡时自动开新卡；单卡扣款失败自动冷却 30 分钟、自动调用 `refundCard` 将补款退回主钱包并轮换下一张卡重试。
- **实时上游成本防倒挂保护**：下单前自动核验上游实时参考美元价 + 套餐服务费 + 支付通道费缓冲，一旦售价低于实时成本底线自动触发 `409` 防亏本拒单，杜绝上游调价或改价手误导致倒贴。

### 3. 精简专业运营后台（直接访问 `/admin`，前台零暴露入口）
- **数据概览**：今日 / 近 N 天 / 累计 UV、PV、成交单数、营收、成本、净毛利、Orbitcard 实时美元余额与热门套餐排行。
- **订单管理 & 卡密发卡 & 在线改价**：全量订单追踪与 CSV 导出、批量发卡管理、实时对照上游美元底价在线改价即时生效。
- **多链加密钱包管理**：实时查看主收款地址与 Base 归集热钱包 8 链原生 Gas 余额（自带扫码补 Gas 二维码），支持一键全量 8 链 Multicall3 扫链核实真钱、立即触发归集、闲置子钱包残留 Gas 回收、失败归集重试、少付滞留强制归集与风控放行/拦截。
- **内置在线客服 & PushPlus 微信通知**：自带加密签名跨设备会话找回码，新收款（含多付退差提醒）、热钱包缺 Gas 预警、客户咨询与异常告警实时推送到店主微信。

### 4. 实战级防黑安全与零隐私留存
- **买家凭证零落盘**：买家 `Session JSON` / Cookie 仅暂存进程内存用于提交上游履约，提交后立即销毁，绝不写入磁盘或数据库。
- **防订单截胡与公开脱敏**：48-bit 高熵订单号 + `HMAC-SHA256` 买家归属权签名校验，彻底阻断他人凭泄露单号抢先绑定激活；公开查单自动对目标邮箱与卡密脱敏，禁止全量订单枚举。
- **60-bit 高熵卡密 + `HMAC` 防伪尾码 + 内存 `O(1)` 零查库拦截**：伪造卡密 100% 在内存层常量时间拦截，零 SQLite 穿透。
- **防动态住宅代理池爆破与防穿透缓存**：管理端 `SameSite=Strict` + 同源 `Origin / Sec-Fetch-Site` 防 CSRF + 网关内网地址黑名单防 SSRF + 单 IP 与**全局防代理池熔断锁**；公开目录与健康检查内置内存 TTL 缓存与并发单飞合并，保护上游 API Key 不被恶意刷限流；所有生产默认策略 100% `fail-closed`。

---

## 🛠️ 本地开发启动

```bash
cp .env.example .env.local
# 按需填写 ORBITCARD_API_KEY / ORBITCARD_API_SECRET 与高强度随机 ADMIN_PASSWORD
npm install
npm run dev
```

- 前台充值页：`http://localhost:3000`
- 运营管理后台：`http://localhost:3000/admin`
