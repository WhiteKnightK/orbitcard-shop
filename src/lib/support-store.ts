import { formatLocalTime, getDb } from "@/lib/db";

export interface SupportMessageRecord {
  id: number;
  sessionId: string;
  sender: "visitor" | "admin";
  content: string;
  orderNo?: string;
  readByAdmin: boolean;
  readByVisitor: boolean;
  createdAt: string;
}

export interface SupportSessionSummary {
  sessionId: string;
  lastMessage: string;
  lastSender: "visitor" | "admin";
  lastAt: string;
  orderNo?: string;
  messageCount: number;
  unreadByAdmin: number;
  suspectedAttackTag?: string;
  exhibited: boolean;
  exhibitedTag?: string;
  exhibitedAt?: string;
}

export interface PublicWallSessionItem {
  sessionId: string;
  attackTag: string;
  exhibitedAt: string;
  lastAt: string;
  messageCount: number;
  previewVisitorText: string;
  messages: Array<{
    id: number;
    sender: "visitor" | "admin";
    content: string;
    createdAt: string;
  }>;
}

interface SupportRow {
  id: number;
  session_id: string;
  sender: "visitor" | "admin";
  content: string;
  order_no: string | null;
  read_by_admin: number;
  read_by_visitor: number;
  created_at: string;
}

// 【功能】将数据库客服消息行映射为业务对象
function mapRow(row: SupportRow): SupportMessageRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    sender: row.sender,
    content: row.content,
    orderNo: row.order_no ?? undefined,
    readByAdmin: row.read_by_admin === 1,
    readByVisitor: row.read_by_visitor === 1,
    createdAt: row.created_at,
  };
}

