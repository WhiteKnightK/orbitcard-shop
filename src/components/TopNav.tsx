"use client";

import Link from "next/link";
import { History, Layers, LayoutGrid, Sparkles, Ticket } from "lucide-react";
import { NavTab } from "@/types/subscription";

export type UiThemePreset = "stone" | "dafeiyu" | "emerald" | "obsidian";

interface TopNavProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  pendingCount: number;
  apiMode: "live" | "demo" | "fallback";
  theme: UiThemePreset;
  brandName?: string;
  logoUrl?: string;
  onOpenRedeem: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "subscribe", label: "商店", icon: LayoutGrid },
  { id: "orders", label: "订单", icon: History },
  { id: "assistant", label: "账号检测", icon: Sparkles },
];

// 【功能】渲染店长锁定主题的前台悬浮毛玻璃胶囊顶栏与 UISegmentedControl 导航（不向买家暴露换肤开关）
export function TopNav({
  activeTab,
  onChangeTab,
  pendingCount,
  apiMode,
  theme,
  brandName,
  logoUrl,
  onOpenRedeem,
}: TopNavProps) {
  const effectiveBrandName =
    brandName?.trim() || (theme === "dafeiyu" ? "大肥鱼代充" : "OrbitPay");
  const effectiveLogoUrl =
    logoUrl?.trim() ||
    (theme === "dafeiyu" ? "/brand/dafeiyu-avatar.webp" : "");

  return (
    <header className="sticky top-0 z-40 w-full px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="ios-glass-bar mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-2.5 rounded-[24px] px-3.5 py-2.5 sm:rounded-full sm:px-4">
        <div className="flex items-center gap-2.5 pl-0.5">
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
                className="h-8.5 w-8.5 rounded-[10px] object-cover shadow-xs ring-1 ring-black/8"
              />
            ) : (
              <span
                style={{
                  background: "var(--ios-accent)",
                  color: "#ffffff",
                }}
                className="flex h-8.5 w-8.5 items-center justify-center rounded-[10px] shadow-xs"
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
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-semibold tracking-tight text-[var(--ios-fg)]">
                  {effectiveBrandName}
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    apiMode === "live" ? "bg-[#34c759]" : "bg-[#ff9500]"
                  }`}
                  title={apiMode === "live" ? "24h 自动发卡在线" : "本地预览"}
                />
              </div>
            </div>
          </button>
        </div>

        <nav className="ios-segmented order-3 flex w-full items-center justify-center gap-0.5 sm:order-2 sm:w-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition sm:flex-initial ${
                  active
                    ? "ios-segment-active font-semibold"
                    : "text-[var(--ios-fg-secondary)] hover:text-[var(--ios-fg)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === "orders" && pendingCount > 0 && (
                  <span
                    style={{
                      background: "var(--ios-accent)",
                      color: "#ffffff",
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
          <Link
            href="/reseller"
            className="v-surface-muted hidden h-8.5 items-center gap-1 rounded-full px-3 text-xs font-semibold text-[var(--ios-fg-secondary)] transition hover:text-[var(--ios-fg)] sm:inline-flex"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--ios-accent)]" />
            <span>货源对接</span>
          </Link>
          <button
            type="button"
            onClick={onOpenRedeem}
            className="v-pill-primary inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>卡密兑换</span>
          </button>
        </div>
      </div>
    </header>
  );
}
