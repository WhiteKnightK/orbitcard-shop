import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { recordAnalyticsEvent } from "@/lib/analytics-store";
import {
  getAdminChildWalletBalances,
  getAdminWalletOverview,
  invokeAdminWalletAction,
} from "@/lib/crypto-pay";
import { fulfillPaidOrder } from "@/lib/fulfillment";
import {
  claimOrderPaymentTransition,
  getStoredOrder,
  updateStoredOrder,
} from "@/lib/order-store";
import { notifyPaymentReceived } from "@/lib/pushplus";

// 【功能】读取管理端加密钱包全景监控数据或单个 HD 子钱包 8 链实时余额，并补充本地订单客户账号与套餐信息
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const childIndexParam = searchParams.get("childIndex");
  if (childIndexParam !== null && childIndexParam.trim() !== "") {
    const idx = Number(childIndexParam);
    if (!Number.isInteger(idx) || idx < 0) {
      return NextResponse.json(
        { error: "Invalid childIndex parameter" },
        { status: 400 }
      );
    }
    try {
      const res = await getAdminChildWalletBalances(idx);
      return NextResponse.json(res, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to query child wallet balances",
        },
        { status: 502 }
      );
    }
  }

  const limit = Number(searchParams.get("limit") || "150");
  const search = searchParams.get("search") || "";
  const onlyNonZero =
    searchParams.get("onlyNonZero") === "1" ||
    searchParams.get("onlyNonZero") === "true";

  const overview = await getAdminWalletOverview({
    limit: Number.isFinite(limit) && limit > 0 ? limit : 150,
    search,
    onlyNonZero,
  });

  const orderCache = new Map<
    string,
    { account?: string; planName?: string }
  >();
  const lookupMeta = (orderNo: string) => {
    if (!orderNo) return {};
    const hit = orderCache.get(orderNo);
    if (hit) return hit;
    const ord = getStoredOrder(orderNo);
    const meta = {
      account: ord?.targetEmail || undefined,
      planName: ord?.planName || undefined,
    };
    orderCache.set(orderNo, meta);
    return meta;
  };

  overview.child_wallets = overview.child_wallets.map((w) => {
    const meta = lookupMeta(w.merchant_order_no);
    return {
      ...w,
      customer_account: meta.account,
      plan_name: meta.planName,
    };
  });

  overview.recent_deposits = overview.recent_deposits.map((d) => {
    const meta = lookupMeta(d.merchant_order_no);
    return {
      ...d,
      customer_account: meta.account,
      plan_name: meta.planName,
    };
  });

  return NextResponse.json(overview, {
    headers: { "Cache-Control": "no-store" },
  });
}

// 【功能】执行管理端钱包运维操作（全量扫链核实、触发归集、回收闲置 Gas、重试/强制归集、风控放行或拦截）
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      depositId?: number;
      force?: boolean;
      decision?: "allow" | "block";
      note?: string;
    };

    switch (body.action) {
      case "scan_live": {
        const res = await invokeAdminWalletAction(
          "/api/v1/admin/wallet/scan-live",
          {},
          30_000
        );
        return NextResponse.json(res);
      }

      case "trigger_sweep": {
        const res = await invokeAdminWalletAction(
          "/api/v1/admin/sweep",
          {},
          25_000
        );
        return NextResponse.json(res);
      }

      case "reclaim_gas": {
        const res = await invokeAdminWalletAction(
          "/api/v1/admin/wallet/reclaim-gas",
          {},
          30_000
        );
        return NextResponse.json(res);
      }

      case "retry_sweep": {
        const depId = Number(body.depositId);
        if (!Number.isInteger(depId) || depId <= 0) {
          return NextResponse.json(
            { error: "Invalid depositId" },
            { status: 400 }
          );
        }
        const res = await invokeAdminWalletAction(
          `/api/v1/admin/deposits/${depId}/retry-sweep`,
          { force: Boolean(body.force) },
          20_000
        );
        return NextResponse.json(res);
      }

      case "risk_action": {
        const depId = Number(body.depositId);
        const decision = body.decision;
        if (
          !Number.isInteger(depId) ||
          depId <= 0 ||
          (decision !== "allow" && decision !== "block")
        ) {
          return NextResponse.json(
            { error: "Invalid depositId or decision" },
            { status: 400 }
          );
        }
        const res = await invokeAdminWalletAction(
          `/api/v1/admin/deposits/${depId}/risk-action`,
          {
            action: decision,
            note: body.note || "",
          },
          20_000
        );

        const gwOrder = res.order as
          | {
              merchant_order_no?: string;
              status?: string;
              paid_amount_usd?: string;
              overpaid_usd?: string;
            }
          | undefined;
        if (
          decision === "allow" &&
          gwOrder?.status === "paid" &&
          gwOrder.merchant_order_no
        ) {
          const orderNo = gwOrder.merchant_order_no;
          const stored = getStoredOrder(orderNo);
          if (stored) {
            updateStoredOrder(orderNo, {
              cryptoPaidUsd: gwOrder.paid_amount_usd || undefined,
              cryptoOverpaidUsd: gwOrder.overpaid_usd || "0.00",
            });
            const claimed = claimOrderPaymentTransition(orderNo);
            const fulfilled = await fulfillPaidOrder(orderNo);
            if (claimed) {
              recordAnalyticsEvent({
                visitorId: "admin_risk_release",
                eventType: "order_paid",
                serviceCode: fulfilled.order.serviceCode,
                planType: fulfilled.order.planType,
                planName: fulfilled.order.planName,
                paymentRegion: fulfilled.order.paymentRegion,
                amountCny: fulfilled.order.amountCny,
                paymentMethod: fulfilled.order.paymentMethod,
                path: "/api/admin/wallet",
              });
              const latest = getStoredOrder(orderNo) ?? stored;
              notifyPaymentReceived({
                orderNo: latest.orderNo,
                planName: latest.planName,
                paymentRegion: latest.paymentRegion,
                amountCny: latest.amountCny,
                paymentMethod: latest.paymentMethod,
                redeemCode: latest.redeemCode,
                targetEmail: latest.targetEmail,
                cryptoPaidUsd:
                  latest.cryptoPaidUsd || gwOrder.paid_amount_usd || undefined,
                cryptoOverpaidUsd:
                  latest.cryptoOverpaidUsd || gwOrder.overpaid_usd || "0.00",
              });
            }
          }
        }
        return NextResponse.json(res);
      }

      default:
        return NextResponse.json(
          { error: "Unsupported wallet action" },
          { status: 400 }
        );
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Wallet operation failed",
      },
      { status: 502 }
    );
  }
}