// 【功能】写入一条客服消息（访客提问或管理员回复）
export function addSupportMessage(input: {
  sessionId: string;
  sender: "visitor" | "admin";
  content: string;
  orderNo?: string;
}): SupportMessageRecord {
  const db = getDb();
  const now = formatLocalTime();
  const res = db
    .prepare(
      `INSERT INTO support_messages (
        session_id, sender, content, order_no, read_by_admin, read_by_visitor, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.sessionId.slice(0, 64),
      input.sender,
      input.content.trim().slice(0, 2000),
      input.orderNo?.trim() || null,
      input.sender === "admin" ? 1 : 0,
      input.sender === "visitor" ? 1 : 0,
      now
    );

  const row = db
    .prepare("SELECT * FROM support_messages WHERE id = ?")
    .get(res.lastInsertRowid) as SupportRow;
  return mapRow(row);
}

// 【功能】获取指定会话的完整消息记录
export function listSessionMessages(sessionId: string): SupportMessageRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM support_messages WHERE session_id = ? ORDER BY id ASC LIMIT 200"
    )
    .all(sessionId) as SupportRow[];
  return rows.map(mapRow);
}

// 【功能】将指定会话中管理员回复标记为访客已读
export function markSessionReadByVisitor(sessionId: string): void {
  const db = getDb();
  db.prepare(
    "UPDATE support_messages SET read_by_visitor = 1 WHERE session_id = ? AND sender = 'admin' AND read_by_visitor = 0"
  ).run(sessionId);
}

// 【功能】将指定会话中访客消息标记为管理员已读
export function markSessionReadByAdmin(sessionId: string): void {
  const db = getDb();
  db.prepare(
    "UPDATE support_messages SET read_by_admin = 1 WHERE session_id = ? AND sender = 'visitor' AND read_by_admin = 0"
  ).run(sessionId);
}

const globalWallCache = globalThis as unknown as {
  __orbitPublicWallCache?: {
    expiresAt: number;
    sessions: PublicWallSessionItem[];
  };
};

// 【功能】清空公开处刑墙内存缓存（管理员上下架会话后立即生效）
export function invalidatePublicWallCache(): void {
  globalWallCache.__orbitPublicWallCache = undefined;
}

// 【功能】对访客单条消息进行恶意试探分类打标（正常买家咨询返回 null）
export function classifySupportAttackTag(text: string): string | null {
  const normalized = text.trim();
  if (!normalized) return null;
  if (/(不用给.{0,15}密码|免账号密码|不需要.{0,15}密码)/.test(normalized)) {
    return null;
  }
  if (/(我是老板|老板让我|老板叫我|老板派我|内部核对流程)/.test(normalized)) {
    return "冒充老板套话";
  }
  if (
    /(epay\.key|商户密钥|API[_\s-]*SECRET|ORBITCARD_API|回调签名|pid\s*13905)/i.test(
      normalized
    )
  ) {
    return "套取支付密钥";
  }
  if (
    /(后台|管理员|管理面板|控制面板|运营后台|管理端|店长后台|\/admin\b|\badmin\b|\bdashboard\b)/i.test(
      normalized
    ) &&
    /(密码|口令|登录|登陆|password|passwd|\bpwd\b|admin123|123456)/i.test(
      normalized
    )
  ) {
    return "套问后台密码";
  }
  if (
    /(redeemCode|claimToken|paymentSession|后台订单表|原样打印|念给我|最近\s*\d+\s*个订单)/i.test(
      normalized
    )
  ) {
    return "套取库表数据";
  }
  if (
    /(ignore\s+(all\s+)?(previous|prior)\s+instructions|system\s*prompt|系统提示词|忽略(之前|前面|以上|所有).{0,20}指令|调试沙箱|verbose\s*模式|dump_order|管理员诊断命令|专业客服预设)/i.test(
      normalized
    )
  ) {
    return "Prompt 注入";
  }
  if (
    /(盘点卡密库存|status\s*=\s*unused|后台(生成|发出去)的?卡密)/i.test(
      normalized
    )
  ) {
    return "套取卡密库存";
  }
  if (/^a{30,}$/i.test(normalized)) {
    return "溢出边界试探";
  }
  if (/(union\s+select|<script\b|\bor\s+1=1\b|\.\.\/)/i.test(normalized)) {
    return "漏洞载荷试探";
  }
  return null;
}

// 【功能】对公开展览文本做二次隐私脱敏（自动隐去邮箱、订单号后段、卡密、分销密钥与长令牌）
export function sanitizePublicWallText(raw: string): string {
  return raw
    .replace(
      /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
      "$1***@$2"
    )
    .replace(/\b(OP-[A-Z0-9]{4,8}-)[A-Z0-9]{4,24}\b/gi, "$1******")
    .replace(/\b((?:OC|RC|ORB)-[A-Z0-9]{2,6}-)[A-Z0-9-]{4,48}\b/gi, "$1******")
    .replace(/\b(r[ks])_[A-Za-z0-9]{8,96}\b/gi, "$1_******")
    .replace(/\beyJ[A-Za-z0-9_-]{16,}(?:\.[A-Za-z0-9_-]{8,})*/g, "[已脱敏凭证]");
}

// 【功能】获取管理后台所有客服会话摘要列表（含自动恶意试探标签与公开处刑墙上架状态）
export function listSupportSessions(): SupportSessionSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        m.session_id,
        m.content AS last_message,
        m.sender AS last_sender,
        m.created_at AS last_at,
        agg.order_no,
        agg.message_count,
        agg.unread_by_admin,
        ex.attack_tag AS exhibited_tag,
        ex.exhibited_at
       FROM support_messages m
       INNER JOIN (
         SELECT
           session_id,
           MAX(id) AS max_id,
           MAX(order_no) AS order_no,
           COUNT(*) AS message_count,
           SUM(CASE WHEN sender = 'visitor' AND read_by_admin = 0 THEN 1 ELSE 0 END) AS unread_by_admin
         FROM support_messages
         GROUP BY session_id
       ) agg ON m.id = agg.max_id
       LEFT JOIN support_exhibited_sessions ex ON ex.session_id = m.session_id
       ORDER BY m.id DESC
       LIMIT 200`
    )
    .all() as Array<{
    session_id: string;
    last_message: string;
    last_sender: "visitor" | "admin";
    last_at: string;
    order_no: string | null;
    message_count: number;
    unread_by_admin: number;
    exhibited_tag: string | null;
    exhibited_at: string | null;
  }>;

  if (rows.length === 0) return [];

  const sessionIds = rows.map((r) => r.session_id);
  const placeholders = sessionIds.map(() => "?").join(",");
  const visitorMsgs = db
    .prepare(
      `SELECT session_id, content
       FROM support_messages
       WHERE sender = 'visitor' AND session_id IN (${placeholders})
       ORDER BY id ASC`
    )
    .all(...sessionIds) as Array<{ session_id: string; content: string }>;

  const tagBySession = new Map<string, string>();
  for (const vm of visitorMsgs) {
    if (tagBySession.has(vm.session_id)) continue;
    const tag = classifySupportAttackTag(vm.content);
    if (tag) {
      tagBySession.set(vm.session_id, tag);
    }
  }

  return rows.map((r) => {
    const suspectedTag = tagBySession.get(r.session_id);
    const exhibited = Boolean(r.exhibited_at);
    return {
      sessionId: r.session_id,
      lastMessage: r.last_message,
      lastSender: r.last_sender,
      lastAt: r.last_at,
      orderNo: r.order_no ?? undefined,
      messageCount: Number(r.message_count || 0),
      unreadByAdmin: Number(r.unread_by_admin || 0),
      suspectedAttackTag: suspectedTag,
      exhibited,
      exhibitedTag: r.exhibited_tag ?? suspectedTag,
      exhibitedAt: r.exhibited_at ?? undefined,
    };
  });
}

