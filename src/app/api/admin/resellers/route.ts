import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { parseJsonObject } from "@/lib/rate-limit";
import {
  adminGetResellerDetail,
  adminUpdateReseller,
  listAdminResellersOverview,
  registerReseller,
  rotateResellerApiSecret,
  saveResellerGlobalConfig,
} from "@/lib/reseller-store";

// 【功能】管理员查询全部分销商总览，或按 resellerId 查询单个分销商详细账单与提卡记录
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }
  const detailId = Number(request.nextUrl.searchParams.get("resellerId") || "0");
  if (Number.isInteger(detailId) && detailId > 0) {
    try {
      return NextResponse.json(adminGetResellerDetail(detailId), {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "查询失败" },
        { status: 404 }
      );
    }
  }
  return NextResponse.json(listAdminResellersOverview(), {
    headers: { "Cache-Control": "no-store" },
  });
}

// 【功能】管理员执行全局供货策略更新、单品批发控价、手动开户、调账改密或重置密钥操作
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
        skuPricePatch:
          body.skuPricePatch && typeof body.skuPricePatch === "object"
            ? (body.skuPricePatch as Record<string, number | null>)
            : undefined,
      });
      return NextResponse.json({
        ok: true,
        config: cfg,
        overview: listAdminResellersOverview(),
      });
    }

    if (body.action === "create_reseller") {
      const created = registerReseller({
        username: typeof body.username === "string" ? body.username : "",
        password: typeof body.password === "string" ? body.password : "",
        displayName: typeof body.displayName === "string" ? body.displayName : "",
        contact: typeof body.contact === "string" ? body.contact : "",
        ipWhitelist: typeof body.ipWhitelist === "string" ? body.ipWhitelist : "",
        discountPercent:
          body.discountPercent !== undefined
            ? Number(body.discountPercent)
            : undefined,
        initialBalanceCny:
          body.initialBalanceCny !== undefined
            ? Number(body.initialBalanceCny)
            : undefined,
        bypassOpenCheck: true,
      });
      return NextResponse.json({
        ok: true,
        account: created.account,
        apiSecret: created.apiSecret,
        overview: listAdminResellersOverview(),
      });
    }

    if (body.action === "rotate_reseller_secret") {
      const rotated = rotateResellerApiSecret(Number(body.resellerId));
      return NextResponse.json({
        ok: true,
        apiKey: rotated.apiKey,
        apiSecret: rotated.apiSecret,
      });
    }

    if (body.action === "update_reseller") {
      const updated = adminUpdateReseller({
        resellerId: Number(body.resellerId),
        displayName:
          typeof body.displayName === "string" ? body.displayName : undefined,
        contact: typeof body.contact === "string" ? body.contact : undefined,
        ipWhitelist:
          typeof body.ipWhitelist === "string" ? body.ipWhitelist : undefined,
        newPassword:
          typeof body.newPassword === "string" ? body.newPassword : undefined,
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
