"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  History,
  LayoutGrid,
  Palette,
  Sparkles,
  Ticket,
} from "lucide-react";
import { NavTab } from "@/types/subscription";

export type UiThemePreset = "stone" | "dafeiyu" | "emerald" | "obsidian";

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
  { id: "subscribe", label: "商品大厅", icon: LayoutGrid },
  { id: "orders", label: "查单 / 激活", icon: History },
  { id: "assistant", label: "账号检测", icon: Sparkles },
];

export const THEME_OPTIONS: Array<{
  id: UiThemePreset;
  label: string;
  swatch: string;
}> = [
  { id: "stone", label: "极简亮白（默认）", swatch: "#111827" },
  { id: "dafeiyu", label: "大肥鱼 · 晴空蓝", swatch: "#2563eb" },
  { id: "emerald", label: "翡翠薄荷白", swatch: "#059669" },
  { id: "obsidian", label: "夜间暗黑", swatch: "#1a1c20" },
];

// 【功能】渲染大厂毛玻璃亮色悬浮顶栏、分段导航与多主题切换菜单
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
    <header className="sticky top-0 z-40 w-full border-b border-[var(--v-nav-border)] bg-[var(--v-nav-bg)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6">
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
                className="h-8 w-8 rounded-xl object-cover shadow-xs ring-1 ring-black/10"
              />
            ) : (
              <span
                style={{
                  background: "var(--v-pill-bg)",
                  color: "var(--v-pill-fg)",
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl shadow-xs"
              >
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
            <span className="text-base font-bold tracking-tight text-[var(--v-nav-fg)]">
              {effectiveBrandName}
            </span>
          </button>

          <span className="v-badge-ok hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium md:inline-flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiMode === "live" ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span>
              {apiMode === "live" ? "24h 自动直充在线" : "本地预览模式"}
            </span>
          </span>
        </div>

        <nav
          style={{ background: "var(--v-nav-track)" }}
          className="order-3 flex w-full items-center justify-center gap-1 rounded-full p-1 sm:order-2 sm:w-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                style={
                  active
                    ? {
                        background: "var(--v-nav-active-bg)",
                        color: "var(--v-nav-active-fg)",
                      }
                    : { color: "var(--v-nav-muted)" }
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition sm:text-[13px] ${
                  active
                    ? "font-semibold shadow-2xs"
                    : "hover:text-[var(--v-nav-fg)]"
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
              className="v-surface-subtle inline-flex h-8.5 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--v-fg-muted)] transition hover:border-[var(--v-border-strong)] hover:text-[var(--v-fg)]"
            >
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">主题</span>
            </button>

            {themeMenuOpen && (
              <div className="v-card absolute right-0 mt-2 w-48 rounded-2xl p-1.5 text-xs shadow-xl">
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
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition ${
                        active
                          ? "v-badge-sage font-semibold"
                          : "text-[var(--v-fg-muted)] hover:bg-[var(--v-bg-muted)] hover:text-[var(--v-fg)]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          style={{ background: opt.swatch }}
                          className="h-3 w-3 rounded-full ring-1 ring-black/15"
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
            className="v-pill-primary inline-flex h-8.5 items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-2xs"
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>卡密兑换</span>
          </button>
        </div>
      </div>
    </header>
  );
}
