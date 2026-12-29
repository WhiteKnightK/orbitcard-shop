import { connection, NextResponse } from "next/server";
import { isMockPaymentAllowed } from "@/lib/payment-hook";
import {
  getEpayGatewayConfig,
  getSiteContacts,
  isEpayConfigured,
} from "@/lib/site-config-store";

// 【功能】返回前台公开站点配置（自定义平台联系方式与支付通道就绪状态）
export async function GET() {
  await connection();
  const epay = getEpayGatewayConfig();
  return NextResponse.json(
    {
      contacts: getSiteContacts(),
      epayConfigured: isEpayConfigured(),
      epayChannels: epay.enabledChannels,
      allowMockPayment: isMockPaymentAllowed(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
