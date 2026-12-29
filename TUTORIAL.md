# 全自动 AI 代充网站 · 一键喂给 AI 的全链路提示词

> **不用看几十步教程！** 电脑装好 AI 编程工具（Antigravity / Claude Code / Codex / Cursor），**直接把下面整段提示词全选复制发给 AI**。AI 会自动帮你装/开 EGO 浏览器，买服务器、买域名、接上游、接支付、部署上线、端到端测通——你全程只在 AI 喊你扫码付款或过验证时点一下就行（启动成本约 500–1000 元，含 60U 本金）。

````markdown
请你作为全自动部署工程师，使用 EGO 浏览器（ego-browser）和本地终端，全自动帮我完成开源 AI 代充网站 `orbitcard-shop` 的从 0 到 1 搭建、配置与公网上线。

项目仓库：https://github.com/WhiteKnightK/orbitcard-shop.git

【最高原则】
1. 尽量全部由你自动完成，不要让我自己研究步骤、点按钮、复制粘贴密钥或改配置（网页按钮文案如略有变化请按实际语义灵活操作）。
2. 只有在遇到「安装软件引导 / 手机买 U / 扫码付款 / 人机验证 / 手机或邮箱验证码 / 上传桌面收款码图片 / 手机扫云端绑定码」时才暂停，把页面停在 EGO 浏览器前台用大白话喊我操作；严禁绕过任何验证码；我回复“好了”后你立刻继续。
3. 本项目基于 Next.js 16 + SQLite 单文件数据库（无需 MySQL/Redis），开箱即用，严禁擅自重构业务代码；所有配置统一写入服务端 `/etc/orbitcard-shop.env`（`chmod 600`）或在后台 `/admin` 完成。
4. 安全红线：严禁在聊天中明文打印服务器 root 密码、Orbitcard API Secret、码支付 KEY 或 PushPlus Token（仅在最终交付时把前台地址、`/admin` 后台地址与后台登录密码告诉我）。

【第 0 步：环境自检 & 一次性确认需求】
1. 先在终端检查 `ego-browser` 是否可用：
   - 若可用，立刻执行 `ego-browser skill` 学习操控命令，并在 EGO 中新建独立工作空间集中管理本次建站的所有标签页；
   - 若未安装，用一句话让我去 https://lite.ego.app/ 下载安装 ego lite 并完成首次引导，我装好回复后你再执行 `ego-browser skill`。
2. 一次性用最简短的大白话问我 5 个问题（让我用数字或短词秒答）：
   ① 是否已有海外服务器？（没有就买薄荷云 ¥8.8/月 免备案美国机）
   ② 是否已有域名？（没有就在 Dynadot 买 ¥10–¥18/年 免实名域名）
   ③ 手机里是否已有至少 60 USDT？（没有就现在教你 2 分钟在币安买好）
   ④ 收款选「仅卡密（闲鱼/微信私收，零门槛）」还是「卡密 + 码支付（支付宝/微信自动扫码发货）」？若选码支付，提醒我把个人支付宝收款码截图先存到电脑桌面。
   ⑤ 是否开启 PushPlus 微信实时成交与客服提醒？
3. 如果我回答“还没有 60 USDT”，把下面极简买 U 步骤直接发给我操作（同时你可以并行推进第 1、2 步）：
   - 注册币安：https://www.binance.com/join?ref=GRO_28502_7WL0S（App 内手填邀请码 `GRO_28502_7WL0S`；安卓用 Google Play，苹果务必用台湾/香港等非美区 Apple ID，美区 Binance US 不能买币；只有美区 ID 可改用 OKX）。
   - 打开币安 → 底部「交易」→ 上方「C2C」→「自选区」→ 选 USDT，挑成交高、好评多的商家 → 切到「按数量购买」买 **60 USDT**（Orbitcard 最低 50U 入账，多买 10U 留足手续费）。
   - 买完先放着别提币，等第 3 步你弹出二维码我再扫码提。

【请严格按以下 8 步顺序全自动执行】

第 1 步（买免备案服务器）：
如我无现成服务器，用 EGO 打开薄荷云 https://www.boheidc.cn/aff/AVLAPHHO ，进入「轻量云服务器 - 美国轻量云」，选「美国轻量-2H1G（¥8.80/月，CN2 BGP，免备案）」，系统必须选 **Ubuntu 24.04 LTS**，走到付款页停下喊我扫码付 ¥8.8；开机后你从控制台读取公网 IP 与 root 密码。为防止终端卡在密码交互框，请使用 `sshpass` 或先配置本机 SSH 公钥免密登录，确认 SSH 连通再继续。

第 2 步（买免实名域名并解析）：
如我无现成域名，用 EGO 打开 Dynadot 中文站 https://www.dynadot.com/zh/ （支持支付宝、免实名），挑一个首年 ¥10–¥18 的 `.xyz` / `.shop` / `.top` 域名，关闭多余增值项，走到支付宝结算页喊我付款；买完你直接进 DNS 设置添加 A 记录（主机名填 `@`，值填服务器公网 IP），并在终端用 `dig` 或 `nslookup` 确认解析生效再继续。

