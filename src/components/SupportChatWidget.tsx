"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, MessageSquare, RotateCcw, Send, X } from "lucide-react";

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
}

// 【功能】前台右下角极简免登录在线客服气泡窗（支持会话码跨设备找回、联系方式展示与 PushPlus 推送）
export function SupportChatWidget({
  latestOrderNo,
  contacts = [],
}: SupportChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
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
      } catch {
        // Ignore transient poll error
      }
    },
    []
  );

  useEffect(() => {
    void fetchMessages(open);
    const timer = setInterval(() => {
      void fetchMessages(open);
    }, 5_000);
    return () => clearInterval(timer);
  }, [open, fetchMessages]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/support/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: text,
          orderNo: latestOrderNo,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          message?: SupportMsg;
          recoveryToken?: string;
        };
        if (data.recoveryToken) setRecoveryToken(data.recoveryToken);
        if (data.message) {
          setSessionId(data.message.sessionId);
          setMessages((prev) => [...prev, data.message!]);
        }
        setInput("");
      }
    } finally {
      setSending(false);
    }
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
        <div className="mb-3 flex h-[470px] w-[345px] flex-col overflow-hidden rounded-3xl border border-[#dce4d9] bg-white shadow-xl sm:w-[380px]">
          <div className="flex items-center justify-between bg-[#141915] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <div>
                <div className="text-xs font-semibold">平台在线客服</div>
                <div className="text-[10px] text-neutral-400">
                  留言实时推送至店主微信，无需注册
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full p-1 text-neutral-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Session recovery bar + optional platform contacts */}
          <div className="border-b border-[#edf1eb] bg-white px-3.5 py-2 text-[11px]">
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
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-neutral-500 hover:text-[#141915]"
                  title="点击复制完整签名找回码，换设备可找回记录"
                >
                  <span>复制找回码 ({sessionId.slice(0, 10)}…)</span>
                  {copiedId ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              ) : (
                <span className="text-[10px] text-neutral-400">
                  发消息后自动生成会话找回码
                </span>
              )}

              <button
                type="button"
                onClick={() => setRecoverOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 hover:underline"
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
                  className="min-w-0 flex-1 rounded-lg border border-[#dce4d9] bg-[#fafbf9] px-2.5 py-1 font-mono text-[11px] outline-none focus:border-emerald-500 focus:bg-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#141915] px-2.5 py-1 text-[10px] font-medium text-white hover:bg-neutral-800"
                >
                  恢复
                </button>
              </form>
            )}

            {contacts.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-[#f2f5f0] pt-1.5">
                {contacts.slice(0, 4).map((c) => {
                  const isUrl = /^https?:\/\//i.test(c.value);
                  return isUrl ? (
                    <a
                      key={c.id}
                      href={c.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-[#f3f6f1] px-2 py-0.5 text-[10px] font-medium text-[#141915] hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      {c.label}
                    </a>
                  ) : (
                    <span
                      key={c.id}
                      className="rounded-full bg-[#f3f6f1] px-2 py-0.5 text-[10px] text-neutral-700"
                    >
                      {c.label}: <span className="font-mono">{c.value}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#f7faf6] p-3.5 text-xs">
            {messages.length === 0 ? (
              <div className="rounded-2xl border border-[#e4e9e1] bg-white p-3.5 text-neutral-600">
                你好！有充值问题、卡密咨询或需要协助，直接在这里发消息即可，店主手机会实时收到微信推送并回复你。
              </div>
            ) : (
              messages.map((msg) => {
                const isVisitor = msg.sender === "visitor";
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isVisitor ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2 leading-relaxed whitespace-pre-wrap ${
                        isVisitor
                          ? "bg-[#141915] text-white"
                          : "border border-emerald-200 bg-emerald-50 text-[#141915]"
                      }`}
                    >
                      {msg.content}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-neutral-400">
                      {isVisitor ? "我" : "客服"} · {msg.createdAt.slice(11, 16)}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-[#e6ebe3] bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入问题，按回车发送…"
              className="min-w-0 flex-1 rounded-xl border border-[#dce4d9] bg-[#fafbf9] px-3 py-2 text-xs text-[#141915] outline-none focus:border-emerald-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-50"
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
        className="ml-auto flex items-center gap-2 rounded-full bg-[#141915] px-4 py-3 text-xs font-semibold text-white shadow-lg transition hover:bg-neutral-800"
      >
        <MessageSquare className="h-4 w-4 text-emerald-400" />
        <span>在线客服</span>
        {unreadCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
