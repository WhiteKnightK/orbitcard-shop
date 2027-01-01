import { NextRequest, NextResponse } from "next/server";
import { isOrderEligibleForActivationGuide } from "@/lib/activation-guide";
import { isAdminRequest } from "@/lib/admin-auth";
import { callGptAssistant, isOrbitcardConfigured } from "@/lib/orbitcard";
import {
  extractOrderClaimFromCookie,
  getStoredOrder,
  ORDER_CLAIM_COOKIE,
  verifyOrderClaimToken,
} from "@/lib/order-store";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";

type AssistantAction =
  | "session"
  | "upgrade-price"
  | "auto-renewal"
  | "billing-portal"
  | "latest-session";

const VALID_ACTIONS = new Set<AssistantAction>([
  "session",
  "upgrade-price",
  "auto-renewal",
  "billing-portal",
  "latest-session",
]);

// 【功能】封装 Orbitcard GPT 账号小助手全部 5 个开放接口（含防滥用限流）
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(
    "assistant_api",
    getClientIp(request),
    10,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const rawBody = await parseJsonObject(request);
    if (!rawBody) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const body = rawBody as {
      action?: AssistantAction;
      orderNo?: string;
      claimToken?: string;
      session?: Record<string, unknown>;
      targetPlan?: string;
      accountId?: string;
      enabled?: boolean;
    };

    const isAdmin = isAdminRequest(request);
    if (!isAdmin) {
      const orderNo =
        typeof body.orderNo === "string"
          ? body.orderNo.trim().toUpperCase()
          : "";
      const paidOrder =
        /^OP-[A-Z0-9-]{6,40}$/i.test(orderNo) ? getStoredOrder(orderNo) : null;
      const bodyClaim =
        typeof body.claimToken === "string" ? body.claimToken.trim() : "";
      const headerClaim = (request.headers.get("x-order-claim") || "").trim();
      const cookieClaim = paidOrder
        ? extractOrderClaimFromCookie(
            request.cookies.get(ORDER_CLAIM_COOKIE)?.value,
            paidOrder.orderNo
          )
        : undefined;
      const hasValidClaim = Boolean(
        paidOrder &&
          (verifyOrderClaimToken(paidOrder.orderNo, bodyClaim) ||
            verifyOrderClaimToken(paidOrder.orderNo, headerClaim) ||
            verifyOrderClaimToken(paidOrder.orderNo, cookieClaim))
      );

      if (
        !paidOrder ||
        !isOrderEligibleForActivationGuide(paidOrder.status) ||
        !hasValidClaim
      ) {
        return NextResponse.json(
          {
            error:
              "A verified paid order with valid ownership claim is required to access post-purchase diagnostics",
          },
          { status: 403 }
        );
      }
    }

    const action = body.action;
    if (typeof action !== "string" || !VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid assistant action" }, { status: 400 });
    }

    if (
      !body.session ||
      typeof body.session !== "object" ||
      Array.isArray(body.session) ||
      JSON.stringify(body.session).length > 524_288
    ) {
      return NextResponse.json(
        { error: "session must be a valid JSON object" },
        { status: 400 }
      );
    }

    // Demo fallback when API key is not configured
    if (!isOrbitcardConfigured()) {
      const userObj = body.session.user as Record<string, unknown> | undefined;
      const email =
        typeof userObj?.email === "string"
          ? userObj.email
          : "customer@example.com";

      if (action === "session" || action === "auto-renewal") {
        return NextResponse.json({
          mode: "demo",
          data: {
            email,
            accountId: "acc_demo_001",
            plan: "plus",
            subscriptionPlan: "chatgptplusplan",
            active: true,
            willRenew:
              action === "auto-renewal" ? Boolean(body.enabled) : true,
            expiresAt: "2027-01-21T07:42:00Z",
            currency: "USD",
            accountStatus: "active",
            warnings: [],
          },
        });
      }

      if (action === "upgrade-price") {
        const prices: Record<string, number> = {
          chatgptplusplan: 2000,
          chatgptprolite: 8000,
          chatgptpro: 18000,
          chatgptpromax: 48000,
        };
        const target = body.targetPlan || "chatgptpro";
        return NextResponse.json({
          mode: "demo",
          data: {
            targetPlan: target,
            currency: "USD",
            amountDue: prices[target] ?? 18000,
            renewalDate: "2027-01-21T07:42:00Z",
            account: {
              email,
              accountId: "acc_demo_001",
              plan: "plus",
              active: true,
              willRenew: true,
              expiresAt: "2027-01-21T07:42:00Z",
              currency: "USD",
            },
          },
        });
      }

      if (action === "billing-portal") {
        return NextResponse.json({
          mode: "demo",
          data: { url: "https://chatgpt.com/#settings/Subscription" },
        });
      }

      return NextResponse.json({
        mode: "demo",
        data: { session: body.session },
      });
    }

    const upstreamBody: Record<string, unknown> = { session: body.session };
    if (action === "upgrade-price") {
      if (!body.targetPlan) {
        return NextResponse.json(
          { error: "targetPlan is required" },
          { status: 400 }
        );
      }
      upstreamBody.targetPlan = body.targetPlan;
    } else if (action === "auto-renewal") {
      if (!body.accountId || typeof body.enabled !== "boolean") {
        return NextResponse.json(
          { error: "accountId and enabled are required" },
          { status: 400 }
        );
      }
      upstreamBody.accountId = body.accountId;
      upstreamBody.enabled = body.enabled;
    }

    const res = await callGptAssistant(action, upstreamBody);
    if (res.envelope.code !== 0) {
      const upstreamMsg =
        res.envelope.request_error?.upstream_message ||
        res.envelope.msg ||
        "Assistant request failed";
      return NextResponse.json(
        {
          error: upstreamMsg,
          code: res.envelope.code,
          upstreamCode: res.envelope.request_error?.upstream_code,
        },
        { status: res.httpStatus >= 400 ? res.httpStatus : 502 }
      );
    }

    return NextResponse.json(
      { mode: "live", data: res.envelope.data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Assistant service unavailable" },
      { status: 500 }
    );
  }
}
