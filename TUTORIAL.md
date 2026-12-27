# 小白也能 10 分钟开店：用 AI + EGO 浏览器全自动搭建 AI 代充站（开源）

## 为什么别人写得那么详细，你还是搭不起来？

网上的 AI 代充建站教程多如牛毛，但都有同一个致命弊端：
- **写得太复杂、太“详细”了**——动辄几十步，教你配环境、装数据库、找接口文档、填回调、写 Nginx、调服务器……
- 看起来每一步都写得很细，但**对于没接触过建站的普通人来说，根本不知道怎么动手**，每一步都会卡很久，老琢磨“这一步到底该点哪、填啥”，90% 的人折腾到一半就放弃了。

**其实完全没必要自己学这些！**  
我们实测跑通下来的结论很简单：**整套流程里，只有“需要掏钱、扫码付款、过验证”的时候才用得着人工**；剩下 95% 的活（包括去买服务器、买域名、配上游、配支付、写配置、配 Nginx/HTTPS、部署上线、自测），**全部让 AI 操控 [EGO 浏览器](https://lite.ego.app/) 帮你自动干完**，你只管在 AI 喊你的时候扫码付钱就行。

---

## 一、大概流程一览（就 4 步，AI 干 95%，你干 5%）

1. **你先做 2 件小事**：电脑装好 [EGO 浏览器](https://lite.ego.app/) + 手机在币安买 **60 USDT**（给上游充钱用）。
2. **把下面那段「超详细全自动指令」直接复制发给 AI**（Antigravity / Claude Code / Codex / Cursor 等）。
3. **AI 自动操控 EGO 浏览器全程跑腿**：
   - 自动去 **[薄荷云](https://www.boheidc.cn/aff/AVLAPHHO)** 帮你选好 **¥8.8/月** 的免备案美国轻量服务器（选好配置停在付款页，你扫码付 ¥8.8）；
   - 自动去 **Dynadot（`dynadot.com/zh`）** 帮你挑一个 **¥10–¥18/年** 的免实名 `.xyz`/`.shop` 域名（全中文界面 + 支持支付宝，走到结算页你扫码付款，买完 AI 自动配 `A 记录` 解析到刚买的薄荷云 IP 并自动上免费 HTTPS）；
   - 自动打开 **[Orbitcard 上游](https://orbitcard.cc/register/4BMZHFM8FS)** 帮你注册/充值/建 API 密钥（你过一下验证、扫一下充 U 码）；
   - 自动打开 **[码支付](https://mzf.net.cn/r/Z62S0)** 帮你开 ¥1 套餐、配免挂云端收款通道、抓接口密钥（你传一下收款码图片、手机扫一下绑定）；
   - 自动把开源项目 **`orbitcard-shop`** 部署到薄荷云服务器上、配好 Swap/Nginx/HTTPS/后台密码/微信提醒，并端到端自测通过。
4. **你直接收成品**：AI 把前台网址、后台网址（`/admin`）和后台密码发给你，开张卖货！

> **最低启动成本**：薄荷云免备案服务器 **¥8.8/月** + 上游 **60U 测试本金（约 ¥450）** + 便宜域名 **¥10–¥18/年**，**总共 500–1000 元就能完整跑起来**。

---

## 二、人工准备（只需要做这 3 件事，5 分钟搞定）

### 准备 1：安装 EGO 浏览器（ego lite）
1. 前往官网 [https://lite.ego.app/](https://lite.ego.app/) 下载并安装 **ego lite**。
2. 打开完成首次引导（会自动装好 `ego-browser` 命令，让 AI 可以和你共用同一个浏览器窗口操作）。

### 准备 2：准备一个能用终端的 AI 助手
- 任选其一：**Antigravity / Claude Code / Codex / Cursor**（确保已启用 `ego-browser` 技能）。
- **（可选）如果你要接支付宝/微信在线收款**：提前把手机里的**个人支付宝收款码截图**存到电脑桌面（如果只打算在闲鱼/微信私下收钱发卡密，这一步都不用做）。

### 准备 3：在币安买 60 USDT（上游充值本金）

上游代充平台 **[Orbitcard](https://orbitcard.cc/register/4BMZHFM8FS)** 用美元结算，通过 USDT 入金。

#### ① 下载并注册币安（Binance）App
- **注册入口**：[点此注册币安](https://www.binance.com/join?ref=GRO_28502_7WL0S)（如在 App 内手动注册，推荐码/邀请 ID 填 **`GRO_28502_7WL0S`**）。
- **安卓手机**：打开 Google Play，搜索 `Binance` 下载。
- **苹果手机**：**千万不要用美区 Apple ID！** 美区只有 Binance US，不能人民币买币。请切换到**台湾 / 香港等非美区 Apple ID** 在 App Store 下载 `Binance`。（如果只有美区 ID，也可以改用 OKX 欧易。）

#### ② 买 60 USDT
1. 打开币安 App，点底部 **「交易」** → 点上方 **「C2C」** → 切到 **「自选区」**。
2. 币种选 **USDT**，挑一个成交量高、好评多的商家点 **「购买」**。
3. 切到 **「按数量购买」**，输入 **`60`** 完成付款。
   > **为什么买 60U 而不是 50U？** Orbitcard 最低入账门槛是 **50U**，加上提币手续费（不到 1U）和开卡/刷卡手续费，多买 10U 最省心。

#### ③ 先不用提币！
买完放在币安里就行。**下一步 AI 会用 EGO 浏览器把 Orbitcard 充值二维码直接弹到你屏幕上**，到时候你按下面 5 步扫一下就行：
1. 打开币安 → 右下角 **「资产」** → 总览点 **「发送 / 提现」** → 选 **USDT** → 选 **「通过区块链转账」**。
2. 点 **「扫一扫」**，扫 EGO 屏幕上 Orbitcard 的充值二维码。
3. **网络选择 `BSC (BNB Smart Chain)`**（通常在最上面，手续费最低）。
4. **仔细核对地址和网络**，确认无误（选错链资产无法找回）。
5. 输入 **`60`** → 点 **「提现」** 完成验证，1–3 分钟自动入账（≥ 50U 自动入账，不要求精确到小数点）。

---

## 三、把下面这段「超详细 AI 全自动开店指令」整段复制发给 AI

> **小白提示**：下面这段指令很长，但**不需要你自己看懂**，它是专门写给 AI 看的防坑施工手册（已经把所有环境变量、菜单路径、1G 内存防爆、Nginx/HTTPS、支付避坑全写死了）。你直接**全选复制 → 粘贴发给 AI**，剩下的等 AI 喊你扫码付款就行！

````markdown
请你作为全自动部署工程师，使用 EGO 浏览器（开始前先运行 `ego-browser skill` 熟悉用法）和本地终端，全自动帮我完成 AI 代充网站 `orbitcard-shop` 从买服务器、买域名、接上游、接支付、写配置、上 HTTPS 到端到端验收的完整上线流程。

==================================================
【一、项目信息与最高红线（必须严格遵守）】
==================================================
1. 开源项目仓库：https://github.com/WhiteKnightK/orbitcard-shop.git
2. 技术栈：Next.js 16 + better-sqlite3（单文件 SQLite 数据库 `data/shop.db`，无需安装 MySQL/Redis）。
3. 禁止擅自改动业务代码：本项目开箱即用，严禁随意重构或修改源码；所有配置全部通过服务端环境文件 `/etc/orbitcard-shop.env` 和网站后台 `/admin` 完成。
4. EGO 浏览器协作铁律：
   - 请在 EGO 浏览器中创建一个专用工作空间（如 `orbitcard-shop-setup`），把薄荷云、Dynadot、Orbitcard、PushPlus、码支付以及上线后的网站页面集中打开，不要反复重开登录态。
   - 凡是你能用 EGO 浏览器和终端自动完成的步骤（选配置、点菜单、填表单、勾选 API 权限、抓密钥、配 DNS、装环境、写 Nginx、签证书、测接口），**必须全部由你自动完成**，不要让我自己去找按钮、复制粘贴密钥或敲命令。
   - 只有在必须由我本人完成的动作——「扫码付款 / 过 Cloudflare 或图形人机验证 / 输入手机或邮箱验证码 / 选择上传电脑里的收款码图片 / 手机扫云端绑定二维码」——才暂停执行，把对应页面停在 EGO 浏览器最前台，用一句最直白的大白话告诉我“现在只需要点哪一下或扫什么码”；严禁尝试自动绕过任何验证码或风控；等我回复“好了”后你立刻接管继续。
5. 密钥安全铁律：
   - 严禁在聊天回复中明文打印服务器 root 密码、Orbitcard API Secret、码支付 KEY 或 PushPlus Token。
   - 抓取后直接写入服务端 `/etc/orbitcard-shop.env`（文件权限必须设为 `chmod 600`），如果本地产生任何临时中转文件必须立即删除。
   - 严禁把 `.env*` 或 `data/shop.db` 提交到任何 Git 仓库。
6. 容错与推进原则：
   - 每一步执行完必须先自检通过再进入下一步，绝不跳过报错硬往下跑。
   - 开始第 1 步前，先用 1 条简短消息一次性问我 4 个选择题（减少反复打断）：
     (1) 是否已有现成海外 Linux 服务器？（没有就自动去薄荷云买 ¥8.8/月 美国轻量云）
     (2) 是否已有现成域名？（没有就自动去 Dynadot 买 ¥10–¥18/年 免实名域名）
     (3) 收款方式选「仅用零门槛卡密兑换」还是「卡密 + 码支付在线扫码收款」？
     (4) 是否需要开启「PushPlus 微信实时通知（有人付款/客服发消息推送到微信）」？

==================================================
【二、请严格按以下 8 步全自动顺序执行】
==================================================

### 第 1 步：准备免备案海外服务器（薄荷云）
- 如果我已有服务器：记录我提供的公网 IP、SSH 端口、用户名与密码。
- 如果我没有服务器：
  1. 用 ego-browser 打开薄荷云链接：https://www.boheidc.cn/aff/AVLAPHHO
  2. 如果未登录/未注册，引导我完成登录（遇验证码/登录时暂停喊我）。
  3. 登录后由你自动进入菜单：「轻量云服务器 → 美国轻量云」。
  4. 自动帮我选中 **「美国轻量-2H1G（¥8.80/月，CN2 BGP，无需备案）」**（如果我明确要求更高配置，则选 2H2G ¥20/月）。
  5. **操作系统必须选择 `Ubuntu 24.04 LTS`**（次选 `Ubuntu 22.04 LTS`，严禁选 CentOS 7 或 Windows）。
  6. 自动走到结算付款页，停在支付宝/微信支付二维码页面喊我付款。
  7. 我付完款回复后，等待实例创建并开机，由你直接在薄荷云控制台实例详情页读取 **公网 IP、SSH 端口（默认 22）、root 密码**。
- 【第 1 步验收】：在本地终端执行 SSH 登录测试（如 `ssh root@<IP> "uname -a && free -m"`），确认能正常连通再进入第 2 步。

### 第 2 步：购买免实名域名并完成 DNS 解析（Dynadot）
- 如果我已有域名：记录域名，并引导/协助把 `A 记录` 解析到第 1 步的服务器公网 IP。
- 如果我没有域名：
  1. 用 ego-browser 打开 Dynadot 中文站：https://www.dynadot.com/zh/ （自带简体中文、支持支付宝、免实名认证；仅当该站异常打不开时改用备选 https://www.namesilo.com/ ）。
  2. 帮我搜索并挑选一个首年约 ¥10–¥18 的 `.xyz` / `.shop` / `.top` 便宜域名，加入购物车（取消勾选任何多余的付费增值服务/邮箱套餐）。
  3. 自动走到结算页，选择「支付宝」付款；遇到需要我注册账号、收邮箱验证码或扫支付宝付款码时暂停喊我。
  4. 付款成功后，由你直接进入 Dynadot 域名管理 → DNS 设置：
     - 添加 `A 记录`：主机名 `@`（如需用二级域名如 `shop` 则填 `shop`），IPv4 地址填第 1 步薄荷云服务器的公网 IP，保存生效。
- 【第 2 步验收】：在本地终端运行 `dig +short <我的域名> A` 或 `nslookup <我的域名>`，确认解析结果已经返回第 1 步的公网 IP（若尚未生效，稍等 1–2 分钟重试直到生效，否则第 7 步申请 HTTPS 证书会失败）。

### 第 3 步：接通上游代充平台 Orbitcard（充值 + 建 Open API 密钥）
1. 用 ego-browser 打开邀请注册链接：https://orbitcard.cc/register/4BMZHFM8FS （已有账号直接点登录）。遇到 Cloudflare 人机验证或邮箱/登录验证码时，暂停喊我操作，完成后立刻接管。
2. 登录后先检查钱包 USDT 余额：
   - 如果余额 < 50 USDT：自动点击「充值 / Deposit」→ 币种选 **USDT** → 网络必须选 **`BSC (BEP20 / BNB Smart Chain)`**，把充值二维码和钱包地址完整展示在 EGO 前台，喊我用币安 App 扫码提币 60 USDT 到该地址。
   - 等我回复已提币后，间隔刷新余额页面，确认资金到账（≥ 50 USDT）后再继续。
3. 自动进入左侧菜单 **「开发者 API / Open API」→「新建密钥 / Create API Key」**：
   - 密钥名称填：`orbitcard-shop-prod`
   - 权限勾选（**建议全部勾选**，最低必须包含以下权限，缺任何一项都会导致查商品/自动开卡/补款/坏卡退款/代充失败）：
     - `account:read`
     - `products:read`
     - `cards:create`
     - `cards:read`
     - `cards:fund`
     - `cards:refund`（若列表中有此项务必勾选）
     - `subscriptions:read`
     - `subscriptions:create`
     - `assistants:read`
     - `assistants:manage`
   - **极度重要**：点击创建后，Orbitcard 的 `API Secret` **只显示这一次**！你必须立刻从弹窗中完整提取 `ORBITCARD_API_KEY` 和 `ORBITCARD_API_SECRET`（绝不截断、绝不漏字符），妥善保留用于第 6 步写入服务器 `/etc/orbitcard-shop.env`。

### 第 4 步（可选）：配置 PushPlus 微信实时通知
- 仅当我开启微信推送时执行：
  1. 用 ego-browser 打开 https://www.pushplus.plus ，停在微信登录二维码页喊我扫码登录。
  2. 登录后由你自动进入个人中心 / 一对一推送页，提取完整的 **Token**，记作 `PUSHPLUS_TOKENS` 用于第 6 步写入配置。

### 第 5 步（可选）：全自动接通在线收款（码支付）
- 仅当我选择「同时接在线扫码收款」时执行（若我只用卡密兑换则跳过本步）：
  1. 用 ego-browser 打开码支付链接：https://mzf.net.cn/r/Z62S0 （未注册通过此链接注册，已注册直接登录；需我填信息或验证时暂停喊我）。
  2. **检查套餐状态与手续费余额（防踩坑关键）**：
     - 查看商户中心账号状态：如果显示「已过期」或未开通套餐，自动进入「套餐购买」，找到最便宜的 **「福利套餐（¥1 / 60天，1% 费率）」**。
     - 查看右上角「账户余额」：福利套餐每笔订单会从余额扣 1% 手续费，余额不足会导致大额订单建单失败！如果余额 < ¥10，自动停在「充值」页喊我充 ¥10–¥20（既够开 ¥1 套餐又预留手续费余额）；到账后由你点开通 ¥1 福利套餐。
  3. **配置免挂云端收款通道（防踩坑关键）**：
     - 自动进入左侧菜单：**「通道管理 → 账号管理 → 添加通道账号」**。
     - 支付类型先配置 **支付宝**（如我还需要微信，同理再加一条），通道类型必须选择 **「【免挂】独家云端-推荐」**。
     - **注意**：收款码地址不要手填！停在弹窗里喊我点击 **「解析二维码」** 按钮，选择我电脑桌面准备好的个人支付宝收款码截图，看到系统自动解析出收款链接后点击保存。
     - 保存后在账号列表中，由你点击该通道右侧的 **「登录」** 按钮，弹出云端绑定二维码后喊我用手机支付宝扫一下确认。
     - 等待并刷新列表，确认该通道状态变为 **「在线」**。
  4. **抓取经典易支付 MD5 密钥（防踩坑关键）**：
     - 自动切到左侧菜单 **「API」** 页面（**注意：必须拿「经典协议 / MD5 易支付」参数，千万不要拿左侧的「MCP 密钥」**）。
     - 完整提取 3 个参数用于第 6 步写入配置：
       - `EPAY_API_URL`（接口地址，通常类似 `https://pay.mapay.cn/xpay/epay/`）
       - `EPAY_PID`（纯数字商户编号）
       - `EPAY_KEY`（完整商户密钥，需点显示/复制确认无星号掩码）
     - **铁律**：`SITE_BASE_URL` 必须配成第 2 步的公网 HTTPS 域名（如 `https://shop.example.xyz`），绝对不能填 `http://localhost:3000`（码支付会直接拒绝 `localhost` 回调地址）。

### 第 6 步：服务器环境初始化、部署代码、写入配置与生产构建
通过 SSH 登录第 1 步的薄荷云服务器，严格按以下顺序执行：
1. **检查内存并自动创建 2GB Swap（2H1G 机器防构建 OOM 必做！）**：
   - 运行 `free -m`；如果物理内存 ≤ 2048MB 且当前没有 Swap，必须先执行：
     ```bash
     fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
     grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
     ```
2. **安装系统基础工具与 Node.js 20 LTS**：
   - 执行 `apt-get update && apt-get install -y curl git build-essential python3 nginx certbot python3-certbot-nginx`（`build-essential` 必须装，否则 `better-sqlite3` 编译必报 `not found: make`）。
   - 检查 `node -v`：如果未安装或主版本 < 20，通过 NodeSource 安装 Node.js 20 LTS（`curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs`）。
3. **拉取项目代码并安装依赖**：
   - 执行：
     ```bash
     git clone https://github.com/WhiteKnightK/orbitcard-shop.git /opt/orbitcard-shop
     cd /opt/orbitcard-shop && npm install
     mkdir -p /opt/orbitcard-shop/data
     ```
4. **写入生产环境配置文件 `/etc/orbitcard-shop.env`（权限 `0600`）**：
   - 自动生成一个 16 位以上强随机字母数字密码作为 `ADMIN_PASSWORD`（严禁保留默认的 `admin123`）。
   - 写入 `/etc/orbitcard-shop.env`（逐项核对键名，一字不差）：
     ```env
     NODE_ENV=production
     PORT=3200
     HOSTNAME=127.0.0.1

     ORBITCARD_BASE_URL=https://orbitcard.cc
     ORBITCARD_API_KEY=<第3步拿到的API Key>
     ORBITCARD_API_SECRET=<第3步拿到的API Secret>
     ORBITCARD_PREFERRED_CARD_ID=
     ORBITCARD_AUTO_CREATE_CARD=true
     ORBITCARD_AUTO_CREATE_PRODUCT_CODE=
     ORBITCARD_AUTO_CREATE_MAX_CARDS=5
     ORBITCARD_FX_BUFFER=1.05

     USD_TO_CNY_RATE=7.25
     ADMIN_PASSWORD=<你生成的强随机密码>
     PUSHPLUS_TOKENS=<第4步Token，未开启则留空>

     PAYMENT_PROVIDER=hook
     ALLOW_MOCK_PAYMENT=false
     SITE_BASE_URL=https://<第2步的域名>
     EPAY_API_URL=<第5步接口地址，仅卡密模式则留空>
     EPAY_PID=<第5步PID，仅卡密模式则留空>
     EPAY_KEY=<第5步KEY，仅卡密模式则留空>
     PAYMENT_WEBHOOK_SECRET=
     ```
   - 执行 `chmod 600 /etc/orbitcard-shop.env`。
5. **生产构建并配置 systemd 开机自启**：
   - 加载环境并执行构建：`cd /opt/orbitcard-shop && set -a && source /etc/orbitcard-shop.env && set +a && npm run build`（必须看到构建 0 错误完成）。
   - 创建 `/etc/systemd/system/orbitcard-shop.service`：
     ```ini
     [Unit]
     Description=Orbitcard Shop Next.js Server
     After=network.target

     [Service]
     Type=simple
     WorkingDirectory=/opt/orbitcard-shop
     EnvironmentFile=/etc/orbitcard-shop.env
     ExecStart=/usr/bin/npm run start -- -H 127.0.0.1 -p 3200
     Restart=always
     RestartSec=3

     [Install]
     WantedBy=multi-user.target
     ```
   - 启动并设为开机自启：`systemctl daemon-reload && systemctl enable --now orbitcard-shop`。
   - 检查 `systemctl is-active orbitcard-shop` 为 `active`，并执行 `curl -s http://127.0.0.1:3200/api/health` 确认返回 JSON 正常。

### 第 7 步：配置 Nginx 反向代理与免费 HTTPS 证书
1. 写入 `/etc/nginx/sites-available/orbitcard-shop`：
   ```nginx
   server {
       listen 80;
       server_name <第2步的域名>;

       client_max_body_size 10m;

       location / {
           proxy_pass http://127.0.0.1:3200;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 120s;
       }
   }
   ```
2. 启用站点并测试重载：
   ```bash
   ln -sf /etc/nginx/sites-available/orbitcard-shop /etc/nginx/sites-enabled/orbitcard-shop
   rm -f /etc/nginx/sites-enabled/default
   nginx -t && systemctl reload nginx
   ```
3. 自动签发 Let's Encrypt 免费 HTTPS 证书并开启强制跳转：
   ```bash
   certbot --nginx -d <第2步的域名> --non-interactive --agree-tos -m admin@<第2步的域名> --redirect
   ```
   - 检查 `systemctl status certbot.timer` 确认自动续期正常。

### 第 8 步：全链路端到端验收与交付（必须全部通过！）
逐项执行并核验，发现任何失败当场排查修好：
1. **公网健康接口验收**：请求 `https://<我的域名>/api/health`，确认返回：
   - `"mode": "live"`
   - `"upstreamConnected": true`
   - `"allowMockPayment": false`
2. **商品目录验收**：请求 `https://<我的域名>/api/catalog`，确认成功拉取到 Orbitcard 实时商品套餐（ChatGPT / Grok / Google One 等）。
3. **后台 `/admin` 验收**：用 EGO 浏览器打开 `https://<我的域名>/admin`，用 `ADMIN_PASSWORD` 登录，逐项核查：
   - 「数据概览」能正确读取 Orbitcard 实时美元余额；
   - 如果配了 PushPlus：进「系统设置」点一下「发送测试推送」，让我确认手机微信收到推送；
   - 进「卡密发卡」生成 1 张测试卡密确认接口正常，测完立刻将该测试卡密禁用/作废；
   - 进「系统设置」确认码支付配置状态（如已接）显示已就绪。
4. **前台页面与支付二维码验收**：用 EGO 浏览器打开 `https://<我的域名>`，确认：
   - 页面样式和套餐选择正常；
   - `Session JSON` 栏顶部的「一键跳转获取」与「复制链接」正常显示；
   - 如果已接码支付：填一个占位测试数据发起一笔支付请求，确认弹出高清支付宝扫码二维码（看到真实二维码即可关掉，不需要真的付款，这说明 `mapi.php`、MD5 签名、公网 `SITE_BASE_URL` 和云端在线通道已全部跑通）。
5. **输出精简交付清单**：
   - 前台网址：`https://<我的域名>`
   - 管理后台：`https://<我的域名>/admin`
   - 后台登录密码：`<ADMIN_PASSWORD>`
   - 已启用的收款方式（卡密兑换 / 码支付支付宝或微信）与微信推送状态
   - 提醒我上线后可以去 `/admin → 系统设置` 填上自己的微信/QQ群联系方式，以及去 `/admin → 商品定价` 按需调整售价。
````

---

## 四、全程你真正需要动手的地方（就这几次，每次 10 秒）

把上面指令发给 AI 后，你只管看着 EGO 浏览器自动点，等 AI 喊你的时候配合一下：

1. **回答 AI 开头的 4 个小问题**（有没有服务器、有没有域名、要不要接码支付、要不要微信推送）。
2. **薄荷云付款**：AI 选好 ¥8.8/月 美国轻量机并走到支付页，你扫码付 ¥8.8。
3. **域名付款**：AI 在 Dynadot 挑好 ¥10–¥18/年 的免实名域名并走到支付宝付款页，你扫码付款（买完 AI 自动配解析和 HTTPS）。
4. **Orbitcard 过验证 + 充 60U**：在 EGO 勾一下 Cloudflare 验证、登账号，用币安扫屏幕上的 BSC 二维码充 60U。
5. **（可选）PushPlus 微信扫码**：想要手机微信实时收到收款和客服提醒，扫一下码就行。
6. **（可选）码支付传收款码 + 扫码上线**：在 AI 弹出的窗口点「解析二维码」选桌面收款码截图保存，再用手机扫一下云端登录二维码。

搞完这几下，**你的 AI 自动代充网站就直接上线收钱了！**

---

## 五、开张后怎么收钱？（2 种玩法）

1. **卡密兑换（闲鱼 / 微信私下卖，零门槛）**：进 `你的网址/admin` → **「卡密发卡」**，按账号类型+套餐+地区一键批量生成卡密（支持导出 TXT 接闲鱼自动发货）；买家在前台右侧切到「卡密兑换」粘贴卡密 + 粘贴自己的 Session JSON 即可自动开通。
2. **网站直接扫码付（支付宝 / 微信全自动）**：买家点 `Session JSON` 顶部 **「一键跳转获取」** 拿到凭证粘贴 → 点「去支付」→ 弹窗直接出高清扫码二维码 → 扫码付款后 3 秒内自动回调开通 + 给你微信发 PushPlus 通知。

---

## 六、开源项目（`orbitcard-shop`）自带哪些核心能力？

- **零运维单文件数据库**：不用装 MySQL/Redis，全部数据存在一个 `data/shop.db`（SQLite）里，备份只要拷一个文件。
- **全自动虚拟卡池 + 坏卡轮换**：自动挑余额最高的活跃卡按需补款（+5% 汇率缓冲），无空闲卡自动开新卡；单卡刷卡失败自动冷却 30 分钟、自动调用 `refundCard` 把本单补款退回主钱包、**自动换下一张卡重试（最多轮换 2 次）**，仍失败则清晰引导联系客服。
- **零隐私留存**：买家凭证仅暂存服务器内存 30 分钟，提交上游后立即销毁，绝不落盘。
- **精简专业后台（`/admin`）**：侧边栏 6 大模块——数据概览（UV/PV/营收/成本/毛利/Orbitcard 实时余额）、订单管理（导出 CSV）、卡密发卡（导出 TXT）、商品在线改价、内置在线客服（带跨设备会话找回码）、系统设置（自由挂微信/QQ群联系方式 + PushPlus 微信推送）。

---

## 七、常见小白 FAQ

1. **买家扫个人码付错金额（少付了 1 块钱）怎么办？**  
   **绝不会亏钱被白嫖。** 码支付靠精确金额匹配，没按页面金额付不会发回调，后端也做了金额强校验。钱直接进你本人支付宝，买家找右下角在线客服，你核对账单原路退回或补差价发张卡密就行。
2. **码支付余额为什么要留 10–20 块钱？**  
   福利套餐每笔成交会从码支付余额里扣 1% 手续费，留点余额避免大额订单因手续费冻结不足建单失败。
3. **不想挂个人收款码，有更稳的吗？**  
   代码完全兼容 **嘟噜支付（`dulupay.com`）** 等任何标准易支付 V1 平台，后台「系统设置」改 3 个参数即可秒切，不用改一行代码。
4. **上线后日常需要盯什么？**  
   平时基本不用管，只要偶尔看两件事：① Orbitcard 余额够不够（后台首页直接看得到）；② 码支付通道是否在线（有新订单或客户发消息，PushPlus 会直接推送到你微信）。
