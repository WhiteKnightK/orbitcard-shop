import { NextResponse } from "next/server";
import {
  getAdminHoneypotConfig,
  getPublicHoneypotWallStats,
} from "@/lib/admin-auth";
import { getSiteBrandingConfig } from "@/lib/site-config-store";
import { listPublicExhibitedSessions } from "@/lib/support-store";

// 【功能】返回公开处刑墙所需的脱敏白名单攻击会话列表与蜜罐咬钩统计（严格只读、零真实客户隐私）
export async function GET() {
  const branding = getSiteBrandingConfig();
  const honeypotCfg = getAdminHoneypotConfig();
  const honeypotStats = getPublicHoneypotWallStats();
  const sessions = listPublicExhibitedSessions();

  return NextResponse.json(
    {
      branding: {
        brandName: branding.brandName,
        logoUrl: branding.logoUrl,
        defaultTheme: branding.defaultTheme,
      },
      honeypot: {
        baitPassword: honeypotCfg.baitPassword,
        tauntHeadline: honeypotCfg.tauntHeadline,
        totalHits: honeypotStats.totalHits,
        recentHits: honeypotStats.recentHits,
      },
      sessions,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=5, stale-while-revalidate=15",
      },
    }
  );
}
