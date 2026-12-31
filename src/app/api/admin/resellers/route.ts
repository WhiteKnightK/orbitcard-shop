import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { parseJsonObject } from "@/lib/rate-limit";
import {
  adminUpdateReseller,
  listAdminResellersOverview,
  saveResellerGlobalConfig,
} from "@/lib/reseller-store";

// 【功能】管理员查询全部分销商列表、余额汇总、供货折扣配置与近期批发订单
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }
  return NextResponse.json(listAdminResellersOverview(), {
    headers: { "Cache-Control": "no-store" },
  });
}

// 【功能】管理员更新全局分销折扣/保底利润开关，或对指定分销商调账/改折扣/封禁
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const body = await parseJsonObject(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  try {
    if (body.action === "update_config") {
      const cfg = saveResellerGlobalConfig({
        registrationEnabled:
          typeof body.registrationEnabled === "boolean"
            ? body.registrationEnabled
            : undefined,
        defaultDiscountPercent:
          body.defaultDiscountPercent !== undefined
            ? Number(body.defaultDiscountPercent)
            : undefined,
        minProfitFloorCny:
          body.minProfitFloorCny !== undefined
            ? Number(body.minProfitFloorCny)
            : undefined,
      });
      return NextResponse.json({
        ok: true,
        config: cfg,
        overview: listAdminResellersOverview(),
      });
    }

    if (body.action === "update_reseller") {
      const updated = adminUpdateReseller({
        resellerId: Number(body.resellerId),
        discountPercent:
          body.discountPercent !== undefined
            ? Number(body.discountPercent)
            : undefined,
        status:
          body.status === "active" || body.status === "disabled"
            ? body.status
            : undefined,
        adjustBalanceCny:
          body.adjustBalanceCny !== undefined
            ? Number(body.adjustBalanceCny)
            : undefined,
        note: typeof body.note === "string" ? body.note : undefined,
      });
      return NextResponse.json({
        ok: true,
        account: updated,
        overview: listAdminResellersOverview(),
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "操作失败" },
      { status: 400 }
    );
  }
}
