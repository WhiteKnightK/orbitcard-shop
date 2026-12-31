"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  getRegionDisplayMeta,
  WholesaleBrandLogo,
} from "@/components/WholesaleBrandVisuals";
import { GOOGLE_EXTENSION_DOWNLOAD_URL, SERVICE_META } from "@/lib/catalog";
import { ServiceCode, SubscriptionOrder } from "@/types/subscription";

interface VerifiedCardInfo {
  code: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
}

// 【功能】无痕白标卡密自助核销主体组件（隐藏所有上游店名、零售报价与外链，专供下游分销商终端买家使用）
function WhiteLabelRedeemBody() {
  const searchParams = useSearchParams();
  const [codeInput, setCodeInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [cardInfo, setCardInfo] = useState<VerifiedCardInfo | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [credentialText, setCredentialText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [activeOrder, setActiveOrder] = useState<SubscriptionOrder | null>(null);
  const [copiedOrder, setCopiedOrder] = useState(false);

  const verifyCode = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    setVerifying(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/redeem/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean }),
      });
      const data = (await res.json()) as {
        error?: string;
        codeInfo?: VerifiedCardInfo;
      };
      if (!res.ok || !data.codeInfo) {
        setCardInfo(null);
        setLookupError(data.error || "卡密无效或已被使用");
      } else {
        setCardInfo(data.codeInfo);
      }
    } catch {
      setLookupError("网络请求异常，请稍后重试");
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    const urlCode = searchParams.get("code")?.trim();
    if (urlCode) {
      setCodeInput(urlCode.toUpperCase());
      void verifyCode(urlCode);
    }
  }, [searchParams, verifyCode]);

  useEffect(() => {
    if (!activeOrder) return;
    if (
      activeOrder.status === "succeeded" ||
      activeOrder.status === "failed" ||
      activeOrder.status === "cancelled"
    ) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(activeOrder.orderNo)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { order?: SubscriptionOrder };
        if (data.order) {
          setActiveOrder(data.order);
        }
      } catch {}
    }, 3500);
    return () => clearInterval(timer);
  }, [activeOrder]);

  const handlePasteCredential = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) setCredentialText(txt.trim());
    } catch {}
  };

  const handleRedeemSubmit = async () => {
    if (!cardInfo) {
      await verifyCode(codeInput);
      return;
    }
    if (!credentialText.trim()) {
      setSubmitError("请先按上方指引复制并粘贴目标账号充值凭证");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cardInfo.code,
          sessionJson: credentialText.trim(),
          paymentRegion: cardInfo.paymentRegion,
          authorized: true,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        order?: SubscriptionOrder;
      };
      if (!res.ok || !data.order) {
        setSubmitError(data.error || "提交核销失败，请核对凭证格式后重试");
        return;
      }
      setActiveOrder(data.order);
    } catch {
      setSubmitError("网络异常，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForRetry = () => {
    setActiveOrder(null);
    setSubmitError(null);
    if (codeInput) {
      void verifyCode(codeInput);
    }
  };

  const serviceCode = cardInfo?.serviceCode ?? "chatgpt";
  const svcMeta = SERVICE_META[serviceCode];

  return (
    <div className="min-h-screen bg-[#f5f6f8] px-4 py-10 text-[#111827]">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071e3] text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
            AI 会员自助充值核销中心
          </h1>
          <p className="mt-1.5 text-sm text-[#6b7280]">
            免账号密码 · 粘贴一次性充值凭证 · 30 秒全自动官方卡直充到账
          </p>
        </div>

        <div className="rounded-3xl border border-black/6 bg-white p-6 shadow-sm">
          {!activeOrder ? (
            <div className="space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#374151]">
                  第一步 · 输入或核对兑换卡密
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9ca3af]" />
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => {
                        setCodeInput(e.target.value.toUpperCase());
                        if (cardInfo) setCardInfo(null);
                      }}
                      placeholder="OC-XXXX-XX-XXXX-XXXX-XXXX-XXXX"
                      className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] py-3 pr-3 pl-10 font-mono text-sm text-[#111827] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={verifying || !codeInput.trim()}
                    onClick={() => void verifyCode(codeInput)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-gradient-to-b from-blue-600 to-indigo-600 px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50"
                  >
                    {verifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    <span>验证卡密</span>
                  </button>
                </div>

                {lookupError && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{lookupError}</span>
                  </div>
                )}

                {cardInfo && (
                  <div className="mt-3 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <WholesaleBrandLogo
                        serviceCode={cardInfo.serviceCode}
                        planType={cardInfo.planType}
                        size="md"
                      />
                      <div>
                        <div className="text-sm font-bold text-emerald-950">
                          {svcMeta?.label} · {cardInfo.planName}
                        </div>
                        <div className="text-xs text-emerald-700">
                          卡密有效，未核销 · 充值区服：
                          {getRegionDisplayMeta(cardInfo.paymentRegion).flag}{" "}
                          {getRegionDisplayMeta(cardInfo.paymentRegion).cnName} (
                          {cardInfo.paymentRegion})
                        </div>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      可兑换
                    </span>
                  </div>
                )}
              </div>

              {cardInfo && (
                <>
                  <div className="rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#111827]">
                        第二步 · 获取目标账号一次性凭证
                      </span>
                      {serviceCode === "chatgpt" && (
                        <a
                          href="https://chatgpt.com/api/auth/session"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#0071e3] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                        >
                          <span>打开 Session 获取页</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {serviceCode === "google-one" && (
                        <a
                          href={GOOGLE_EXTENSION_DOWNLOAD_URL}
                          download
                          className="inline-flex items-center gap-1 rounded-full bg-[#0071e3] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                        >
                          <Download className="h-3 w-3" />
                          <span>下载导出扩展</span>
                        </a>
                      )}
                      {serviceCode === "grok" && (
                        <a
                          href="https://grok.com"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#0071e3] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                        >
                          <span>打开 Grok 官网</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {serviceCode === "chatgpt" && (
                      <ol className="list-decimal space-y-1 pl-4 text-xs text-[#4b5563]">
                        <li>先在电脑浏览器登录需要充值的 chatgpt.com 账号。</li>
                        <li>
                          点击右上角蓝色按钮打开{" "}
                          <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                            chatgpt.com/api/auth/session
                          </code>
                          。
                        </li>
                        <li>
                          将页面显示的整段{" "}
                          <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                            {"{...}"}
                          </code>{" "}
                          JSON 全选复制并粘贴到下方输入框。
                        </li>
                      </ol>
                    )}

                    {serviceCode === "grok" && (
                      <ol className="list-decimal space-y-1 pl-4 text-xs text-[#4b5563]">
                        <li>在电脑浏览器登录从未开过会员的干净 grok.com 账号。</li>
                        <li>按 F12 → Application → Cookies → https://grok.com。</li>
                        <li>复制 sso / sso-rw 字段或导出的 Cookie JSON 粘贴到下方。</li>
                      </ol>
                    )}

                    {serviceCode === "google-one" && (
                      <ol className="list-decimal space-y-1 pl-4 text-xs text-[#4b5563]">
                        <li>下载右上角浏览器扩展压缩包并解压加载到 Chrome / Edge。</li>
                        <li>登录 Google 账号后点击扩展一键导出完整 Cookie JSON 粘贴到下方。</li>
                      </ol>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#374151]">
                        第三步 · 粘贴充值凭证并立即激活
                      </label>
                      <button
                        type="button"
                        onClick={() => void handlePasteCredential()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#f3f4f6] px-2.5 py-1 text-xs font-medium text-[#374151] hover:bg-[#e5e7eb]"
                      >
                        <ClipboardPaste className="h-3.5 w-3.5" />
                        <span>一键粘贴</span>
                      </button>
                    </div>
                    <textarea
                      rows={6}
                      value={credentialText}
                      onChange={(e) => setCredentialText(e.target.value)}
                      placeholder={
                        serviceCode === "chatgpt"
                          ? '粘贴 {"user":{...},"accessToken":"..."} 完整 JSON'
                          : "粘贴目标账号一次性充值凭证 JSON / Cookie"
                      }
                      className="w-full rounded-2xl border border-[#e5e7eb] bg-[#f9fafb] p-3.5 font-mono text-xs text-[#111827] outline-none focus:border-[#0071e3] focus:bg-white"
                    />
                  </div>

                  {submitError && (
                    <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-600">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={submitting || !credentialText.trim()}
                    onClick={() => void handleRedeemSubmit()}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0071e3] py-3.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>正在提交官方直充通道（请勿关闭页面）...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>核销卡密，立即自动开通</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-5 py-2">
              <div className="flex items-center justify-between border-b border-[#f3f4f6] pb-4">
                <div>
                  <div className="text-xs text-[#6b7280]">核销流水号</div>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-sm font-bold">
                    <span>{activeOrder.orderNo}</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(activeOrder.orderNo);
                        setCopiedOrder(true);
                        setTimeout(() => setCopiedOrder(false), 1800);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#f3f4f6] px-2 py-0.5 text-[11px] font-medium text-[#374151]"
                    >
                      {copiedOrder ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedOrder ? "已复制" : "复制"}</span>
                    </button>
                  </div>
                </div>
                <span className="rounded-full bg-[#f3f4f6] px-3 py-1 text-xs font-semibold text-[#374151]">
                  {activeOrder.planName}
                </span>
              </div>

              {activeOrder.status === "succeeded" ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                  <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-600" />
                  <div className="text-base font-bold text-emerald-950">
                    恭喜！会员已自动充值开通成功
                  </div>
                  <p className="mt-1 text-xs text-emerald-800">
                    {activeOrder.targetEmail
                      ? `目标账号 ${activeOrder.targetEmail} 已完成开通，并已自动关闭次月续费防误扣。`
                      : "您的目标账号已完成充值，刷新官网即可使用最新会员权限。"}
                  </p>
                </div>
              ) : activeOrder.status === "failed" ? (
                <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-5">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div>
                      <div className="text-sm font-bold text-red-900">
                        本次充值未完成，卡密已自动退回可重新兑换
                      </div>
                      <p className="mt-1 text-xs text-red-700">
                        原因：{activeOrder.failureMessage || "目标凭证无效或上游通道繁忙"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetForRetry}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2.5 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>返回重新粘贴凭证再次兑换</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-5 text-center">
                  <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#0071e3]" />
                  <div className="text-sm font-bold text-[#111827]">
                    系统正在为您自动刷卡开通（预计 20~40 秒）
                  </div>
                  <p className="text-xs text-[#4b5563]">
                    页面每 3 秒自动同步最新开通进度，请勿关闭当前窗口...
                  </p>
                  {activeOrder.status === "awaiting_captcha" &&
                    activeOrder.captcha?.url && (
                      <a
                        href={activeOrder.captcha.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0071e3] px-4 py-2.5 text-xs font-bold text-white"
                      >
                        <span>点击完成官网人机验证以继续</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                </div>
              )}
            </div>
          )}
        </div>

        <p className="mt-5 text-center text-[11px] text-[#9ca3af]">
          充值凭证仅用于当次官方订阅支付，开通完成后服务端立即自动销毁，全程不保存任何个人凭据。
        </p>
      </div>
    </div>
  );
}

// 【功能】无痕白标卡密自助核销页面入口
export default function WhiteLabelRedeemPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8] text-sm text-[#6b7280]">
          正在加载核销中心...
        </div>
      }
    >
      <WhiteLabelRedeemBody />
    </Suspense>
  );
}
