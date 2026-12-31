"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { clsx, type ClassValue } from "clsx";
import { X } from "lucide-react";
import { twMerge } from "tailwind-merge";

// 【功能】合并 Tailwind 类名并自动消解样式冲突
export function cx(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

type ButtonTone = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonScale = "xs" | "sm" | "md" | "lg";

const TONE_MAP: Record<ButtonTone, string> = {
  primary:
    "bg-gradient-to-b from-blue-600 to-indigo-600 text-white shadow-xs shadow-indigo-600/20 hover:from-blue-700 hover:to-indigo-700 active:from-blue-800 active:to-indigo-800",
  secondary:
    "bg-indigo-50 text-indigo-700 hover:bg-indigo-100/90 active:bg-indigo-200/70",
  outline:
    "border border-slate-200/95 bg-white text-slate-700 shadow-2xs hover:border-indigo-200 hover:bg-slate-50/90 hover:text-indigo-700",
  ghost: "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900",
  danger: "bg-red-600 text-white shadow-2xs hover:bg-red-700",
};

const SCALE_MAP: Record<ButtonScale, string> = {
  xs: "h-7 rounded-md px-2.5 text-xs gap-1",
  sm: "h-8 rounded-lg px-3 text-xs gap-1.5",
  md: "h-9 rounded-lg px-4 text-sm gap-1.5",
  lg: "h-10 rounded-xl px-5 text-sm gap-2",
};

// 【功能】企业级控制台通用按钮组件
export function ConsoleButton({
  tone = "primary",
  scale = "md",
  className,
  children,
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ButtonTone;
  scale?: ButtonScale;
}) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex shrink-0 cursor-pointer items-center justify-center font-medium transition-all focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        TONE_MAP[tone],
        SCALE_MAP[scale],
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

// 【功能】企业级控制台标准卡片容器
export function ConsoleCard({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        "rounded-2xl border border-slate-200/85 bg-white text-slate-900 shadow-xs shadow-slate-900/[0.025]",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

// 【功能】企业级控制台卡片标题栏
export function ConsoleCardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50/60 via-white to-white px-5 py-4 rounded-t-2xl",
        className
      )}
    >
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold tracking-tight text-slate-900">
          {title}
        </h3>
        {description && (
          <p className="text-xs leading-relaxed text-slate-500">{description}</p>
        )}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

// 【功能】企业级控制台卡片内容区
export function ConsoleCardBody({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("p-5", className)} {...rest}>
      {children}
    </div>
  );
}

type BadgeTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "indigo"
  | "dark";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-red-200 bg-red-50 text-red-700",
  info: "border-blue-200 bg-blue-50 text-blue-700",
  indigo: "border-indigo-200 bg-indigo-50 text-indigo-700",
  dark: "border-indigo-600 bg-indigo-600 text-white",
};

// 【功能】企业级控制台状态徽标组件
export function ConsoleBadge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        BADGE_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

// 【功能】企业级控制台标准文本输入框
export const ConsoleInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function ConsoleInput({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cx(
        "flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-2xs transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none disabled:bg-slate-50 disabled:opacity-60",
        className
      )}
      {...props}
    />
  );
});

// 【功能】企业级控制台标准下拉选择框
export function ConsoleSelect({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx(
        "flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-2xs transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none disabled:bg-slate-50",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

// 【功能】基于 Radix Switch 的无障碍开关控件
export function ConsoleSwitch({
  checked,
  onCheckedChange,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className="peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-slate-200 shadow-2xs transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-indigo-600"
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  );
}

// 【功能】基于 Radix Tabs 的分段标签页根组件
export const ConsoleTabs = TabsPrimitive.Root;

// 【功能】基于 Radix Tabs 的标签栏容器
export function ConsoleTabsList({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TabsPrimitive.List
      className={cx(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/85 bg-slate-100/80 p-1 text-slate-600",
        className
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

// 【功能】基于 Radix Tabs 的单个标签触发按钮
export function ConsoleTabsTrigger({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cx(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:outline-none hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:font-semibold data-[state=active]:text-indigo-700 data-[state=active]:shadow-xs data-[state=active]:ring-1 data-[state=active]:ring-indigo-100",
        className
      )}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

// 【功能】基于 Radix Tabs 的标签内容面板
export function ConsoleTabsContent({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TabsPrimitive.Content
      value={value}
      className={cx("mt-4 focus-visible:outline-none", className)}
    >
      {children}
    </TabsPrimitive.Content>
  );
}

// 【功能】基于 Radix Dialog 的企业级模态弹窗组件
export function ConsoleModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  maxWidthClass = "max-w-lg",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cx(
            "fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-indigo-950/15 focus:outline-none",
            maxWidthClass
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/40 via-white to-white px-6 py-4 rounded-t-2xl">
            <div>
              <DialogPrimitive.Title className="text-base font-semibold text-slate-900">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="mt-0.5 text-xs text-slate-500">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="max-h-[75vh] overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5 rounded-b-2xl">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

type KpiAccent = "blue" | "indigo" | "emerald" | "amber";

const KPI_ICON_STYLES: Record<KpiAccent, string> = {
  blue: "bg-blue-50 text-blue-600 ring-1 ring-blue-100",
  indigo: "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100",
  emerald: "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100",
  amber: "bg-amber-50 text-amber-600 ring-1 ring-amber-100",
};

const KPI_TOP_BAR: Record<KpiAccent, string> = {
  blue: "from-blue-500 to-sky-400",
  indigo: "from-indigo-500 to-violet-400",
  emerald: "from-emerald-500 to-teal-400",
  amber: "from-amber-500 to-orange-400",
};

// 【功能】带微彩强调条与彩色图标徽标的企业级核心指标卡片
export function ConsoleKpiCard({
  label,
  value,
  hint,
  icon,
  accent = "blue",
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: KpiAccent;
  valueClassName?: string;
}) {
  return (
    <ConsoleCard className="relative overflow-hidden p-5">
      <div
        className={cx(
          "absolute inset-x-0 top-0 h-1 bg-gradient-to-r",
          KPI_TOP_BAR[accent]
        )}
      />
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>
        {icon && (
          <span
            className={cx(
              "inline-flex h-8 w-8 items-center justify-center rounded-lg",
              KPI_ICON_STYLES[accent]
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className={cx(
          "mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900",
          valueClassName
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1.5 text-xs text-slate-500">{hint}</div>}
    </ConsoleCard>
  );
}
