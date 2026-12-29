import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  AnalyticsEventType,
  recordAnalyticsEvent,
} from "@/lib/analytics-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { PaymentMethod, ServiceCode } from "@/types/subscription";

// 仅允许前端匿名上报浏览事件；建单与成交事件由服务端真实业务链路内部记录，防外部刷脏统计
const ALLOWED_EVENTS = new Set<AnalyticsEventType>([
  "page_view",
  "view_plan",
]);

// 【功能】接收前端轻量匿名访问与选品埋点并分配访客标识 Cookie
export async function POST(request: NextRequest) {
  const rl = checkRateLimit("track", getClientIp(request), 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }
  try {
    const body = (await request.json()) as {
      eventType?: AnalyticsEventType;
      serviceCode?: ServiceCode;
      planType?: string;
      planName?: string;
      paymentRegion?: string;
      amountCny?: number;
      paymentMethod?: PaymentMethod;
      path?: string;
    };

    const eventType = body.eventType ?? "page_view";
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json(
        { error: "Unsupported eventType" },
        { status: 400 }
      );
    }

    let visitorId = request.cookies.get("orbit_vid")?.value;
    const isNewVisitor = !visitorId;
    if (!visitorId) {
      visitorId = `v_${crypto.randomBytes(8).toString("hex")}`;
    }

    recordAnalyticsEvent({
      visitorId,
      eventType,
      serviceCode: body.serviceCode,
      planType: body.planType,
      planName: body.planName,
      paymentRegion: body.paymentRegion,
      amountCny: body.amountCny,
      paymentMethod: body.paymentMethod,
      path: body.path || "/",
    });

    const res = NextResponse.json({ ok: true });
    if (isNewVisitor) {
      res.cookies.set("orbit_vid", visitorId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 180 * 24 * 60 * 60,
      });
    }
    return res;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
