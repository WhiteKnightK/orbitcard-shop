"use client";

import Link from "next/link";
import { History, LayoutGrid, Shield, Sparkles } from "lucide-react";
import { NavTab } from "@/types/subscription";

interface TopNavProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  pendingCount: number;
  apiMode: "live" | "demo" | "fallback";
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "subscribe", label: "订阅充值", icon: LayoutGrid },
  { id: "orders", label: "订单查询", icon: History },
  { id: "assistant", label: "账号小助手", icon: Sparkles },
];

// 【功能】顶部状态栏与极简免登录主导航组件
export function TopNav({
  activeTab,
  onChangeTab,
  pendingCount,
  apiMode,
}: TopNavProps) {
  return (
    <header className="w-full">
      <div className="border-b border-[#e6ebe3] bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-2 w-2 rounded-full ring-4 ${
                apiMode === "live"
                  ? "bg-emerald-500 ring-emerald-500/15"
                  : "bg-amber-500 ring-amber-500/15"
              }`}
            />
            <span
              className={`text-xs font-medium ${
                apiMode === "live" ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {apiMode === "live"
                ? "Orbitcard 真实通道已连接"
                : "API 已接入（未配置密钥，当前演示模式）"}
            </span>
            <span className="hidden text-xs text-neutral-400 sm:inline">
              · 免注册即买即充 · 7×24h 自动履约
            </span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onChangeTab("orders")}
              className="text-xs font-medium text-neutral-600 transition hover:text-[#141915]"
            >
              凭订单号查进度 →
            </button>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-full border border-[#e4e9e1] bg-[#f8faf7] px-2.5 py-1 text-[11px] font-medium text-neutral-600 transition hover:border-[#cfd8cb] hover:text-[#141915]"
            >
              <Shield className="h-3 w-3" />
              <span>管理后台</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-4 pt-6 pb-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#141915] sm:text-[26px]">
            AI 订阅充值中心
          </h1>
          <p className="mt-1 text-xs text-neutral-500">
            无需注册，选择套餐并粘贴账号凭证，单次支付后系统自动为您开通官方会员
          </p>
        </div>

        <nav className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[#e4e9e1] bg-white/90 p-1 shadow-xs">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition sm:text-[13px] ${
                  active
                    ? "bg-[#141915] text-white shadow-xs"
                    : "text-neutral-600 hover:bg-[#f2f5f0] hover:text-[#141915]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === "orders" && pendingCount > 0 && (
                  <span
                    className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
                      active
                        ? "bg-emerald-500 text-white"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