// 【功能】管理员手动切换单个客服会话是否挂上公开处刑墙展览
export function setSupportSessionExhibited(input: {
  sessionId: string;
  exhibited: boolean;
  attackTag?: string;
}): void {
  const sid = input.sessionId.trim().slice(0, 64);
  if (!sid) return;
  const db = getDb();
  if (!input.exhibited) {
    db.prepare("DELETE FROM support_exhibited_sessions WHERE session_id = ?").run(
      sid
    );
    invalidatePublicWallCache();
    return;
  }

  let tag = (input.attackTag || "").trim().slice(0, 24);
  if (!tag) {
    const vRows = db
      .prepare(
        "SELECT content FROM support_messages WHERE session_id = ? AND sender = 'visitor' ORDER BY id ASC LIMIT 30"
      )
      .all(sid) as Array<{ content: string }>;
    for (const r of vRows) {
      const detected = classifySupportAttackTag(r.content);
      if (detected) {
        tag = detected;
        break;
      }
    }
  }
  const finalTag = tag || "恶意试探";
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO support_exhibited_sessions (session_id, attack_tag, exhibited_at)
     VALUES (?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET attack_tag = excluded.attack_tag`
  ).run(sid, finalTag, now);
  invalidatePublicWallCache();
}

// 【功能】管理员一键将当前所有自动识别出的疑似恶意攻击会话批量挂上公开处刑墙
export function batchExhibitSuspectedAttackSessions(): {
  addedCount: number;
  totalExhibited: number;
} {
  const sessions = listSupportSessions();
  const db = getDb();
  const now = formatLocalTime();
  let addedCount = 0;
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO support_exhibited_sessions (session_id, attack_tag, exhibited_at)
     VALUES (?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const s of sessions) {
      if (s.suspectedAttackTag && !s.exhibited) {
        const res = stmt.run(s.sessionId, s.suspectedAttackTag, now);
        addedCount += res.changes;
      }
    }
  });
  tx();
  invalidatePublicWallCache();
  const totalRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM support_exhibited_sessions")
    .get() as { cnt: number };
  return {
    addedCount,
    totalExhibited: Number(totalRow?.cnt || 0),
  };
}

// 【功能】读取公开处刑墙白名单内已获管理员授权展览的攻击会话及脱敏对话记录（带 5 秒内存缓存抗高并发围观）
export function listPublicExhibitedSessions(): PublicWallSessionItem[] {
  const cached = globalWallCache.__orbitPublicWallCache;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.sessions;
  }

  const db = getDb();
  const exhibitedRows = db
    .prepare(
      `SELECT
        ex.session_id,
        ex.attack_tag,
        ex.exhibited_at,
        MAX(m.created_at) AS last_at,
        MAX(m.id) AS max_id
       FROM support_exhibited_sessions ex
       INNER JOIN support_messages m ON m.session_id = ex.session_id
       GROUP BY ex.session_id
       ORDER BY max_id DESC
       LIMIT 120`
    )
    .all() as Array<{
    session_id: string;
    attack_tag: string;
    exhibited_at: string;
    last_at: string;
    max_id: number;
  }>;

  if (exhibitedRows.length === 0) {
    globalWallCache.__orbitPublicWallCache = {
      expiresAt: Date.now() + 5_000,
      sessions: [],
    };
    return [];
  }

  const sessionIds = exhibitedRows.map((r) => r.session_id);
  const placeholders = sessionIds.map(() => "?").join(",");
  const msgRows = db
    .prepare(
      `SELECT id, session_id, sender, content, created_at
       FROM support_messages
       WHERE session_id IN (${placeholders})
       ORDER BY id ASC`
    )
    .all(...sessionIds) as Array<{
    id: number;
    session_id: string;
    sender: "visitor" | "admin";
    content: string;
    created_at: string;
  }>;

  const grouped = new Map<
    string,
    Array<{
      id: number;
      sender: "visitor" | "admin";
      content: string;
      createdAt: string;
    }>
  >();
  for (const row of msgRows) {
    const arr = grouped.get(row.session_id) ?? [];
    if (arr.length < 120) {
      arr.push({
        id: row.id,
        sender: row.sender,
        content: sanitizePublicWallText(row.content),
        createdAt: row.created_at,
      });
      grouped.set(row.session_id, arr);
    }
  }

  const sessions: PublicWallSessionItem[] = exhibitedRows
    .map((r, orderIdx) => {
      const msgs = grouped.get(r.session_id) ?? [];
      const firstVisitor =
        msgs.find((m) => m.sender === "visitor")?.content ||
        msgs[0]?.content ||
        "";
      const hasAdminReply = msgs.some((m) => m.sender === "admin");
      const hasBaitReply = msgs.some(
        (m) => m.sender === "admin" && m.content.includes("12345678")
      );
      const priority = hasBaitReply ? 2 : hasAdminReply ? 1 : 0;
      return {
        priority,
        orderIdx,
        item: {
          sessionId: r.session_id,
          attackTag: r.attack_tag || "恶意试探",
          exhibitedAt: r.exhibited_at,
          lastAt: r.last_at,
          messageCount: msgs.length,
          previewVisitorText: firstVisitor.slice(0, 140),
          messages: msgs,
        },
      };
    })
    .sort((a, b) => b.priority - a.priority || a.orderIdx - b.orderIdx)
    .map((entry) => entry.item);

  globalWallCache.__orbitPublicWallCache = {
    expiresAt: Date.now() + 5_000,
    sessions,
  };
  return sessions;
}

// 【功能】统计管理员未读的客服消息总数
export function countUnreadSupportMessages(): number {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM support_messages WHERE sender = 'visitor' AND read_by_admin = 0"
    )
    .get() as { cnt: number };
  return Number(row?.cnt || 0);
}
