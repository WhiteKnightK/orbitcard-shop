import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  AnalyticsEventType,
  recordAnalyticsEvent,
} from "@/lib/analytics-store";
import { PaymentMethod, ServiceCode } from "@/types/subscription";

const ALLOWED_EVENTS = new Set<AnalyticsEventType>([
  "page_view",
  "view_plan",
  "redeem_lookup",
  "create_order",
  "order_paid",
]);

// 【功能】接收前端轻量匿名访问与选品埋点并分配访客标识 Cookie
export async function POST(request: NextRequest) {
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
