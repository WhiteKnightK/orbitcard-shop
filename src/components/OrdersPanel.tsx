"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  OrderStatus,
  ServiceCode,
  SubscriptionOrder,
} from "@/types/subscription";

interface OrdersPanelProps {
  orders: SubscriptionOrder[];
  onResumePayment: (orderNo: string) => void;
  onCancelOrder: (orderNo: string) => Promise<void>;
  onRemoveOrder?: (orderNo: string) => void;
  cancellingOrderNo?: string | null;
  onRefreshOrder: (orderNo: string) => Promise<void>;
  onSearchRemoteOrder: (query: string) => Promise<void>;
  onCompleteCaptcha: (orderNo: string, url: string) => Promise<void>;
}

const STATUS_STYLE: Record<
  OrderStatus,
  {
    label: string;
    className: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  pending_payment: {
    label: "待支付",
    className: "v-surface-muted text-[var(--v-fg-muted)]",
    icon: CreditCard,
  },
  awaiting_credential: {
    label: "已付款 · 待激活",
    className:
      "border border-emerald-500/30 bg-emerald-500/12 text-emerald-500",
    icon: CheckCircle2,
  },
  queued: {
    label: "排队中",
    className: "v-surface-muted text-[var(--v-fg-muted)]",
    icon: Clock,
  },
  processing: {
    label: "自动开通中",
    className: "border border-sky-500/30 bg-sky-500/12 text-sky-400",
    icon: Loader2,
  },
  awaiting_captcha: {
    label: "等待人机验证",
    className: "border border-amber-500/30 bg-amber-500/12 text-amber-500",
    icon: AlertCircle,
  },
  captcha_submitted: {
    label: "验证已提交",
    className: "border border-sky-500/30 bg-sky-500/12 text-sky-400",
    icon: Loader2,
  },
  succeeded: {
    label: "开通成功",
    className:
      "border border-emerald-500/30 bg-emerald-500/12 text-emerald-500",
    icon: CheckCircle2,
  },
  failed: {
    label: "开通失败",
    className: "border border-red-500/30 bg-red-500/12 text-red-500",
    icon: XCircle,
  },
  cancelled: {
    label: "已取消",
    className: "v-surface-muted text-[var(--v-fg-faint)]",
    icon: XCircle,
  },
};

const SERVICE_LABEL: Record<ServiceCode, string> = {
  chatgpt: "ChatGPT",
  grok: "Grok",
  "google-one": "Google One",
};

