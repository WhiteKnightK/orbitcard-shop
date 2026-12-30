import { connection, NextResponse } from "next/server";
import { getAiSupportConfig } from "@/lib/ai-support";
import { isCryptoPaymentReady } from "@/lib/crypto-pay";
import { isMockPaymentAllowed } from "@/lib/payment-hook";
import {
  getEpayGatewayConfig,
  getSiteBrandingConfig,
  getSiteContacts,
  isEpayConfigured,
} from "@/lib/site-config-store";

// 【功能】返回前台公开站点配置（品牌主题、AI客服状态、平台联系方式与支付通道就绪状态）
export async function GET() {
  await connection();
  const epay = getEpayGatewayConfig();
  const cryptoConfigured = await isCryptoPaymentReady();
  const aiCfg = getAiSupportConfig();
  return NextResponse.json(
    {
      branding: getSiteBrandingConfig(),
      aiSupportEnabled: aiCfg.enabled,
      contacts: getSiteContacts(),
      epayConfigured: isEpayConfigured(),
      epayChannels: epay.enabledChannels,
      cryptoConfigured,
      allowMockPayment: isMockPaymentAllowed(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