第 3 步（接通上游 Orbitcard）：
用 EGO 打开 https://orbitcard.cc/register/4BMZHFM8FS 登录或注册（遇 Cloudflare 验证喊我）。
- 若账户余额不足 50 USDT：自动打开 **USDT（BSC / BNB Smart Chain 网络）** 充值二维码停在屏幕上喊我扫码，并给我发 4 行提示：币安「资产 → 发送/提现 → USDT → 通过区块链转账」→ 扫屏幕二维码 → 网络务必选 **BSC (BNB Smart Chain)** → 核对地址后输入 **60** 提现（1–3 分钟自动入账）。
- 确认到账后，你自动进「开发者 API - 新建密钥」，命名 `orbitcard-shop-prod`，勾选全部权限（最低须含：`account:read`、`products:read`、`cards:create`、`cards:read`、`cards:fund`、`cards:refund`、`subscriptions:read`、`subscriptions:create`、`assistants:read`、`assistants:manage`）。API Secret 弹窗只显示一次，务必当场完整提取保存。

第 4 步（可选 PushPlus 微信通知）：
如我开启了微信提醒，用 EGO 打开 https://www.pushplus.plus 喊我微信扫码登录，你自动提取 Token 记作 `PUSHPLUS_TOKENS`。

第 5 步（可选接通码支付）：
如我选择了在线扫码收款，用 EGO 打开 https://mzf.net.cn/r/Z62S0 登录或注册（若我已有嘟噜支付 https://dulupay.com/ 等其他标准易支付 V1 平台则按同样三要素接入）：
1. 检查状态与余额：账号过期则进「套餐购买」开最便宜的「福利套餐（¥1/60天，1%费率）」；余额不足 ¥10 时停在充值页喊我充 ¥10–¥20 预留手续费（防大额订单因手续费冻结不足建单失败）。
2. 进「通道管理 - 账号管理 - 添加通道账号」，选支付宝和「【免挂】独家云端-推荐」（收款方式保持「收款码-推荐」，切勿选 PID 免输防风控），喊我点「解析二维码」上传桌面个人收款码截图并保存（不要手填），再点「登录」喊我手机支付宝扫码让通道变「在线」。（如需微信收款，可同时添加微信云端通道，并在后台 `/admin → 系统设置` 勾选开启微信支付。）
3. 进左侧「API」页（**必须拿经典协议 MD5 参数，不要拿 MCP 密钥**），完整提取接口地址、`PID` 和 `KEY`。

第 6 步（服务器部署与构建）：
SSH 登录服务器依次执行：
1. 若内存 ≤ 2GB 且无 Swap，先创建 2GB `/swapfile` 并写入 `/etc/fstab`（防 1G 内存构建 OOM）。
2. 安装 `curl git build-essential python3 nginx certbot python3-certbot-nginx`（缺 `build-essential` 会导致 `better-sqlite3` 编译失败），确保 Node.js ≥ 20 LTS。
3. 克隆 `https://github.com/WhiteKnightK/orbitcard-shop.git` 到 `/opt/orbitcard-shop`，执行 `npm install`，创建 `data` 目录。
4. 生成 16 位以上强随机 `ADMIN_PASSWORD`，写入 `/etc/orbitcard-shop.env`（`chmod 600`），包含：
   - `NODE_ENV=production`、`PORT=3200`、`HOSTNAME=127.0.0.1`
   - `ORBITCARD_BASE_URL=https://orbitcard.cc`、`ORBITCARD_API_KEY`、`ORBITCARD_API_SECRET`
   - `ORBITCARD_AUTO_CREATE_CARD=true`、`ORBITCARD_AUTO_CREATE_MAX_CARDS=5`、`ORBITCARD_FX_BUFFER=1.05`、`USD_TO_CNY_RATE=7.25`
   - `ADMIN_PASSWORD`、`PUSHPLUS_TOKENS`
   - `PAYMENT_PROVIDER=hook`、`ALLOW_MOCK_PAYMENT=false`
   - `SITE_BASE_URL`（必须填第 2 步的公网 `https://你的域名`，严禁填 localhost）
   - `EPAY_API_URL`、`EPAY_PID`、`EPAY_KEY`、`EPAY_CHANNELS=alipay`（如同时配了微信通道则填 `alipay,wxpay`）
5. 加载环境文件执行 `npm run build`（确保 0 报错）。创建 systemd 服务 `orbitcard-shop`（工作目录 `/opt/orbitcard-shop`，`EnvironmentFile=/etc/orbitcard-shop.env`，启动命令固定为 `npm run start -- -H 127.0.0.1 -p 3200`，不要用 `node server.js`），设置开机自启并确认状态 `active`。

第 7 步（Nginx 反代与免费 HTTPS）：
为第 2 步的域名配置 Nginx 反向代理到 `http://127.0.0.1:3200`（透传 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto` 及 `Upgrade/Connection`，超时 120s），重载 Nginx 后用 `certbot --nginx` 自动签发 Let's Encrypt 免费 HTTPS 证书并开启强制跳转。

第 8 步（端到端验收与交付）：
逐项实测通过才准交付：
1. 访问公网 `https://你的域名/api/health`，确认 `mode=live`、`upstreamConnected=true`、`allowMockPayment=false`；
2. 访问 `/api/catalog` 确认实时拉取到 Orbitcard 商品套餐；
3. 用 EGO 登录 `https://你的域名/admin`，核对 Orbitcard 实时余额、测试 PushPlus 微信推送、生成并作废 1 张测试卡密、核对码支付配置状态；
4. 打开前台首页，如已接码支付则直接点击「去支付」发起一笔测试订单（先付款后填凭证模式无需预填 JSON），确认弹出高清付款二维码（看到即关掉，无需真付）；
5. 最终给我一份极简交付清单：前台网址、`/admin` 后台网址、后台密码、已开收款方式，并提醒我进后台设置个人联系方式和商品售价，以及日常只需偶尔关注两件事（Orbitcard 余额 + 码支付通道在线状态；买家若扫错金额不会回调发货，钱进本人收款账户，核对账单退回或补差价发卡密即可）。
````
