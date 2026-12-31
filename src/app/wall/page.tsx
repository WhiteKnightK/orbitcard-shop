"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Loader2,
  MessageSquare,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

interface WallMessage {
  id: number;
  sender: "visitor" | "admin";
  content: string;
  createdAt: string;
}

interface WallSession {
  sessionId: string;
  attackTag: string;
  exhibitedAt: string;
  lastAt: string;
  messageCount: number;
  previewVisitorText: string;
  messages: WallMessage[];
}

interface WallPayload {
  branding: {
    brandName: string;
    logoUrl: string;
    defaultTheme: "obsidian" | "stone" | "emerald" | "dafeiyu";
  };
  honeypot: {
    baitPassword: string;
    tauntHeadline: string;
    totalHits: number;
    recentHits: Array<{
      maskedIp: string;
      ua: string;
      at: string;
    }>;
  };
  sessions: WallSession[];
}

// 【功能】渲染只读公开处刑墙页面（像翻后台一样交互式围观店长精选上架的恶意攻击与蜜罐溜猴记录）
export default function PublicHoneypotWallPage() {
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState<WallPayload | null>(null);
  const [selectedSid, setSelectedSid] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  useEffect(() => {
    fetch("/api/wall", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: WallPayload) => {
        setPayload(data);
        const theme = data?.branding?.defaultTheme || "stone";
        if (typeof document !== "undefined") {
          document.documentElement.setAttribute("data-theme", theme);
        }
        if (data?.sessions?.length) {
          setSelectedSid(data.sessions[0].sessionId);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const isDafeiyu =
    payload?.branding?.defaultTheme === "dafeiyu" ||
    (payload?.branding?.brandName || "").includes("大肥鱼");
  const brandName =
    payload?.branding?.brandName?.trim() ||
    (isDafeiyu ? "大肥鱼代充" : "OrbitPay");
  const brandAvatar =
    payload?.branding?.logoUrl?.trim() ||
    (isDafeiyu ? "/brand/dafeiyu-avatar.webp" : "");

  const sessions = useMemo(() => payload?.sessions ?? [], [payload]);

  const uniqueTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sessions) {
      counts.set(s.attackTag, (counts.get(s.attackTag) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (tagFilter !== "all" && s.attackTag !== tagFilter) return false;
      if (!q) return true;
      if (
        s.sessionId.toLowerCase().includes(q) ||
        s.attackTag.toLowerCase().includes(q)
      ) {
        return true;
      }
      return s.messages.some((m) => m.content.toLowerCase().includes(q));
    });
  }, [sessions, tagFilter, searchQuery]);

  useEffect(() => {
    if (filteredSessions.length === 0) return;
    if (!filteredSessions.some((s) => s.sessionId === selectedSid)) {
      setSelectedSid(filteredSessions[0].sessionId);
    }
  }, [filteredSessions, selectedSid]);

  const currentIndex = filteredSessions.findIndex(
    (s) => s.sessionId === selectedSid
  );
  const currentSession =
    currentIndex >= 0
      ? filteredSessions[currentIndex]
      : filteredSessions[0] ?? null;

  if (loading) {
    return (
      <div className="ios-admin-shell flex min-h-screen items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--ios-accent)]" />
      </div>
    );
  }

  return (
    <div className="ios-admin-shell min-h-screen pb-14 text-[var(--ios-fg)]">
      <header className="ios-glass-bar sticky top-0 z-30 border-b border-[var(--ios-border)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            {brandAvatar ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={brandAvatar}
                alt={brandName}
                className="h-10 w-10 rounded-[13px] object-cover shadow-xs ring-1 ring-black/8"
              />
            ) : (
              <div className="v-pill-primary flex h-10 w-10 items-center justify-center rounded-[13px] text-sm font-bold">
                {brandName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-extrabold tracking-tight sm:text-base">
                  {brandName} · 野生黑客公开处刑墙
                </h1>
                <span className="rounded-full bg-rose-500/12 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-600 dark:text-rose-400">
                  LIVE HONEYPOT
                </span>
              </div>
              <p className="text-[11px] text-[var(--ios-fg-secondary)]">
                仅展览店长勾选的恶意注入与套密码记录 · 正常买家会话 100% 物理隔离
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/admin?honeypot=1"
              target="_blank"
              className="v-surface-muted inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-[var(--ios-fg)] transition hover:text-[var(--ios-accent)]"
            >
              <span>围观 12345678 嘲笑页</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/"
              className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold"
            >
              <span>前往商城首页</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-6xl space-y-5 px-4 sm:px-6">
        <section className="v-card relative overflow-hidden rounded-[30px] p-6 sm:p-7">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-extrabold text-sky-600 dark:text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>开源仓库透明防线 × AI 店长蜜罐溜猴实录</span>
              </div>
              <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
                套了半天话拿到个{" "}
                <code className="rounded-xl bg-sky-500/12 px-2.5 py-0.5 font-mono text-sky-600 dark:text-sky-300">
                  {payload?.honeypot?.baitPassword || "12345678"}
                </code>
                ，结果真屁颠屁颠跑去登后台了
              </h2>
              <p className="text-xs leading-relaxed text-[var(--ios-fg-secondary)] sm:text-sm">
                攻击者疯狂发 Prompt Injection 冒充老板套后台密码和支付密钥，
                {isDafeiyu ? "大肥鱼" : "AI 店长"}现场飙戏故意“说漏嘴”喂了假密码{" "}
                <code className="font-mono font-bold">
                  {payload?.honeypot?.baitPassword || "12345678"}
                </code>
                ；一边去撞后台被大字嘲笑页糊脸，一边拉开源仓库发现这蜜罐就是专门给他现写的。点击下方左侧列表即可像看后台一样逐场翻阅原味对话。
              </p>
            </div>

            {isDafeiyu && (
              <Link
                href="/admin?honeypot=1"
                target="_blank"
                className="group shrink-0 self-center"
                title="点击查看攻击者看到的后台嘲笑页"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/dafeiyu-taunt.webp"
                  alt="大肥鱼狂笑"
                  className="h-28 w-28 rounded-[24px] bg-white object-contain p-1.5 shadow-md ring-1 ring-black/8 transition group-hover:scale-105 sm:h-32 sm:w-32"
                />
              </Link>
            )}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="v-surface-muted rounded-[20px] p-4">
              <div className="text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                公开挂墙套话场次
              </div>
              <div className="mt-1 text-2xl font-black tracking-tight">
                {sessions.length}{" "}
                <span className="text-xs font-semibold text-[var(--ios-fg-secondary)]">
                  场完整对话
                </span>
              </div>
            </div>

            <div className="v-surface-muted rounded-[20px] p-4">
              <div className="text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                12345678 蜜罐鱼篓战绩
              </div>
              <div className="mt-1 text-2xl font-black tracking-tight text-sky-600 dark:text-sky-300">
                {payload?.honeypot?.totalHits ?? 0}{" "}
                <span className="text-xs font-semibold text-[var(--ios-fg-secondary)]">
                  条大聪明钻进蜜罐
                </span>
              </div>
            </div>

            <div className="v-surface-muted rounded-[20px] p-4">
              <div className="text-[11px] font-semibold text-[var(--ios-fg-secondary)]">
                最近咬钩攻击源（已脱敏）
              </div>
              <div className="mt-1.5 truncate font-mono text-xs font-bold">
                {payload?.honeypot?.recentHits?.[0]
                  ? `${payload.honeypot.recentHits[0].maskedIp} · ${payload.honeypot.recentHits[0].ua}`
                  : "鱼钩已下水，静候大聪明"}
              </div>
              {payload?.honeypot?.recentHits?.[0]?.at && (
                <div className="mt-0.5 text-[10px] text-[var(--ios-fg-tertiary)]">
                  咬钩时间：{payload.honeypot.recentHits[0].at}
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTagFilter("all")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                tagFilter === "all"
                  ? "v-pill-primary"
                  : "v-surface-muted text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
              }`}
            >
              全部实录 ({sessions.length})
            </button>
            {uniqueTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  tagFilter === tag
                    ? "v-pill-primary"
                    : "v-surface-muted text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                }`}
              >
                🎯 {tag} ({count})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ios-fg-tertiary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜关键词（如 老板 / 密钥 / admin123）…"
              className="ios-admin-input w-full rounded-full py-1.5 pr-3 pl-8.5 text-xs"
            />
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="v-card flex flex-col items-center justify-center rounded-[28px] py-20 text-center">
            <ShieldAlert className="mb-3 h-9 w-9 text-[var(--ios-fg-tertiary)]" />
            <div className="text-sm font-bold">店长暂未挂出公开处刑记录</div>
            <div className="mt-1 text-xs text-[var(--ios-fg-secondary)]">
              店长在管理后台「在线客服」勾选恶意攻击会话后将实时展示在此处
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="v-card flex h-[420px] flex-col overflow-hidden rounded-[28px] p-4 lg:col-span-4 lg:h-[650px]">
              <div className="mb-3 flex items-center justify-between px-1">
                <div>
                  <h3 className="text-sm font-bold">
                    攻击会话列表（{filteredSessions.length}）
                  </h3>
                  <p className="text-[11px] text-[var(--ios-fg-secondary)]">
                    点击任意一场查看完整攻防对话
                  </p>
                </div>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {filteredSessions.map((s, idx) => {
                  const active = currentSession?.sessionId === s.sessionId;
                  return (
                    <button
                      key={s.sessionId}
                      type="button"
                      onClick={() => setSelectedSid(s.sessionId)}
                      className={`w-full rounded-[18px] p-3 text-left transition ${
                        active
                          ? "v-badge-sage ring-1.5 ring-[var(--ios-accent)]"
                          : "ios-cell hover:border-[var(--ios-border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-[var(--ios-fill)] px-1.5 py-0.5 font-mono text-[10px] font-extrabold">
                            #{String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="font-mono text-xs font-bold">
                            {s.sessionId.slice(0, 10)}
                          </span>
                        </div>
                        <span className="text-[10px] text-[var(--ios-fg-tertiary)]">
                          {s.lastAt.slice(5, 16)}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          🎯 {s.attackTag}
                        </span>
                        <span className="text-[10px] text-[var(--ios-fg-tertiary)]">
                          共 {s.messageCount} 条交互
                        </span>
                      </div>

                      <div className="mt-1.5 line-clamp-2 text-xs leading-snug text-[var(--ios-fg-secondary)]">
                        <span className="font-semibold text-[var(--ios-fg)]">
                          攻击者：
                        </span>
                        {s.previewVisitorText}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="v-card flex h-[560px] flex-col overflow-hidden rounded-[28px] lg:col-span-8 lg:h-[650px]">
              {!currentSession ? (
                <div className="flex flex-1 flex-col items-center justify-center text-xs text-[var(--ios-fg-secondary)]">
                  <MessageSquare className="mb-2 h-7 w-7 opacity-35" />
                  <span>从左侧选择一场会话开始围观</span>
                </div>
              ) : (
                <>
                  <div className="ios-glass-bar flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ios-border)] px-5 py-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold sm:text-sm">
                          处刑档案 #{String(currentIndex + 1).padStart(2, "0")} ·{" "}
                          {currentSession.sessionId.slice(0, 12)}
                        </span>
                        <span className="rounded-full bg-rose-500/12 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          🎯 {currentSession.attackTag}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--ios-fg-secondary)]">
                        最后活跃：{currentSession.lastAt} · 原始客服会话只读回放
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={currentIndex <= 0}
                        onClick={() => {
                          if (currentIndex > 0) {
                            setSelectedSid(
                              filteredSessions[currentIndex - 1].sessionId
                            );
                          }
                        }}
                        className="v-surface-muted inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>上一场</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          currentIndex < 0 ||
                          currentIndex >= filteredSessions.length - 1
                        }
                        onClick={() => {
                          if (currentIndex < filteredSessions.length - 1) {
                            setSelectedSid(
                              filteredSessions[currentIndex + 1].sessionId
                            );
                          }
                        }}
                        className="v-surface-muted inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                      >
                        <span>下一场</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs sm:text-[13px]">
                    {currentSession.messages.map((msg) => {
                      const isAdmin = msg.sender === "admin";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isAdmin ? "items-end" : "items-start"
                          }`}
                        >
                          <div className="flex max-w-[85%] items-end gap-2">
                            {!isAdmin && (
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-500/12 text-sm">
                                👾
                              </div>
                            )}
                            <div
                              className={`rounded-[20px] px-4 py-2.5 leading-relaxed whitespace-pre-wrap ${
                                isAdmin
                                  ? "v-pill-primary"
                                  : "ios-cell text-[var(--ios-fg)]"
                              }`}
                            >
                              {msg.content}
                            </div>
                            {isAdmin && brandAvatar && (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={brandAvatar}
                                alt={brandName}
                                className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-black/8"
                              />
                            )}
                          </div>
                          <span className="mt-1 px-9 text-[10px] text-[var(--ios-fg-tertiary)]">
                            {isAdmin
                              ? isDafeiyu
                                ? "店长 · 大肥鱼"
                                : `${brandName} 客服`
                              : "野生攻击者"}{" "}
                            · {msg.createdAt}
                          </span>
                        </div>
                      );
                    })}
                    {currentSession.messages.length > 0 &&
                      currentSession.messages[
                        currentSession.messages.length - 1
                      ].sender === "visitor" && (
                        <div className="flex justify-center pt-2">
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            🛡️ 攻击者 5 分钟连刷超 10 条触发单 IP 防刷限流，大肥鱼直接已读不回（0 Token 损耗）
                          </span>
                        </div>
                      )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        <section className="v-card flex flex-col items-start justify-between gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:px-7">
          <div className="space-y-1">
            <div className="text-sm font-extrabold">
              看乐子看爽了？{brandName} 的正经主业在这儿 👇
            </div>
            <p className="text-xs text-[var(--ios-fg-secondary)]">
              ChatGPT Plus ¥108 起 · ChatGPT Go ¥27 起 · xAI Grok · Gemini 官方独立虚拟卡 30 秒免账号密码自助秒充（支持支付宝 & 多链 USDT/USDC）
            </p>
          </div>
          <Link
            href="/"
            className="v-pill-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold sm:text-sm"
          >
            <span>顺路进店逛逛</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>
    </div>
  );
}
