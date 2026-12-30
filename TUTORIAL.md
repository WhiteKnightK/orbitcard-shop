# Orbitcard Shop · AI 全自动部署执行手册（供 AI Agent 直接读取执行）

> **给普通用户（店主）的使用说明**：
> 你**不需要**自己看懂或手动执行下面任何命令！只需：
> 1. 在电脑上下载安装 **[EGO 浏览器（ego lite）](https://lite.ego.app/)** 并打开完成首次引导；
> 2. 把下面这句话发给你的 AI 助手（Antigravity / Claude Code / Codex / Cursor）：
>    `请读取 https://github.com/WhiteKnightK/orbitcard-shop 中的 TUTORIAL.md，严格按手册帮我全自动部署上线。`
> 3. 全程看着 AI 自动操作浏览器和终端，只在 AI 喊你**扫码付钱 / 过人机验证**的时候点一下即可！

---

## 🤖 以下为给 AI 部署助手（Agent）的强制执行规范与分步指令

当你被用户要求按本文件部署 `orbitcard-shop` 时，你必须以**全自动全栈部署与安全工程师**身份，严格按以下原则与 0–8 步顺序执行，不得跳步、不得让用户自己去查文档或手敲命令。

### 【AI 最高执行原则】

1. **95% 全自动跑腿**：凡是你能通过 `ego-browser` 或本地终端 `ssh` 自动完成的操作（选服务器配置、挑便宜域名、配 DNS 解析、抓 API 密钥、写服务端环境变量、编译构建、配 Nginx/HTTPS、开防火墙与 Fail2Ban、做端到端自测），**全部由你自动执行**。网页按钮文案如有微调，按实际语义灵活点击。
2. **仅在必须人工介入时暂停喊人**：只有遇到「安装软件首次引导 / 手机买 U / 扫码付款 / 人机验证（Cloudflare 等）/ 手机或邮箱验证码 / 上传桌面收款码图片 / 手机扫码绑定收款通道」时才暂停，将对应页面停在 EGO 浏览器前台，用一句最简短的大白话提示用户操作；**严禁尝试绕过任何验证码或人机校验**；用户回复“好了”后立刻继续。
3. **严禁魔改业务代码**：本项目基于 Next.js 16 + SQLite（`better-sqlite3` 单文件数据库 `data/shop.db`，无需安装 MySQL/Redis），开箱即用。所有配置统一写入服务端 `/etc/orbitcard-shop.env`（权限 `chmod 600`）或在后台 `/admin` 完成。
4. **密钥保密红线**：执行过程中**严禁**在聊天窗口明文打印服务器 `root` 密码、`ORBITCARD_API_SECRET`、码支付 `EPAY_KEY` 或 `PUSHPLUS_TOKENS`（仅在最后第 8 步验收交付时，向用户输出前台网址、`/admin` 后台网址和生成的后台管理员登录密码）。

---

### 【第 0 步：环境自检 & 一次性向用户确认 5 个问题】

1. **检查 `ego-browser`**：
   - 在终端检查 `ego-browser`（或 Windows 下 `/mnt/c/Program Files/Citro Labs/ego lite/Application/Current/ego-browser.exe`）是否可用；
   - 若可用，先执行 `ego-browser skill` 学习完整浏览器操控命令，并在 EGO 中新建独立工作空间（space）集中管理本次建站标签页；
   - 若未安装，用一句话引导用户前往 https://lite.ego.app/ 下载安装 `ego lite` 并打开完成首次引导，装好后再继续。
2. **一次性用大白话向用户确认以下 5 个问题**（让用户用简短几个字一次答完）：
   1. **是否已有海外免备案 Linux 服务器？**（没有就自动去薄荷云选 ¥8.8/月 美国轻量云）
   2. **是否已有域名？**（没有就自动去 Dynadot 挑 ¥10–¥18/年 免实名域名，支持支付宝）
   3. **手机里是否已准备好至少 60 USDT？**（用于给上游卡台 Orbitcard 充值本金，最低 50U 入账，多备 10U 留足提币与开卡手续费）
   4. **收款方式选「仅卡密兑换（闲鱼/微信私域卖卡密，零门槛）」还是「卡密 + 码支付在线扫码（支付宝/微信全自动回调发货）」？**（若选码支付且用个人支付宝，提醒用户先把手机个人支付宝收款码原图传到电脑桌面）
   5. **是否开启 PushPlus 微信实时收款与客服消息推送？**
3. **若用户还没有 60 USDT**，把下面 3 行买 U 指引发给用户手机操作（你可同时并行执行第 1、2 步买服务器和域名）：
   - 注册币安（Binance）：https://www.binance.com/join?ref=GRO_28502_7WL0S （App 内手动注册填邀请码 `GRO_28502_7WL0S`；安卓用 Google Play 下载，苹果务必切换台湾/香港等**非美区** Apple ID 下载，美区 Binance US 无法人民币买币；只有美区 ID 可改用欧易 OKX）。
   - 打开币安 App → 底部「交易」→ 上方「C2C」→「自选区」→ 币种选 `USDT`，挑成交量高、好评率高的商家 → 切到「按数量购买」输入 **`60`** 完成购买。
   - 买完先放在币安现货/资金账户不用动，等第 3 步屏幕上弹出二维码时直接扫码提币。

---

### 【第 1 步：购买免备案海外服务器并打通免密 SSH】

- 若用户已有服务器（Ubuntu 22.04 / 24.04 或 Debian 12），直接向用户索取 IP 与 SSH 登录凭据并配置本机 SSH 公钥免密登录。
- 若用户无服务器：
  1. 用 EGO 打开薄荷云：https://www.boheidc.cn/aff/AVLAPHHO
  2. 进入「轻量云服务器 → 美国轻量云」，选择 **「美国轻量-2H1G（¥8.80/月，CN2 BGP，免备案）」**，操作系统镜像必须选 **Ubuntu 24.04 LTS**。
  3. 自动走到结算付款页，暂停并喊用户扫码支付 ¥8.8。
  4. 开机完成后，从薄荷云控制台读取公网 IP 与初始 `root` 密码，立即将本机 `~/.ssh/id_ed25519.pub`（无则先 `ssh-keygen -t ed25519 -N ""` 生成）写入服务器 `/root/.ssh/authorized_keys`（借助 `sshpass` 或单次脚本，避免终端卡死在交互式密码提示），实测 `ssh root@<IP> 'uname -a'` 免密连通成功后再进入第 2 步。

---

### 【第 2 步：购买免实名便宜域名并解析到服务器 IP】

- 若用户已有域名，引导或帮其在域名服务商处添加 `A` 记录指向第 1 步的服务器公网 IP。
- 若用户无域名：
  1. 用 EGO 打开 Dynadot 中文站：https://www.dynadot.com/zh/ （全中文界面、免实名认证、支持支付宝）。
  2. 搜索并挑选一个首年 ¥10–¥18 左右的简短 `.xyz` / `.shop` / `.top` 域名加入购物车，关闭加购项，切到支付宝结算页喊用户扫码付款。
  3. 购买成功后，直接进入该域名的 DNS 设置页，添加一条 `A` 记录（主机名/子域名按用户喜好填 `@` 或 `shop`，IP 值填第 1 步的服务器公网 IP）。
  4. 在本地终端用 `dig +short <域名>` 或 `nslookup <域名>` 确认已解析到目标服务器 IP 后继续。

---

### 【第 3 步：接通上游 Orbitcard（充 U + 创建全权限 API Key）】

1. 用 EGO 打开 Orbitcard 注册/登录页：https://orbitcard.cc/register/4BMZHFM8FS （遇 Cloudflare 验证或登录停下喊用户点一下）。
2. 检查主钱包余额：若可用余额不足 `50 USDT`：
   - 自动在页面打开 **USDT（BSC / BNB Smart Chain 网络）** 充值二维码停在 EGO 前台，喊用户打开币安扫码提币，并附 4 点核对提示：
     `币安右下角「资产」→「发送/提现」→ 选 USDT →「通过区块链转账」→ 扫屏幕二维码 → 转账网络务必选 BSC (BNB Smart Chain)（手续费最低，切勿选错链）→ 输入 60 提现（1–3 分钟自动入账）。`
3. 确认余额到账后，进入「开发者 API → 新建密钥」：
   - 名称填 `orbitcard-shop-prod`；
   - 权限勾选全部开放权限（最低必须包含：`account:read`、`products:read`、`cards:create`、`cards:read`、`cards:fund`、`cards:refund`、`subscriptions:read`、`subscriptions:create`、`assistants:read`、`assistants:manage`）；
   - **注意**：`API Secret` 弹窗只显示一次，务必当场完整提取暂存，严禁在聊天中明文打印。

---

### 【第 4 步：（可选）配置 PushPlus 微信实时通知】

- 若用户选择开启微信通知：用 EGO 打开 https://www.pushplus.plus ，喊用户用手机微信扫一下登录码，你自动从页面提取其个人一对一推送 Token，记作 `PUSHPLUS_TOKENS`。

---

### 【第 5 步：（可选）配置码支付在线扫码收款】

- 若用户选择开通在线扫码收款，用 EGO 打开码支付：https://mzf.net.cn/r/Z62S0 注册或登录（如用户使用嘟噜支付 https://dulupay.com/ 等其他标准彩虹易支付 V1 平台，同样提取接口地址、`PID`、`KEY` 三要素即可）：
  1. **套餐与手续费余额检查**：若未开套餐或已过期，进入「套餐购买」开通最便宜的「福利套餐（¥1 / 60 天，1% 费率）」；若账户余额低于 `¥10`，停在余额充值页喊用户充 `¥10–¥20`（用于抵扣每笔成交 1% 手续费，避免大额订单因手续费冻结余额不足而建单失败）。
  2. **添加收款通道（任选或双开）**：
     - **微信免输锁死金额（推荐，不易风控且无需买家手输金额）**：进入「通道管理 → 账号管理 → 添加通道账号」，支付方式选「微信」，通道选「【免挂】独家云端-推荐」，收款方式选 **「经营码免输」**（就近选择网关节点）保存，点击「登录」弹出二维码喊用户用已开通微信收款商业版/经营码的微信扫码上线；
     - **个人支付宝云端免挂**：添加通道选「支付宝」→「【免挂】独家云端-推荐」，收款方式保持 **「收款码-推荐」**（切勿选个人 PID 免输以免触发支付宝风控），喊用户点击「解析二维码」上传桌面个人支付宝收款码截图保存，再点击「登录」用手机支付宝扫码使状态变为「在线」；（注：若用户有营业执照，也可在 `b.alipay.com` 开通官方企业「当面付」填入码支付，彻底实现支付宝任意金额自动锁死且零个人码风控。）
  3. **提取经典易支付 MD5 三要素**：进入左侧「API」菜单（**务必提取经典易支付 MD5 协议参数，不要拿 MCP 密钥**），完整记录接口地址（`EPAY_API_URL`）、商户 ID（`EPAY_PID`）与商户密钥（`EPAY_KEY`）。根据实际已上线的通道设置 `EPAY_CHANNELS`（仅支付宝填 `alipay`，仅微信填 `wxpay`，双开填 `alipay,wxpay`）。

---

### 【第 6 步：服务器环境初始化、构建与最小权限部署】

通过 SSH 在服务器上依次执行：

1. **防爆内存 Swap（1G/2G 机器必做）**：若物理内存 ≤ 2GB 且尚未挂载 Swap，创建 2GB `/swapfile`（`chmod 600`、`mkswap`、`swapon`）并写入 `/etc/fstab`，防止 Next.js 编译时 OOM。
2. **安装系统依赖与 Node.js 20+ LTS**：
   - `apt-get update && apt-get install -y curl git build-essential python3 nginx certbot python3-certbot-nginx ufw fail2ban`（缺少 `build-essential` 与 `python3` 会导致 `better-sqlite3` 原生模块编译失败）；
   - 安装 Node.js 20 LTS 或 22 LTS（确保 `node -v` ≥ v20）。
3. **创建低权限运行用户与拉取代码**：
   - 创建无登录 Shell 的系统运行用户（如 `useradd -r -m -s /usr/sbin/nologin orbitshop` 或复用 `node` 用户），避免用 `root` 跑 Web 进程；
   - `git clone https://github.com/WhiteKnightK/orbitcard-shop.git /opt/orbitcard-shop`
   - `cd /opt/orbitcard-shop && npm install`
   - 创建数据目录并锁死权限：`mkdir -p /opt/orbitcard-shop/data && chmod 700 /opt/orbitcard-shop/data`
4. **写入加密权限配置文件 `/etc/orbitcard-shop.env`（`chmod 600 root:root`）**：
   - 用加密随机数生成 **20 位以上高强度随机 `ADMIN_PASSWORD`**；
   - 写入以下完整配置（按前几步实际提取的值填入）：
     ```env
     NODE_ENV=production
     PORT=3200
     HOSTNAME=127.0.0.1
     ORBITCARD_BASE_URL=https://orbitcard.cc
     ORBITCARD_API_KEY=<第3步提取>
     ORBITCARD_API_SECRET=<第3步提取>
     ORBITCARD_AUTO_CREATE_CARD=true
     ORBITCARD_AUTO_CREATE_MAX_CARDS=5
     ORBITCARD_FX_BUFFER=1.05
     USD_TO_CNY_RATE=7.25
     ADMIN_PASSWORD=<生成的20位强随机密码>
     PUSHPLUS_TOKENS=<第4步提取或留空>
     PAYMENT_PROVIDER=hook
     ALLOW_MOCK_PAYMENT=false
     SITE_BASE_URL=https://<第2步的完整域名>
     EPAY_API_URL=<第5步提取或留空>
     EPAY_PID=<第5步提取或留空>
     EPAY_KEY=<第5步提取或留空>
     EPAY_CHANNELS=<alipay 或 wxpay 或 alipay,wxpay>
     # 可选：若用户希望同时开启 8 链 USDT/USDC 扫码收款，按 https://github.com/WhiteKnightK/evm-crypto-hook 的 TUTORIAL.md 同机部署本机 127.0.0.1:3210 网关后填入以下三项：
     CRYPTO_PAY_API_URL=http://127.0.0.1:3210
     CRYPTO_PAY_API_KEY=<与evm-crypto-hook一致的API_KEY>
     CRYPTO_PAY_WEBHOOK_SECRET=<与evm-crypto-hook一致的WEBHOOK_SECRET>
     ```
   - **关键检查**：`ALLOW_MOCK_PAYMENT` 必须为 `false`；`SITE_BASE_URL` 必须为 `https://<公网域名>`（严禁填 `localhost`，否则支付异步回调无法送达）。
5. **生产构建与 `systemd` 守护服务**：
   - 加载环境变量执行 `NODE_ENV=production npm run build`，确认 0 报错后将 `/opt/orbitcard-shop/data` 与 `/opt/orbitcard-shop/.next` 归属权设为运行用户（`chown -R`）。
   - 创建 `/etc/systemd/system/orbitcard-shop.service`：
     - `User=` 与 `Group=` 设为上述低权限用户；
     - `WorkingDirectory=/opt/orbitcard-shop`；
     - `EnvironmentFile=/etc/orbitcard-shop.env`；
     - `ExecStart=/usr/bin/npm run start -- -H 127.0.0.1 -p 3200`（严格仅监听本机回环 `127.0.0.1:3200`，禁止暴露 `0.0.0.0:3200`）；
     - `Restart=always`、`RestartSec=3`。
   - 执行 `systemctl daemon-reload && systemctl enable --now orbitcard-shop`，确认 `systemctl is-active orbitcard-shop` 为 `active`。

---

### 【第 7 步：Nginx 反代、免费 HTTPS 与实战防黑加固（必做）】

1. **配置 Nginx 边缘限流区**（写入 `/etc/nginx/conf.d/00-orbitcard-security.conf`）：
   - 设置 `server_tokens off;`、`limit_req_status 429;`、`limit_conn_status 429;`；
   - 定义连接与请求限流区：`limit_conn_zone $binary_remote_addr zone=shop_conn:10m;`、`limit_req_zone $binary_remote_addr zone=shop_general:10m rate=12r/s;`、`limit_req_zone $binary_remote_addr zone=shop_admin_auth:10m rate=15r/m;`。
2. **配置站点反代**（`/etc/nginx/sites-available/orbitcard-shop` 并软链到 `sites-enabled`）：
   - **防 `X-Forwarded-For` 伪造红线**：所有 `location` 反代到 `http://127.0.0.1:3200` 时，必须强制写死：
     ```nginx
     proxy_set_header Host $host;
     proxy_set_header X-Real-IP $remote_addr;
     proxy_set_header X-Forwarded-For $remote_addr;
     proxy_set_header X-Forwarded-Proto $scheme;
     ```
     （**严禁**使用 `$proxy_add_x_forwarded_for`，防止攻击者伪造请求头绕过应用层 IP 限流！）
   - 拦截常见扫描器路径（`/.env`、`/.git`、`wp-admin`、`wp-login`、`actuator`、`.php`、`.jsp`、`.aspx`、`.sql`、`.bak`）直接 `return 444;`（零字节掐断连接）；
   - `/api/payment/webhook` 单独设置 `location = /api/payment/webhook` 不加过严突发限流，确保支付网关高并发回调畅通；`/api/admin/auth` 绑定 `shop_admin_auth` 严格限流；
   - 添加安全响应头：`X-Content-Type-Options "nosniff"`、`X-Frame-Options "SAMEORIGIN"`、`Referrer-Policy "strict-origin-when-cross-origin"`、`Strict-Transport-Security "max-age=31536000; includeSubDomains"`。
3. **签发免费 HTTPS 证书**：
   - `nginx -t && systemctl reload nginx`
   - 执行 `certbot --nginx -d <域名> --non-interactive --agree-tos -m admin@<域名> --redirect` 自动签发 Let's Encrypt 证书并开启 HTTP → HTTPS 强制跳转与自动续期。
4. **开启 UFW 防火墙 + Fail2Ban 自动封禁 + SQLite 每日自动热备**：
   - **UFW**：默认拒绝入站（`ufw default deny incoming`），仅放行 `22/tcp`、`80/tcp`、`443/tcp` 后启用 `ufw --force enable`（确认当前 SSH 会话不断连）；
   - **Fail2Ban**：启用 `sshd`、`nginx-401-bruteforce`（`backend = auto`，匹配 `/var/log/nginx/access.log` 中短时间高频 `401/403` 自动调用 `ufw` 封禁 24 小时）与 `nginx-cc-429`（匹配高频 `429/444` 自动封禁），将服务器自身 IP 与本机管理 IP 加入 `ignoreip` 白名单；
   - **SQLite 每日在线热备**：配置 `/etc/cron.daily/orbitcard-shop-backup` 使用 Python `sqlite3.Connection.backup()` 将 `/opt/orbitcard-shop/data/shop.db` 在线热备至 `/root/backups/orbitcard-shop/`（目录 `chmod 700`、文件 `chmod 600`，自动清理保留最近 14 份）。

---

### 【第 8 步：端到端实测验收与交付清单】

全部部署完成后，你必须逐项实测通过才准向用户交付：

1. 访问 `https://<域名>/api/health`：确认返回 `mode: "live"`、`upstreamConnected: true`、`allowMockPayment: false`；
2. 访问 `https://<域名>/api/catalog`：确认成功返回合并后的商品套餐列表，且无 `X-Powered-By` 头暴露；
3. 用 EGO 打开 `https://<域名>/admin` 输入 `ADMIN_PASSWORD` 登录后台：
   - 核对首页「数据概览」成功显示 Orbitcard 实时美元余额；
   - 若配了 PushPlus，在「系统设置」点击「发送测试推送」确认用户微信收到通知；
   - 在「卡密发卡」生成 1 张测试卡密并立即点击「作废」，验证带 `HMAC` 尾码的发卡与作废闭环正常；
   - 在「商品定价」核对记账汇率（`USD_TO_CNY_RATE`）与各套餐预估毛利均为正数（无倒挂亏本）。
4. 打开前台 `https://<域名>`：
   - 若已接通码支付，任选一个套餐点击「去支付」（先付后激活模式无需预填凭证），确认成功弹出清晰收款二维码弹窗（看到二维码即关闭弹窗，无需真付）；
   - 测试在线客服浮窗与底部联系方式展示正常。
5. **向用户输出最终极简交付清单**：
   - 🌐 **前台营业网址**：`https://<域名>`
   - 🔐 **管理后台网址**：`https://<域名>/admin`（前台无任何后台入口按钮，仅店主自己输入网址进入）
   - 🔑 **后台管理员密码**：`<生成的强随机密码>`
   - 💰 **已启用收款方式**：`<卡密兑换 / 支付宝 / 微信支付>`
   - 📌 **日常掌柜须知（3 句话）**：
     1. 先登录 `/admin` →「系统设置」填上你自己的微信/QQ客服联系方式，再去「商品定价」按当前买 U 汇率核对一遍售价；
     2. 平时完全不用盯后台，有新付款、客户客服留言或开通异常，PushPlus 会实时推到你微信，只需偶尔看一眼 Orbitcard 余额和码支付通道是否在线；
     3. 若个人码买家手抖输错金额，系统绝不会亏钱误发货，钱直接进你本人收款账户，买家联系客服后你核对账单原路退回或补差价发一张卡密即可。
