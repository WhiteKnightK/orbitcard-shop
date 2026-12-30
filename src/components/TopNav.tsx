"use client";

import { useEffect, useRef, useState } from "react";
import { Check, History, LayoutGrid, Palette, Sparkles, Ticket } from "lucide-react";
import { NavTab } from "@/types/subscription";

export type UiThemePreset = "obsidian" | "stone" | "emerald" | "dafeiyu";

interface TopNavProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  pendingCount: number;
  apiMode: "live" | "demo" | "fallback";
  theme: UiThemePreset;
  onSelectTheme: (next: UiThemePreset) => void;
  brandName?: string;
  logoUrl?: string;
  onOpenRedeem: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "subscribe", label: "商品分类", icon: LayoutGrid },
  { id: "orders", label: "查单 / 激活", icon: History },
  { id: "assistant", label: "账号检测", icon: Sparkles },
];

export const THEME_OPTIONS: Array<{
  id: UiThemePreset;
  label: string;
  swatch: string;
}> = [
  { id: "obsidian", label: "曜石极简（默认）", swatch: "#1f2020" },
  { id: "stone", label: "暖石浅色", swatch: "#f5f4ef" },
  { id: "emerald", label: "翡翠清爽", swatch: "#14532d" },
  { id: "dafeiyu", label: "大肥鱼 · 深海蓝", swatch: "#2563eb" },
];

// 【功能】渲染支持多主题切换与开源白标品牌 Logo 的悬浮胶囊顶部导航栏
export function TopNav({
  activeTab,
  onChangeTab,
  pendingCount,
  apiMode,
  theme,
  onSelectTheme,
  brandName,
  logoUrl,
  onOpenRedeem,
}: TopNavProps) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [themeMenuOpen]);

  const effectiveBrandName =
    brandName?.trim() || (theme === "dafeiyu" ? "大肥鱼代充" : "OrbitPay");
  const effectiveLogoUrl =
    logoUrl?.trim() ||
    (theme === "dafeiyu" ? "/brand/dafeiyu-avatar.webp" : "");

  return (
    <header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-6 sm:pt-4">
      <div
        style={{
          background: "var(--v-nav-bg)",
          borderColor: "var(--v-nav-border)",
        }}
        className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[#f3f2ed] shadow-lg backdrop-blur-md sm:px-5"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChangeTab("subscribe")}
            className="flex items-center gap-2.5 text-left"
          >
            {effectiveLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={effectiveLogoUrl}
                alt={effectiveBrandName}
                className="h-7.5 w-7.5 rounded-lg object-cover ring-1 ring-white/20"
              />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#e2e5cf] text-[#141513]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-4.5 w-4.5"
                  aria-hidden="true"
                >
                  <circle
                    cx="12"
                    cy="12"
                    r="3.2"
                    className="fill-current"
                  />
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="9"
                    ry="4.2"
                    transform="rotate(-28 12 12)"
                    stroke="currentColor"
                    strokeWidth="1.9"
                  />
                  <circle
                    cx="18.8"
                    cy="8.4"
                    r="1.5"
                    className="fill-current"
                  />
                </svg>
              </span>
            )}
            <span className="text-[15px] font-semibold tracking-tight text-white">
              {effectiveBrandName}
            </span>
          </button>

          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-[#d6d8c8] md:inline-flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiMode === "live" ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span>
              {apiMode === "live" ? "24h 自动发卡直充" : "本地预览模式"}
            </span>
          </span>
        </div>

        <nav className="order-3 flex w-full items-center justify-center gap-1 border-t border-white/10 pt-2 sm:order-2 sm:w-auto sm:border-t-0 sm:pt-0">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition sm:text-[13px] ${
                  active
                    ? "bg-white/14 text-white"
                    : "text-[#a9a8a1] hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === "orders" && pendingCount > 0 && (
                  <span
                    style={{
                      background: "var(--v-pill-bg)",
                      color: "var(--v-pill-fg)",
                    }}
                    className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="order-2 flex items-center gap-2 sm:order-3">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((v) => !v)}
              title="切换界面主题"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-2.5 text-xs text-[#d6d5ce] transition hover:bg-white/12 hover:text-white"
            >
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">主题</span>
            </button>

            {themeMenuOpen && (
              <div className="absolute right-0 mt-2 w-44 rounded-2xl border border-white/12 bg-[#1b1d21] p-1.5 text-xs text-white shadow-2xl">
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSelectTheme(opt.id);
                        setThemeMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition ${
                        active
                          ? "bg-white/12 font-semibold text-white"
                          : "text-neutral-300 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          style={{ background: opt.swatch }}
                          className="h-3 w-3 rounded-full ring-1 ring-white/30"
                        />
                        <span>{opt.label}</span>
                      </span>
                      {active && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenRedeem}
            style={{
              background: "var(--v-pill-bg)",
              color: "var(--v-pill-fg)",
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90"
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>卡密兑换</span>
          </button>
        </div>
      </div>
    </header>
  );
}
