import { NextRequest, NextResponse } from "next/server";
import { isSameOriginMutation } from "@/lib/admin-auth";
import { isCryptoPaymentReady } from "@/lib/crypto-pay";
import { checkRateLimit, getClientIp, parseJsonObject } from "@/lib/rate-limit";
import {
  authenticateResellerLogin,
  changeResellerSelfPassword,
  getAuthenticatedResellerFromRequest,
  getResellerGlobalConfig,
  getResellerHistory,
  getWholesaleCatalogForReseller,
  inspectResellerCardsStatus,
  registerReseller,
  RESELLER_SESSION_COOKIE,
  revealResellerApiSecret,
  rotateResellerApiSecret,
  runResellerDujiaoSelfTest,
  signResellerSessionToken,
  updateResellerSelfProfile,
} from "@/lib/reseller-store";
import { getEpayGatewayConfig, isEpayConfigured } from "@/lib/site-config-store";

// 【功能】读取当前已登录分销商资料、专属批发价目表、充值渠道与订单账单明细
export async function GET(request: NextRequest) {
  const globalCfg = getResellerGlobalConfig();
  const reseller = getAuthenticatedResellerFromRequest(request);
  if (!reseller) {
    return NextResponse.json(
      {
        authenticated: false,
        registrationEnabled: globalCfg.registrationEnabled,
        defaultDiscountPercent: globalCfg.defaultDiscountPercent,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const catalog = getWholesaleCatalogForReseller(reseller.discountPercent);
  const history = getResellerHistory(reseller.id);
  const cryptoReady = await isCryptoPaymentReady().catch(() => false);
  const epay = getEpayGatewayConfig();
  const epayChannels = isEpayConfigured() ? epay.enabledChannels : [];

  return NextResponse.json(
    {
      authenticated: true,
      registrationEnabled: globalCfg.registrationEnabled,
      account: reseller,
      skus: catalog.skus,
      orders: history.orders,
      ledger: history.ledger,
      topups: history.topups,
      paymentChannels: {
        epayChannels,
        cryptoReady,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// 【功能】处理分销商注册、登录、退出、修改资料/白名单、修改密码、查看/重置密钥与在线协议自检
export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected" },
      { status: 403 }
    );
  }
  const ip = getClientIp(request);
  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  if (action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(RESELLER_SESSION_COOKIE);
    return res;
  }

  if (action === "register") {
    const rl = checkRateLimit("reseller_register", ip, 6, 30 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `注册过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }
    try {
      const created = registerReseller({
        username: typeof body.username === "string" ? body.username : "",
        password: typeof body.password === "string" ? body.password : "",
        displayName: typeof body.displayName === "string" ? body.displayName : "",
        contact: typeof body.contact === "string" ? body.contact : "",
      });
      const token = signResellerSessionToken(created.account.id);
      const res = NextResponse.json(
        {
          ok: true,
          account: created.account,
          apiSecret: created.apiSecret,
        },
        { status: 201 }
      );
      res.cookies.set(RESELLER_SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 7 * 24 * 3600,
      });
      return res;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "注册失败" },
        { status: 400 }
      );
    }
  }

  if (action === "login") {
    const rl = checkRateLimit("reseller_login", ip, 10, 10 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `登录尝试过多，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }
    try {
      const account = authenticateResellerLogin(
        typeof body.username === "string" ? body.username : "",
        typeof body.password === "string" ? body.password : ""
      );
      const token = signResellerSessionToken(account.id);
      const res = NextResponse.json({ ok: true, account });
      res.cookies.set(RESELLER_SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 7 * 24 * 3600,
      });
      return res;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "登录失败" },
        { status: 401 }
      );
    }
  }

  const reseller = getAuthenticatedResellerFromRequest(request);
  if (!reseller) {
    return NextResponse.json({ error: "请先登录分销商账号" }, { status: 401 });
  }

  try {
    if (action === "reveal_secret") {
      const secret = revealResellerApiSecret(reseller.id);
      return NextResponse.json(
        { ok: true, apiKey: reseller.apiKey, apiSecret: secret },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (action === "rotate_secret") {
      const rotated = rotateResellerApiSecret(reseller.id);
      return NextResponse.json(
        { ok: true, apiKey: rotated.apiKey, apiSecret: rotated.apiSecret },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (action === "update_profile") {
      const updated = updateResellerSelfProfile(reseller.id, {
        displayName:
          typeof body.displayName === "string" ? body.displayName : undefined,
        contact: typeof body.contact === "string" ? body.contact : undefined,
        ipWhitelist:
          typeof body.ipWhitelist === "string" ? body.ipWhitelist : undefined,
      });
      return NextResponse.json({ ok: true, account: updated });
    }

    if (action === "change_password") {
      changeResellerSelfPassword(
        reseller.id,
        typeof body.currentPassword === "string" ? body.currentPassword : "",
        typeof body.newPassword === "string" ? body.newPassword : ""
      );
      const freshToken = signResellerSessionToken(reseller.id);
      const res = NextResponse.json({ ok: true });
      res.cookies.set(RESELLER_SESSION_COOKIE, freshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 7 * 24 * 3600,
      });
      return res;
    }

    if (action === "self_test_dujiao") {
      const diag = runResellerDujiaoSelfTest(reseller.id);
      return NextResponse.json(diag, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (action === "inspect_cards") {
      const rl = checkRateLimit(
        "reseller_inspect_cards",
        String(reseller.id),
        30,
        60_000
      );
      if (!rl.allowed) {
        return NextResponse.json(
          { error: `查询过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
          { status: 429 }
        );
      }
      const rawInput =
        typeof body.codes === "string"
          ? body.codes.slice(0, 16_000)
          : Array.isArray(body.codes)
          ? body.codes
              .filter((x): x is string => typeof x === "string")
              .slice(0, 50)
          : "";
      const items = inspectResellerCardsStatus(reseller.id, rawInput);
      return NextResponse.json(
        { ok: true, items },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "操作失败" },
      { status: 400 }
    );
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
