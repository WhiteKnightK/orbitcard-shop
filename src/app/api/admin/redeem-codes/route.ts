import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { CATALOG_PLANS } from "@/lib/catalog";
import {
  createRedeemCodesBatch,
  listRedeemCodes,
  updateRedeemCodeStatus,
} from "@/lib/redeem-store";
import { RedeemCodeStatus, ServiceCode } from "@/types/subscription";

// 【功能】管理后台查询卡密列表
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  const { searchParams } = new URL(request.url);
  const status = (searchParams.get("status") || "all") as
    | RedeemCodeStatus
    | "all";
  const query = searchParams.get("q") || undefined;
  const limit = Number(searchParams.get("limit") || "200");

  const codes = listRedeemCodes({
    status,
    query,
    limit: Number.isFinite(limit) ? limit : 200,
  });

  return NextResponse.json(
    { codes },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// 【功能】管理后台按账号类型、套餐与地区批量生成卡密
export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json()) as {
      serviceCode?: ServiceCode;
      planType?: string;
      paymentRegion?: string;
      seatQuantity?: number;
      priceCny?: number;
      quantity?: number;
      note?: string;
    };

    const planType = body.planType?.trim();
    if (!planType) {
      return NextResponse.json(
        { error: "planType is required" },
        { status: 400 }
      );
    }

    const plan = CATALOG_PLANS.find((p) => p.type === planType);
    const serviceCode: ServiceCode =
      body.serviceCode ?? plan?.serviceCode ?? "chatgpt";
    const paymentRegion = (body.paymentRegion || "US").trim().toUpperCase();
    const region = plan?.regions.find(
      (r) => r.code.toUpperCase() === paymentRegion
    );

    const seats =
      plan?.requiresSeatQuantity && body.seatQuantity
        ? Math.max(1, Math.min(200, Math.floor(body.seatQuantity)))
        : undefined;

    const defaultUnitPrice = region?.priceCny ?? plan?.basePriceCny ?? 0;
    const defaultTotal = seats ? defaultUnitPrice * seats : defaultUnitPrice;
    const priceCny =
      typeof body.priceCny === "number" && Number.isFinite(body.priceCny) && body.priceCny >= 0
        ? body.priceCny
        : defaultTotal;

    const servicePrefix =
      serviceCode === "chatgpt"
        ? "ChatGPT"
        : serviceCode === "grok"
        ? "Grok"
        : "Google One";
    const planName = plan
      ? `${servicePrefix} ${plan.name}`
      : `${servicePrefix} ${planType}`;

    const codes = createRedeemCodesBatch({
      serviceCode,
      planType,
      planName,
      paymentRegion,
      seatQuantity: seats,
      priceCny,
      quantity: body.quantity ?? 1,
      note: body.note,
    });

    return NextResponse.json({ codes }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate redeem codes",
      },
      { status: 500 }
    );
  }
}

// 【功能】管理后台作废或重置单张卡密状态
export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return unauthorizedAdminResponse();
  }

  try {
    const body = (await request.json()) as {
      code?: string;
      status?: RedeemCodeStatus;
    };

    if (!body.code || !body.status) {
      return NextResponse.json(
        { error: "code and status are required" },
        { status: 400 }
      );
    }

    if (
      body.status !== "unused" &&
      body.status !== "disabled" &&
      body.status !== "used"
    ) {
      return NextResponse.json(
        { error: "Invalid status value" },
        { status: 400 }
      );
    }

    const updated = updateRedeemCodeStatus(body.code, body.status);
    if (!updated) {
      return NextResponse.json(
        { error: "Redeem code not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ code: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update code" },
      { status: 500 }
    );
  }
}
