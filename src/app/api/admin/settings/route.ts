import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  AiSupportConfig,
  getMaskedAiSupportConfig,
  saveAiSupportConfig,
} from "@/lib/ai-support";
import {
  getAdminCryptoConfig,
  updateAdminCryptoConfig,
} from "@/lib/crypto-pay";
import { isOrbitcardConfigured } from "@/lib/orbitcard";
import { isMockPaymentAllowed } from "@/lib/payment-hook";
import {
  enrichPlansWithUpstreamRefPrices,
  getEffectiveCatalogPlans,
  getEffectiveFxRate,
  getPriceOverrides,
  saveEffectiveFxRate,
  savePriceOverrides,
} from "@/lib/pricing-store";
import { getPushPlusConfig } from "@/lib/pushplus";
import {
  EpayGatewayConfig,
  FixedQrCodeItem,
  getFixedQrCodes,
  getMaskedEpayConfig,
  getSiteBrandingConfig,
  getSiteContacts,
  saveEpayGatewayConfig,
  saveFixedQrCodes,
  saveSiteBrandingConfig,
  saveSiteContacts,
  SiteBrandingConfig,
  SiteContactItem,
} from "@/lib/site-config-store";

// 【功能】获取管理后台系统设置、易支付配置、联系方式与商品定价列表
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const [plans, cryptoPay] = await Promise.all([
    enrichPlansWithUpstreamRefPrices(getEffectiveCatalogPlans()),
    getAdminCryptoConfig(),
  ]);

  return NextResponse.json(
    {
      fxRate: getEffectiveFxRate(),
      priceOverrides: getPriceOverrides(),
      plans,
      pushPlus: getPushPlusConfig(),
      epay: getMaskedEpayConfig(),
      cryptoPay,
      fixedQrCodes: getFixedQrCodes(),
      contacts: getSiteContacts(),
      branding: getSiteBrandingConfig(),
      aiSupport: getMaskedAiSupportConfig(),
      payment: {
        provider: getMaskedEpayConfig().configured
          ? "epay"
          : process.env.PAYMENT_PROVIDER?.trim() || "hook",
        allowMockPayment: isMockPaymentAllowed(),
        webhookSecretConfigured: Boolean(
          process.env.PAYMENT_WEBHOOK_SECRET?.trim()
        ),
        webhookEndpoint: "/api/payment/webhook",
      },
      orbitcard: {
        configured: isOrbitcardConfigured(),
        baseUrl: process.env.ORBITCARD_BASE_URL || "https://orbitcard.cc",
        autoCreateCard: process.env.ORBITCARD_AUTO_CREATE_CARD !== "false",
        maxAutoCards: Number(
          process.env.ORBITCARD_AUTO_CREATE_MAX_CARDS || "5"
        ),
        fxBuffer: Number(process.env.ORBITCARD_FX_BUFFER || "1.05"),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// 【功能】保存后台修改的记账汇率、定价覆写、易支付配置或平台联系方式
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json()) as {
      fxRate?: number;
      priceOverrides?: Record<string, number | null>;
      epay?: Partial<EpayGatewayConfig>;
      cryptoPay?: {
        treasuryAddress?: string;
        accountXpub?: string;
        enabledChains?: string;
        cnyUsdRate?: number;
      };
      fixedQrCodes?: FixedQrCodeItem[];
      contacts?: SiteContactItem[];
      branding?: Partial<SiteBrandingConfig>;
      aiSupport?: Partial<AiSupportConfig>;
    };

    let fxRate = getEffectiveFxRate();
    if (
      typeof body.fxRate === "number" &&
      Number.isFinite(body.fxRate) &&
      body.fxRate > 0
    ) {
      fxRate = saveEffectiveFxRate(body.fxRate);
    }

    let priceOverrides = getPriceOverrides();
    if (body.priceOverrides && typeof body.priceOverrides === "object") {
      priceOverrides = savePriceOverrides(body.priceOverrides);
    }

    if (body.epay && typeof body.epay === "object") {
      saveEpayGatewayConfig(body.epay);
    }

    let cryptoPay = await getAdminCryptoConfig();
    if (body.cryptoPay && typeof body.cryptoPay === "object") {
      cryptoPay = await updateAdminCryptoConfig(body.cryptoPay);
    }

    let fixedQrCodes = getFixedQrCodes();
    if (Array.isArray(body.fixedQrCodes)) {
      fixedQrCodes = saveFixedQrCodes(body.fixedQrCodes);
    }

    let contacts = getSiteContacts();
    if (Array.isArray(body.contacts)) {
      contacts = saveSiteContacts(body.contacts);
    }

    let branding = getSiteBrandingConfig();
    if (body.branding && typeof body.branding === "object") {
      branding = saveSiteBrandingConfig(body.branding);
    }

    let aiSupport = getMaskedAiSupportConfig();
    if (body.aiSupport && typeof body.aiSupport === "object") {
      aiSupport = saveAiSupportConfig(body.aiSupport);
    }

    return NextResponse.json({
      fxRate,
      priceOverrides,
      plans: getEffectiveCatalogPlans(),
      epay: getMaskedEpayConfig(),
      cryptoPay,
      fixedQrCodes,
      contacts,
      branding,
      aiSupport,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save admin settings",
      },
      { status: 500 }
    );
  }
}
