"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";

interface SupportMsg {
  id: number;
  sessionId: string;
  sender: "visitor" | "admin";
  content: string;
  orderNo?: string;
  createdAt: string;
}

interface SiteContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

interface SupportChatWidgetProps {
  latestOrderNo?: string;
  contacts?: SiteContactItem[];
  isDafeiyu?: boolean;
  brandName?: string;
  avatarUrl?: string;
  mascotUrl?: string;
  aiEnabled?: boolean;
}

const QUICK_QUESTIONS = [
  "美区号能买¥108特惠区吗？",
  "不用给密码具体怎么充？",
  "正规卡吗？会不会封号？",
];

// 【功能】前台右下角 Apple iOS 风格免登录在线客服气泡窗（支持可选 AI 客服实时聊天、快捷提问与 PushPlus 推送）
export function SupportChatWidget({
  latestOrderNo,
  contacts = [],
  isDafeiyu = false,
  brandName = "",
  avatarUrl = "",
  mascotUrl = "",
  aiEnabled = false,
}: SupportChatWidgetProps) {
  const headerAvatar = isDafeiyu
    ? avatarUrl.trim() || "/brand/dafeiyu-avatar.webp"
    : avatarUrl.trim();
  const emptyMascotImg = isDafeiyu
    ? mascotUrl.trim() || "/brand/dafeiyu-mascot.webp"
    : mascotUrl.trim();
  const agentDisplayName = isDafeiyu
    ? "店长 · 大肥鱼"
    : brandName.trim()
    ? `${brandName.trim()} 客服`
    : "平台在线客服";
  const senderLabel = isDafeiyu ? "大肥鱼" : "客服";
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingVisitorText, setPendingVisitorText] = useState<string | null>(
    null
  );
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverCode, setRecoverCode] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const fetchMessages = useCallback(
    async (markRead = false, overrideSessionId?: string) => {
      try {
        const params = new URLSearchParams();
        if (markRead) params.set("markRead", "1");
        if (overrideSessionId) params.set("sessionId", overrideSessionId);
        const qs = params.toString();
        const res = await fetch(
          `/api/support/messages${qs ? `?${qs}` : ""}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          sessionId?: string | null;
          recoveryToken?: string | null;
          messages?: SupportMsg[];
          unreadCount?: number;
        };
        if (data.sessionId) setSessionId(data.sessionId);
        if (data.recoveryToken) setRecoveryToken(data.recoveryToken);
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
        if (typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      } catch {}
    },
    []
  );

  useEffect(() => {
    void fetchMessages(open);
    const timer = setInterval(() => {
      if (!sending) {
        void fetchMessages(open);
      }
    }, 5_000);
    return () => clearInterval(timer);
  }, [open, sending, fetchMessages]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, messages.length, pendingVisitorText]);

  const sendText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;
    setSending(true);
    setErrorHint(null);
    setInput("");
    setPendingVisitorText(text);
    try {
      const res = await fetch("/api/support/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: text,
          orderNo: latestOrderNo,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: SupportMsg;
        aiReply?: SupportMsg | null;
        recoveryToken?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorHint(data.error || "发送失败，请稍后再试");
        setInput(text);
        return;
      }
      if (data.recoveryToken) setRecoveryToken(data.recoveryToken);
      if (data.message) {
        setSessionId(data.message.sessionId);
        setMessages((prev) => {
          const next = [...prev, data.message!];
          if (data.aiReply) {
            next.push(data.aiReply);
          }
          return next;
        });
      }
    } finally {
      setPendingVisitorText(null);
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendText(input);
  };

  const handleRecoverSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = recoverCode.trim();
    if (!cleaned) return;
    await fetchMessages(true, cleaned);
    setRecoverCode("");
    setRecoverOpen(false);
  };

  return (
    <div className="fixed right-5 bottom-5 z-40">
      {open && (
        <div className="ios-sheet mb-3 flex h-[495px] w-[348px] flex-col overflow-hidden rounded-[28px] sm:w-[386px]">
          <div className="ios-glass-bar flex items-center justify-between border-b border-[var(--ios-border)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              {headerAvatar ? (
                <img
                  src={headerAvatar}
                  alt={agentDisplayName}
                  className="h-9 w-9 rounded-full object-cover ring-1 ring-black/8"
                />
              ) : (
                <div className="v-badge-sage flex h-9 w-9 items-center justify-center rounded-full">
                  <MessageSquare className="h-4 w-4" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ios-fg)]">
                  <span>{agentDisplayName}</span>
                  <span className="h-2 w-2 rounded-full bg-[var(--ios-green)]" />
                  {aiEnabled && (
                    <span className="v-badge-sage inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.2 text-[9.5px] font-semibold">
                      <Sparkles className="h-2.5 w-2.5" />
                      <span>秒回在线</span>
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[var(--ios-fg-secondary)]">
                  {isDafeiyu && aiEnabled
                    ? "可随时找大肥鱼闲聊或问代充，消息同步推后台"
                    : aiEnabled
                    ? "智能客服秒回解答，消息同步推送店主后台"
                    : "留言实时推送至店主手机，无需注册"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="v-surface-muted rounded-full p-1.5 text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="border-b border-[var(--ios-border)] bg-[var(--ios-card-solid)] px-3.5 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              {sessionId ? (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      recoveryToken || sessionId
                    );
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                  title="点击复制完整签名找回码，换设备可找回记录"
                >
                  <span>复制找回码 ({sessionId.slice(0, 10)}…)</span>
                  {copiedId ? (
                    <Check className="h-3 w-3 text-[var(--ios-green)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              ) : (
                <span className="text-[10px] text-[var(--ios-fg-tertiary)]">
                  发消息后自动生成会话找回码
                </span>
              )}

              <button
                type="button"
                onClick={() => setRecoverOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--ios-accent)] hover:underline"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>{recoverOpen ? "取消" : "找回对话"}</span>
              </button>
            </div>

            {recoverOpen && (
              <form
                onSubmit={handleRecoverSession}
                className="mt-2 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={recoverCode}
                  onChange={(e) => setRecoverCode(e.target.value)}
                  placeholder="粘贴完整找回码（v_xxxx.xxxx）"
                  className="ios-admin-input min-w-0 flex-1 rounded-full px-3 py-1 font-mono text-[11px]"
                />
                <button
                  type="submit"
                  className="v-pill-primary rounded-full px-3 py-1 text-[10px] font-semibold"
                >
                  恢复
                </button>
              </form>
            )}

            {contacts.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-[var(--ios-border)] pt-1.5">
                {contacts.slice(0, 4).map((c) => {
                  const isUrl = /^https?:\/\//i.test(c.value);
                  return isUrl ? (
                    <a
                      key={c.id}
                      href={c.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="v-surface-muted rounded-full px-2.5 py-0.5 text-[10px] font-medium text-[var(--ios-fg)] transition hover:text-[var(--ios-accent)]"
                    >
                      {c.label}
                    </a>
                  ) : (
                    <span
                      key={c.id}
                      className="v-surface-muted rounded-full px-2.5 py-0.5 text-[10px] text-[var(--ios-fg-secondary)]"
                    >
                      {c.label}: <span className="font-mono">{c.value}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
            {messages.length === 0 && !pendingVisitorText && (
              <div className="space-y-2.5">
                <div className="ios-cell flex items-center gap-3 rounded-[20px] p-3.5 text-[var(--ios-fg-secondary)]">
                  {emptyMascotImg && (
                    <img
                      src={emptyMascotImg}
                      alt={senderLabel}
                      className="h-14 w-14 shrink-0 object-contain"
                    />
                  )}
                  <span className="leading-relaxed">
                    {isDafeiyu
                      ? "嗨～我是值班店长大肥鱼！不管你想问选哪个区最便宜、怎么拿充值凭证，还是单纯找我唠嗑，直接发消息我就秒回你～"
                      : "你好！有充值问题、卡密咨询或需要协助，直接在这里发消息即可，客服会第一时间为你解答。"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendText(q)}
                      className="ios-cell rounded-full px-3 py-1.5 text-[11px] font-medium text-[var(--ios-accent)] transition hover:border-[var(--ios-border-strong)]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isVisitor = msg.sender === "visitor";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isVisitor ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[84%] rounded-[18px] px-3.5 py-2 leading-relaxed whitespace-pre-wrap ${
                      isVisitor
                        ? "v-pill-primary"
                        : "ios-cell text-[var(--ios-fg)]"
                    }`}
                  >
                    {msg.content}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-[var(--ios-fg-tertiary)]">
                    {isVisitor ? "我" : senderLabel} ·{" "}
                    {msg.createdAt.slice(11, 16)}
                  </span>
                </div>
              );
            })}

            {pendingVisitorText && (
              <>
                <div className="flex flex-col items-end">
                  <div className="v-pill-primary max-w-[84%] rounded-[18px] px-3.5 py-2 leading-relaxed whitespace-pre-wrap">
                    {pendingVisitorText}
                  </div>
                </div>
                {aiEnabled && (
                  <div className="flex items-center gap-2">
                    <div className="ios-cell inline-flex items-center gap-1.5 rounded-[18px] px-3.5 py-2 text-[11px] text-[var(--ios-fg-secondary)]">
                      <Loader2 className="h-3 w-3 animate-spin text-[var(--ios-accent)]" />
                      <span>
                        {isDafeiyu ? "大肥鱼正在敲字回复…" : "客服正在输入…"}
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}

            {errorHint && (
              <div className="rounded-[14px] border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-500">
                {errorHint}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-[var(--ios-border)] bg-[var(--ios-card-solid)] p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isDafeiyu ? "跟大肥鱼聊聊或问怎么充值…" : "输入问题，按回车发送…"
              }
              className="ios-admin-input min-w-0 flex-1 rounded-full px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="v-pill-primary inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="v-pill-primary ml-auto flex items-center gap-2 rounded-full py-2 pr-4 pl-2.5 text-xs font-semibold shadow-xl"
      >
        {headerAvatar ? (
          <img
            src={headerAvatar}
            alt={senderLabel}
            className="h-6 w-6 rounded-full object-cover ring-1 ring-white/40"
          />
        ) : (
          <MessageSquare className="ml-1 h-3.5 w-3.5" />
        )}
        <span>
          {isDafeiyu
            ? aiEnabled
              ? "找大肥鱼聊聊"
              : "大肥鱼客服"
            : "在线客服"}
        </span>
        {unreadCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#34c759] px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