// 【功能】对接真实后端 API 的免登录订单查询与未付单管理面板（iOS 分组卡片风格）
export function OrdersPanel({
  orders,
  onResumePayment,
  onCancelOrder,
  onRemoveOrder,
  cancellingOrderNo,
  onRefreshOrder,
  onSearchRemoteOrder,
  onCompleteCaptcha,
}: OrdersPanelProps) {
  const [filterService, setFilterService] = useState<"all" | ServiceCode>(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshingNo, setRefreshingNo] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (filterService !== "all" && o.serviceCode !== filterService) {
        return false;
      }
      if (!q) return true;
      return (
        o.orderNo.toLowerCase().includes(q) ||
        (o.targetEmail?.toLowerCase().includes(q) ?? false) ||
        o.planName.toLowerCase().includes(q)
      );
    });
  }, [orders, filterService, searchQuery]);

  const handleRefresh = async (orderNo: string) => {
    setRefreshingNo(orderNo);
    try {
      await onRefreshOrder(orderNo);
    } finally {
      setRefreshingNo(null);
    }
  };

  return (
    <section className="ios-card rounded-[28px] p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--v-fg)]">
            查单与自助激活
          </h2>
          <p className="mt-1 text-xs text-[var(--v-fg-muted)]">
            原付款浏览器输入订单号（OP-...）即可查单；跨设备电脑激活请粘贴原设备复制的「跨设备激活链接」
          </p>
        </div>

        <div className="ios-segmented inline-flex items-center rounded-full p-1">
          {(["all", "chatgpt", "grok", "google-one"] as const).map((svc) => (
            <button
              key={svc}
              type="button"
              onClick={() => setFilterService(svc)}
              className={`rounded-full px-3.5 py-1.5 text-xs transition ${
                filterService === svc
                  ? "ios-segmented-active font-semibold"
                  : "font-medium text-[var(--v-fg-muted)] hover:text-[var(--v-fg)]"
              }`}
            >
              {svc === "all" ? "全部服务" : SERVICE_LABEL[svc]}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (searchQuery.trim()) {
            void onSearchRemoteOrder(searchQuery.trim());
          }
        }}
        className="mb-5 flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--v-fg-faint)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="粘贴跨设备激活链接，或输入订单号（OP-XXXXXX-...）..."
            className="v-surface-subtle w-full rounded-full py-2.5 pr-4 pl-10 text-xs text-[var(--v-fg)] placeholder:text-[var(--v-fg-faint)] focus:border-[var(--v-border-strong)] focus:outline-none sm:text-sm"
          />
        </div>
        <button
          type="submit"
          className="v-pill-primary rounded-full px-5 py-2.5 text-xs font-semibold"
        >
          查单
        </button>
      </form>

      {filteredOrders.length === 0 ? (
        <div className="v-surface-subtle rounded-2xl border-dashed py-14 text-center text-sm text-[var(--v-fg-muted)]">
          暂无匹配的订单记录
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const st = STATUS_STYLE[order.status];
            const StatusIcon = st.icon;
            const spinning =
              order.status === "processing" ||
              order.status === "captcha_submitted";
            const canSync =
              order.status === "processing" ||
              order.status === "queued" ||
              order.status === "awaiting_captcha" ||
              order.status === "captcha_submitted";

            return (
              <div
                key={order.orderNo}
                className="v-surface-subtle rounded-2xl p-4 transition hover:border-[var(--v-border-strong)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="v-badge-sage rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                        {SERVICE_LABEL[order.serviceCode]}
                      </span>
                      <span className="text-sm font-semibold text-[var(--v-fg)]">
                        {order.planName}
                      </span>
                      <span className="v-surface-muted rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--v-fg-muted)]">
                        {order.paymentRegion}
                      </span>
                      <span className="v-surface-muted rounded-full px-2 py-0.5 text-[11px] text-[var(--v-fg-muted)]">
                        {order.paymentMethod === "redeem_code"
                          ? "卡密兑换"
                          : "在线直付"}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--v-fg-muted)]">
                      <span className="font-mono">{order.orderNo}</span>
                      {order.targetEmail && (
                        <span>账号：{order.targetEmail}</span>
                      )}
                      <span>时间：{order.createdAt}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-base font-bold tracking-tight tabular-nums text-[var(--v-fg)]">
                        {order.paymentMethod === "redeem_code" ||
                        order.amountCny <= 0
                          ? "卡密核销"
                          : `¥${order.amountCny.toFixed(2)}`}
                      </div>
                      {order.subscriptionCancelled && (
                        <div className="text-[11px] text-emerald-500">
                          已关自动续费
                        </div>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${st.className}`}
                    >
                      <StatusIcon
                        className={`h-3.5 w-3.5 ${
                          spinning ? "animate-spin" : ""
                        }`}
                      />
                      <span>{st.label}</span>
                    </span>

                    {canSync && (
                      <button
                        type="button"
                        onClick={() => void handleRefresh(order.orderNo)}
                        disabled={refreshingNo === order.orderNo}
                        title="刷新最新状态"
                        className="v-surface-muted rounded-full p-1.5 text-[var(--v-fg-muted)] transition hover:text-[var(--v-fg)]"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            refreshingNo === order.orderNo ? "animate-spin" : ""
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>

                {Number(order.cryptoOverpaidUsd || "0") > 0.01 && (
                  <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-500">
                    多付退差提醒：链上累计实收 ${order.cryptoPaidUsd} USD（多付 +$
                    {Number(order.cryptoOverpaidUsd).toFixed(2)}{" "}
                    USD），可凭订单号联系在线客服退回差额。
                  </div>
                )}

                {order.status === "awaiting_credential" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-400">
                    <span>
                      本单已付款成功并永久保存，点击右侧粘贴账号凭证即可 30 秒自动开通。
                    </span>
                    <button
                      type="button"
                      onClick={() => onResumePayment(order.orderNo)}
                      className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>填凭证立即激活 →</span>
                    </button>
                  </div>
                )}

                {order.status === "pending_payment" && (
                  <div className="v-card mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs text-[var(--v-fg-muted)]">
                    <span>
                      该订单尚未完成支付；若无需继续付款可直接取消，不影响重新下单。
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={cancellingOrderNo === order.orderNo}
                        onClick={() => void onCancelOrder(order.orderNo)}
                        className="v-surface-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-[var(--v-fg-muted)] transition hover:border-red-500/50 hover:text-red-500 disabled:opacity-50"
                      >
                        {cancellingOrderNo === order.orderNo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {cancellingOrderNo === order.orderNo
                            ? "取消中…"
                            : "取消订单"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onResumePayment(order.orderNo)}
                        className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>继续支付</span>
                      </button>
                    </div>
                  </div>
                )}

                {order.status === "cancelled" && (
                  <div className="v-surface-muted mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs text-[var(--v-fg-faint)]">
                    <span>该未支付订单已取消，您可随时在商品分类页重新选购。</span>
                    {onRemoveOrder && (
                      <button
                        type="button"
                        onClick={() => onRemoveOrder(order.orderNo)}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition hover:text-[var(--v-fg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>移除记录</span>
                      </button>
                    )}
                  </div>
                )}

                {order.status === "awaiting_captcha" && order.captcha && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-400">
                    <span>当前订单需要完成人机验证，请在新窗口中完成校验。</span>
                    <button
                      type="button"
                      onClick={() =>
                        void onCompleteCaptcha(
                          order.orderNo,
                          order.captcha!.url
                        )
                      }
                      className="v-pill-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>完成人机验证</span>
                    </button>
                  </div>
                )}

                {order.failureMessage && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{order.failureMessage}</span>
                    </div>
                    {order.status === "failed" &&
                      order.paymentMethod === "direct" &&
                      order.subscriptionSucceeded !== true && (
                        <button
                          type="button"
                          onClick={() => onResumePayment(order.orderNo)}
                          className="v-pill-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>重填凭证免费重试 →</span>
                        </button>
                      )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
