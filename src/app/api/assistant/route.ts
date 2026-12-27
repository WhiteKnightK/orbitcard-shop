import { NextRequest, NextResponse } from "next/server";
import { callGptAssistant, isOrbitcardConfigured } from "@/lib/orbitcard";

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

// 【功能】封装 Orbitcard GPT 账号小助手全部 5 个开放接口
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: AssistantAction;
      session?: Record<string, unknown>;
      targetPlan?: string;
      accountId?: string;
      enabled?: boolean;
    };

    const action = body.action;
    if (!action || !VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid assistant action" }, { status: 400 });
    }

    if (!body.session || typeof body.session !== "object") {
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
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Assistant error" },
      { status: 500 }
    );
  }
}
