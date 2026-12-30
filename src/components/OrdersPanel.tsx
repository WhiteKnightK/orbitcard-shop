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
    className: "bg-neutral-100 text-neutral-700",
    icon: CreditCard,
  },
  awaiting_credential: {
    label: "已付款 · 待激活",
    className: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    icon: CheckCircle2,
  },
  queued: {
    label: "排队中",
    className: "bg-neutral-100 text-neutral-700",
    icon: Clock,
  },
  processing: {
    label: "自动开通中",
    className: "bg-sky-50 text-sky-700",
    icon: Loader2,
  },
  awaiting_captcha: {
    label: "等待人机验证",
    className: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    icon: AlertCircle,
  },
  captcha_submitted: {
    label: "验证已提交",
    className: "bg-sky-50 text-sky-700",
    icon: Loader2,
  },
  succeeded: {
    label: "开通成功",
    className: "bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  failed: {
    label: "开通失败",
    className: "bg-red-50 text-red-700",
    icon: XCircle,
  },
  cancelled: {
    label: "已取消",
    className: "bg-neutral-100 text-neutral-400",
    icon: XCircle,
  },
};

const SERVICE_LABEL: Record<ServiceCode, string> = {
  chatgpt: "ChatGPT",
  grok: "Grok",
  "google-one": "Google One",
};

// 【功能】对接真实后端 API 的免登录订单查询面板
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
    <section className="soft-card rounded-3xl p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#141915]">订单查询</h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            无需登录，输入订单号即可实时同步上游进度；本机提交的订单会自动保存在下方
          </p>
        </div>

        <div className="inline-flex items-center rounded-full bg-[#f0f3ee] p-1">
          {(["all", "chatgpt", "grok", "google-one"] as const).map((svc) => (
            <button
              key={svc}
              type="button"
              onClick={() => setFilterService(svc)}
              className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                filterService === svc
                  ? "bg-[#141915] text-white"
                  : "text-neutral-600 hover:text-[#141915]"
              }`}
            >
              {svc === "all" ? "全部服务" : SERVICE_LABEL[svc]}
            </button>
          ))}
        </div>
      </div>

      {/* Order lookup bar */}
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
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="输入订单号或目标账号邮箱查询..."
            className="w-full rounded-2xl border border-[#dfe5dc] bg-[#fafcf9] py-2.5 pr-4 pl-10 text-xs text-[#141915] placeholder:text-neutral-400 focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-2xl bg-[#141915] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800"
        >
          查单
        </button>
      </form>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dde4d9] py-14 text-center text-sm text-neutral-500">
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
                className="rounded-2xl border border-[#e6ebe3] bg-[#fafcf9] p-4 transition hover:border-[#d1ddd0]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#141915] px-2.5 py-0.5 text-[11px] font-medium text-white">
                        {SERVICE_LABEL[order.serviceCode]}
                      </span>
                      <span className="text-sm font-semibold text-[#141915]">
                        {order.planName}
                      </span>
                      <span className="rounded-full border border-[#dce4d9] bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                        {order.paymentRegion}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          order.paymentMethod === "redeem_code"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-neutral-100 text-neutral-600"
                        }`}
                      >
                        {order.paymentMethod === "redeem_code"
                          ? "卡密兑换"
                          : "平台直付"}
                      </span>
                      {order.seatQuantity && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                          {order.seatQuantity} 席 ({order.seatConfiguration})
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
                      <span className="font-mono">{order.orderNo}</span>
                      {order.targetEmail && (
                        <span>账号：{order.targetEmail}</span>
                      )}
                      <span>时间：{order.createdAt}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums text-[#141915]">
                        ¥{order.amountCny.toFixed(2)}
                      </div>
                      {order.subscriptionCancelled && (
                        <div className="text-[11px] text-emerald-700">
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
                        className="rounded-full border border-[#dfe5dc] bg-white p-1.5 text-neutral-600 transition hover:bg-neutral-50"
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
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
                    多付退差提醒：本单链上累计实收 ${order.cryptoPaidUsd} USD（多付 +${Number(order.cryptoOverpaidUsd).toFixed(2)} USD），可凭订单号联系在线客服或管理员退回差额。
                  </div>
                )}

                {order.status === "awaiting_credential" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                    <span>
                      本单已付款成功并永久保存，点击右侧粘贴账号凭证即可 30 秒自动开通。
                    </span>
                    <button
                      type="button"
                      onClick={() => onResumePayment(order.orderNo)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>填凭证立即激活 →</span>
                    </button>
                  </div>
                )}

                {order.status === "pending_payment" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfe5dc] bg-white px-3.5 py-2.5 text-xs text-neutral-700">
                    <span>
                      该订单尚未完成支付；若无需继续付款可直接取消，不影响重新下单。
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={cancellingOrderNo === order.orderNo}
                        onClick={() => void onCancelOrder(order.orderNo)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8dfd5] bg-white px-3 py-1.5 font-medium text-neutral-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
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
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#141915] px-3 py-1.5 font-semibold text-white transition hover:bg-neutral-800"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>继续支付</span>
                      </button>
                    </div>
                  </div>
                )}

                {order.status === "cancelled" && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-neutral-50 px-3.5 py-2 text-xs text-neutral-500">
                    <span>该未支付订单已取消，您可随时在首页重新选择套餐下单。</span>
                    {onRemoveOrder && (
                      <button
                        type="button"
                        onClick={() => onRemoveOrder(order.orderNo)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-neutral-500 transition hover:bg-neutral-200/70 hover:text-neutral-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>移除记录</span>
                      </button>
                    )}
                  </div>
                )}

                {order.status === "awaiting_captcha" && order.captcha && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                    <span>
                      当前订单需要完成人机验证，请在新窗口中完成校验。
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void onCompleteCaptcha(
                          order.orderNo,
                          order.captcha!.url
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-white transition hover:bg-amber-600"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>完成人机验证</span>
                    </button>
                  </div>
                )}

                {order.failureMessage && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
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
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white transition hover:bg-red-700"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>重填凭证重试 →</span>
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
