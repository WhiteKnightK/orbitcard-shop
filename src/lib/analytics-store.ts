import { formatLocalTime, getDb } from "@/lib/db";
import { PaymentMethod, ServiceCode } from "@/types/subscription";

export type AnalyticsEventType =
  | "page_view"
  | "view_plan"
  | "redeem_lookup"
  | "create_order"
  | "order_paid";

export interface DailyMetricRow {
  date: string;
  uv: number;
  pv: number;
  ordersTotal: number;
  ordersPaid: number;
  ordersSucceeded: number;
  ordersFailed: number;
  directCount: number;
  redeemCount: number;
  revenueCny: number;
  costCny: number;
  profitCny: number;
}

export interface PlanInterestRow {
  serviceCode: string;
  planType: string;
  planName: string;
  views: number;
  uniqueViewers: number;
  ordersPaid: number;
  ordersSucceeded: number;
  revenueCny: number;
  profitCny: number;
}

// 【功能】记录前端访问或业务漏斗埋点事件
export function recordAnalyticsEvent(input: {
  visitorId: string;
  eventType: AnalyticsEventType;
  serviceCode?: ServiceCode;
  planType?: string;
  planName?: string;
  paymentRegion?: string;
  amountCny?: number;
  paymentMethod?: PaymentMethod;
  path?: string;
}): void {
  const db = getDb();
  const now = formatLocalTime();
  db.prepare(
    `INSERT INTO analytics_events (
      visitor_id, event_type, service_code, plan_type, plan_name,
      payment_region, amount_cny, payment_method, path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.visitorId.slice(0, 64),
    input.eventType,
    input.serviceCode ?? null,
    input.planType ?? null,
    input.planName ?? null,
    input.paymentRegion ?? null,
    typeof input.amountCny === "number" ? input.amountCny : null,
    input.paymentMethod ?? null,
    input.path ?? null,
    now
  );
}

// 【功能】聚合管理后台看板指标（今日/近 N 天/累计、按天明细与热门套餐排行）
export function getDashboardMetrics(days = 7) {
  const db = getDb();
  const windowDays = Math.max(1, Math.min(90, Math.floor(days)));

  const dateKeys: string[] = [];
  const now = new Date();
  for (let i = windowDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const pad = (n: number) => String(n).padStart(2, "0");
    dateKeys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
  const todayKey = dateKeys[dateKeys.length - 1];
  const startPrefix = `${dateKeys[0]} 00:00:00`;

  const trafficRows = db
    .prepare(
      `SELECT
        substr(created_at, 1, 10) AS date,
        COUNT(DISTINCT visitor_id) AS uv,
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS pv
       FROM analytics_events
       WHERE created_at >= ?
       GROUP BY substr(created_at, 1, 10)`
    )
    .all(startPrefix) as Array<{ date: string; uv: number; pv: number }>;

  const orderRows = db
    .prepare(
      `SELECT
        substr(created_at, 1, 10) AS date,
        COUNT(*) AS orders_total,
        SUM(CASE WHEN status NOT IN ('pending_payment', 'cancelled') THEN 1 ELSE 0 END) AS orders_paid,
        SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) AS orders_succeeded,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS orders_failed,
        SUM(CASE WHEN status NOT IN ('pending_payment', 'cancelled') AND payment_method = 'direct' THEN 1 ELSE 0 END) AS direct_count,
        SUM(CASE WHEN status NOT IN ('pending_payment', 'cancelled') AND payment_method = 'redeem_code' THEN 1 ELSE 0 END) AS redeem_count,
        SUM(CASE WHEN status = 'succeeded' THEN amount_cny ELSE 0 END) AS revenue_cny,
        SUM(CASE WHEN status = 'succeeded' THEN cost_cny ELSE 0 END) AS cost_cny,
        SUM(CASE WHEN status = 'succeeded' THEN profit_cny ELSE 0 END) AS profit_cny
       FROM orders
       WHERE created_at >= ? AND plan_type <> '__reseller_topup__'
       GROUP BY substr(created_at, 1, 10)`
    )
    .all(startPrefix) as Array<{
    date: string;
    orders_total: number;
    orders_paid: number;
    orders_succeeded: number;
    orders_failed: number;
    direct_count: number;
    redeem_count: number;
    revenue_cny: number;
    cost_cny: number;
    profit_cny: number;
  }>;

  const trafficByDate = new Map(trafficRows.map((r) => [r.date, r]));
  const ordersByDate = new Map(orderRows.map((r) => [r.date, r]));

  const daily: DailyMetricRow[] = dateKeys.map((date) => {
    const t = trafficByDate.get(date);
    const o = ordersByDate.get(date);
    return {
      date,
      uv: Number(t?.uv || 0),
      pv: Number(t?.pv || 0),
      ordersTotal: Number(o?.orders_total || 0),
      ordersPaid: Number(o?.orders_paid || 0),
      ordersSucceeded: Number(o?.orders_succeeded || 0),
      ordersFailed: Number(o?.orders_failed || 0),
      directCount: Number(o?.direct_count || 0),
      redeemCount: Number(o?.redeem_count || 0),
      revenueCny: Number((o?.revenue_cny || 0).toFixed(2)),
      costCny: Number((o?.cost_cny || 0).toFixed(2)),
      profitCny: Number((o?.profit_cny || 0).toFixed(2)),
    };
  });

  const today = daily.find((d) => d.date === todayKey) ?? daily[daily.length - 1];

  const allTimeOrders = db
    .prepare(
      `SELECT
        COUNT(*) AS orders_total,
        SUM(CASE WHEN status NOT IN ('pending_payment', 'cancelled') THEN 1 ELSE 0 END) AS orders_paid,
        SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) AS orders_succeeded,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS orders_failed,
        SUM(CASE WHEN status = 'succeeded' THEN amount_cny ELSE 0 END) AS revenue_cny,
        SUM(CASE WHEN status = 'succeeded' THEN cost_cny ELSE 0 END) AS cost_cny,
        SUM(CASE WHEN status = 'succeeded' THEN profit_cny ELSE 0 END) AS profit_cny
       FROM orders
       WHERE plan_type <> '__reseller_topup__'`
    )
    .get() as {
    orders_total: number;
    orders_paid: number;
    orders_succeeded: number;
    orders_failed: number;
    revenue_cny: number | null;
    cost_cny: number | null;
    profit_cny: number | null;
  };

  const allTimeTraffic = db
    .prepare(
      `SELECT
        COUNT(DISTINCT visitor_id) AS uv,
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS pv
       FROM analytics_events`
    )
    .get() as { uv: number | null; pv: number | null };

  const redeemStats = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) AS unused,
        SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used,
        SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END) AS disabled
       FROM redeem_codes`
    )
    .get() as {
    total: number;
    unused: number | null;
    used: number | null;
    disabled: number | null;
  };

  const planViews = db
    .prepare(
      `SELECT
        COALESCE(service_code, 'chatgpt') AS service_code,
        plan_type,
        MAX(plan_name) AS plan_name,
        COUNT(*) AS views,
        COUNT(DISTINCT visitor_id) AS unique_viewers
       FROM analytics_events
       WHERE event_type = 'view_plan' AND plan_type IS NOT NULL AND created_at >= ?
       GROUP BY service_code, plan_type`
    )
    .all(startPrefix) as Array<{
    service_code: string;
    plan_type: string;
    plan_name: string | null;
    views: number;
    unique_viewers: number;
  }>;

  const planOrders = db
    .prepare(
      `SELECT
        service_code,
        plan_type,
        MAX(plan_name) AS plan_name,
        SUM(CASE WHEN status NOT IN ('pending_payment', 'cancelled') THEN 1 ELSE 0 END) AS orders_paid,
        SUM(CASE WHEN status = 'succeeded' THEN 1 ELSE 0 END) AS orders_succeeded,
        SUM(CASE WHEN status = 'succeeded' THEN amount_cny ELSE 0 END) AS revenue_cny,
        SUM(CASE WHEN status = 'succeeded' THEN profit_cny ELSE 0 END) AS profit_cny
       FROM orders
       WHERE created_at >= ? AND plan_type <> '__reseller_topup__'
       GROUP BY service_code, plan_type`
    )
    .all(startPrefix) as Array<{
    service_code: string;
    plan_type: string;
    plan_name: string | null;
    orders_paid: number;
    orders_succeeded: number;
    revenue_cny: number | null;
    profit_cny: number | null;
  }>;

  const planMap = new Map<string, PlanInterestRow>();
  for (const v of planViews) {
    const key = `${v.service_code}:${v.plan_type}`;
    planMap.set(key, {
      serviceCode: v.service_code,
      planType: v.plan_type,
      planName: v.plan_name || v.plan_type,
      views: Number(v.views || 0),
      uniqueViewers: Number(v.unique_viewers || 0),
      ordersPaid: 0,
      ordersSucceeded: 0,
      revenueCny: 0,
      profitCny: 0,
    });
  }
  for (const o of planOrders) {
    const key = `${o.service_code}:${o.plan_type}`;
    const existing = planMap.get(key) ?? {
      serviceCode: o.service_code,
      planType: o.plan_type,
      planName: o.plan_name || o.plan_type,
      views: 0,
      uniqueViewers: 0,
      ordersPaid: 0,
      ordersSucceeded: 0,
      revenueCny: 0,
      profitCny: 0,
    };
    existing.planName = o.plan_name || existing.planName;
    existing.ordersPaid = Number(o.orders_paid || 0);
    existing.ordersSucceeded = Number(o.orders_succeeded || 0);
    existing.revenueCny = Number((o.revenue_cny || 0).toFixed(2));
    existing.profitCny = Number((o.profit_cny || 0).toFixed(2));
    planMap.set(key, existing);
  }

  const planBreakdown = Array.from(planMap.values()).sort(
    (a, b) => b.ordersSucceeded - a.ordersSucceeded || b.views - a.views
  );

  return {
    windowDays,
    today,
    allTime: {
      uv: Number(allTimeTraffic.uv || 0),
      pv: Number(allTimeTraffic.pv || 0),
      ordersTotal: Number(allTimeOrders.orders_total || 0),
      ordersPaid: Number(allTimeOrders.orders_paid || 0),
      ordersSucceeded: Number(allTimeOrders.orders_succeeded || 0),
      ordersFailed: Number(allTimeOrders.orders_failed || 0),
      revenueCny: Number((allTimeOrders.revenue_cny || 0).toFixed(2)),
      costCny: Number((allTimeOrders.cost_cny || 0).toFixed(2)),
      profitCny: Number((allTimeOrders.profit_cny || 0).toFixed(2)),
    },
    redeemSummary: {
      total: Number(redeemStats.total || 0),
      unused: Number(redeemStats.unused || 0),
      used: Number(redeemStats.used || 0),
      disabled: Number(redeemStats.disabled || 0),
    },
    daily,
    planBreakdown,
  };
}
