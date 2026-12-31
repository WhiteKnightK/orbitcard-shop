import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  generateAiSupportReply,
  getAiSupportConfig,
  isHumanTakeoverActive,
  isMaliciousAttackProbe,
} from "@/lib/ai-support";
import { getInternalHmacSecret } from "@/lib/db";
import { notifySupportVisitorMessage } from "@/lib/pushplus";
import {
  checkRateLimit,
  getClientIp,
  parseJsonObject,
} from "@/lib/rate-limit";
import { getSiteBrandingConfig } from "@/lib/site-config-store";
import {
  addSupportMessage,
  listSessionMessages,
  markSessionReadByVisitor,
  SupportMessageRecord,
} from "@/lib/support-store";

const SUPPORT_COOKIE_NAME = "orbit_support_token";

// 【功能】获取客服会话签名密钥列表（首选 256 位随机内部密钥，绝不暴露管理员口令，同时兼容历史签名）
function getSupportSignSecrets(): string[] {
  const candidates = [
    getInternalHmacSecret(),
    process.env.ORBITCARD_API_SECRET?.trim(),
  ].filter((v): v is string => Boolean(v));
  return Array.from(new Set(candidates));
}

// 【功能】使用服务端密钥为客服会话 ID 生成防伪造 HMAC 签名令牌
function signSupportSessionToken(sessionId: string): string {
  const secret = getSupportSignSecrets()[0];
  const sig = crypto
    .createHmac("sha256", `orbitcard-support:${secret}`)
    .update(sessionId)
    .digest("hex")
    .slice(0, 20);
  return `${sessionId}.${sig}`;
}

// 【功能】校验客户端传入的客服会话签名令牌，拒绝任何未签名的伪造会话 ID
function verifySupportSessionToken(rawToken?: string | null): string | null {
  if (!rawToken) return null;
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx <= 0) return null;

  const sessionId = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1).toLowerCase();
  if (!/^v_[a-f0-9]{16}$/.test(sessionId) || !/^[a-f0-9]{20}$/.test(sig)) {
    return null;
  }

  const a = Buffer.from(sig, "utf8");
  for (const secret of getSupportSignSecrets()) {
    const expected = crypto
      .createHmac("sha256", `orbitcard-support:${secret}`)
      .update(sessionId)
      .digest("hex")
      .slice(0, 20)
      .toLowerCase();
    const b = Buffer.from(expected, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return sessionId;
    }
  }
  return null;
}

// 【功能】获取当前访客的在线客服聊天记录与未读回复数（仅允许持合法签名令牌访问，杜绝会话冒充）
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const queryToken = searchParams.get("sessionId")?.trim();
  const recoveredSessionId = queryToken
    ? verifySupportSessionToken(queryToken)
    : null;
  const cookieSessionId = verifySupportSessionToken(
    request.cookies.get(SUPPORT_COOKIE_NAME)?.value
  );

  if (queryToken && !recoveredSessionId) {
    return NextResponse.json(
      { error: "会话找回码无效，请核对完整的找回凭证" },
      { status: 403 }
    );
  }

  const sessionId = recoveredSessionId || cookieSessionId;
  if (!sessionId) {
    return NextResponse.json(
      { sessionId: null, recoveryToken: null, messages: [], unreadCount: 0 },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (searchParams.get("markRead") === "1") {
    markSessionReadByVisitor(sessionId);
  }

  const messages = listSessionMessages(sessionId);
  const unreadCount = messages.filter(
    (m) => m.sender === "admin" && !m.readByVisitor
  ).length;
  const signedToken = signSupportSessionToken(sessionId);

  const res = NextResponse.json(
    {
      sessionId,
      recoveryToken: signedToken,
      messages,
      unreadCount,
    },
    { headers: { "Cache-Control": "no-store" } }
  );

  if (recoveredSessionId) {
    res.cookies.set(SUPPORT_COOKIE_NAME, signedToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    });
  }
  return res;
}

// 【功能】访客在平台客服发送消息并节流触发 PushPlus 推送通知（防会话伪造与微信轰炸）
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rlShort = checkRateLimit("support_msg_min", ip, 8, 60_000);
  if (!rlShort.allowed) {
    return NextResponse.json(
      { error: `发送消息过快，请 ${rlShort.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }
  const rlHour = checkRateLimit("support_msg_hour", ip, 45, 60 * 60_000);
  if (!rlHour.allowed) {
    return NextResponse.json(
      { error: "当前咨询消息较多，请稍后再试或直接添加页面底部平台客服" },
      { status: 429 }
    );
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) {
    return NextResponse.json({ error: "请输入消息内容" }, { status: 400 });
  }
  if (content.length > 500) {
    return NextResponse.json(
      { error: "单条消息请控制在 500 字以内" },
      { status: 400 }
    );
  }

  const orderNo =
    typeof body.orderNo === "string" && /^OP-[A-Z0-9-]{6,32}$/i.test(body.orderNo.trim())
      ? body.orderNo.trim()
      : undefined;

  let sessionId = verifySupportSessionToken(
    request.cookies.get(SUPPORT_COOKIE_NAME)?.value
  );
  const isNewSession = !sessionId;
  if (!sessionId) {
    sessionId = `v_${crypto.randomBytes(8).toString("hex")}`;
  }

  const signedToken = signSupportSessionToken(sessionId);
  const message = addSupportMessage({
    sessionId,
    sender: "visitor",
    content,
    orderNo,
  });

  let aiReply: SupportMessageRecord | null = null;
  const aiCfg = getAiSupportConfig();
  if (aiCfg.enabled && !isHumanTakeoverActive(sessionId)) {
    const aiIpOk = checkRateLimit("support_ai_ip", ip, 10, 5 * 60_000);
    const aiSessOk = checkRateLimit(
      "support_ai_sess",
      sessionId,
      15,
      10 * 60_000
    );
    const aiGlobalOk = checkRateLimit(
      "support_ai_global",
      "all",
      60,
      5 * 60_000
    );
    if (aiIpOk.allowed && aiSessOk.allowed && aiGlobalOk.allowed) {
      const history = listSessionMessages(sessionId);
      const branding = getSiteBrandingConfig();
      const replyText = await generateAiSupportReply({
        sessionId,
        history,
        latestVisitorContent: content,
        orderNo,
        brandName: branding.brandName,
      });
      if (replyText) {
        aiReply = addSupportMessage({
          sessionId,
          sender: "admin",
          content: replyText,
          orderNo,
        });
        markSessionReadByVisitor(sessionId);
      }
    }
  }

  const pushSessionGate = checkRateLimit(
    "pushplus_support_session",
    sessionId,
    1,
    90_000
  );
  const pushGlobalGate = checkRateLimit(
    "pushplus_support_global",
    "all",
    6,
    10 * 60_000
  );
  if (
    !isMaliciousAttackProbe(content) &&
    pushSessionGate.allowed &&
    pushGlobalGate.allowed
  ) {
    notifySupportVisitorMessage({
      sessionId,
      content: aiReply
        ? `${message.content}\n\n[AI店长已自动回复]：${aiReply.content}`
        : message.content,
      orderNo: message.orderNo,
    });
  }

  const res = NextResponse.json(
    { message, aiReply, recoveryToken: signedToken },
    { status: 201 }
  );
  if (isNewSession) {
    res.cookies.set(SUPPORT_COOKIE_NAME, signedToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    });
  }
  return res;
}
