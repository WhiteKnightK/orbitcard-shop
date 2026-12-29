import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  AnalyticsEventType,
  recordAnalyticsEvent,
} from "@/lib/analytics-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { ServiceCode } from "@/types/subscription";

const ALLOWED_EVENTS = new Set<AnalyticsEventType>([
  "page_view",
  "view_plan",
]);

// 【功能】接收前端轻量匿名访问与选品埋点并分配安全访客标识 Cookie（截断字段防存储膨胀）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit("track", getClientIp(request), 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }
  try {
    const raw = await parseJsonObject(request);
    if (!raw) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const eventType =
      typeof raw.eventType === "string"
        ? (raw.eventType as AnalyticsEventType)
        : "page_view";
    if (!ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json(
        { error: "Unsupported eventType" },
        { status: 400 }
      );
    }

    const rawVisitorId = request.cookies.get("orbit_vid")?.value?.trim();
    const validCookieVid =
      rawVisitorId && /^v_[a-f0-9]{16}$/.test(rawVisitorId)
        ? rawVisitorId
        : undefined;
    const isNewVisitor = !validCookieVid;
    const visitorId =
      validCookieVid ?? `v_${crypto.randomBytes(8).toString("hex")}`;

    const rawService =
      typeof raw.serviceCode === "string" ? raw.serviceCode : undefined;
    const serviceCode: ServiceCode | undefined =
      rawService === "chatgpt" ||
      rawService === "grok" ||
      rawService === "google-one"
        ? rawService
        : undefined;

    recordAnalyticsEvent({
      visitorId,
      eventType,
      serviceCode,
      planType:
        typeof raw.planType === "string"
          ? raw.planType.trim().slice(0, 48)
          : undefined,
      planName:
        typeof raw.planName === "string"
          ? raw.planName.trim().slice(0, 80)
          : undefined,
      paymentRegion:
        typeof raw.paymentRegion === "string"
          ? raw.paymentRegion.trim().slice(0, 12)
          : undefined,
      path:
        typeof raw.path === "string" && raw.path.trim()
          ? raw.path.trim().slice(0, 120)
          : "/",
    });

    const res = NextResponse.json({ ok: true });
    if (isNewVisitor) {
      res.cookies.set("orbit_vid", visitorId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 180 * 24 * 60 * 60,
      });
    }
    return res;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
