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

// 【功能】获取管理后台所有客服会话摘要列表（按最新消息倒序）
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
        agg.unread_by_admin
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
       ORDER BY m.id DESC
       LIMIT 100`
    )
    .all() as Array<{
    session_id: string;
    last_message: string;
    last_sender: "visitor" | "admin";
    last_at: string;
    order_no: string | null;
    message_count: number;
    unread_by_admin: number;
  }>;

  return rows.map((r) => ({
    sessionId: r.session_id,
    lastMessage: r.last_message,
    lastSender: r.last_sender,
    lastAt: r.last_at,
    orderNo: r.order_no ?? undefined,
    messageCount: Number(r.message_count || 0),
    unreadByAdmin: Number(r.unread_by_admin || 0),
  }));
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
