import { NextRequest, NextResponse } from "next/server";
import {
  getSubscriptionPaymentRegions,
  isOrbitcardConfigured,
} from "@/lib/orbitcard";
import { getEffectiveCatalogPlans } from "@/lib/pricing-store";
import { RegionOption } from "@/types/subscription";

// 【功能】按套餐实时查询上游可用付款地区并合并本地人民币售价
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { plan_type?: string };
    const planType = body.plan_type?.trim();
    if (!planType) {
      return NextResponse.json(
        { error: "plan_type is required" },
        { status: 400 }
      );
    }

    const localPlan = getEffectiveCatalogPlans().find((p) => p.type === planType);

    if (!isOrbitcardConfigured()) {
      return NextResponse.json({
        mode: "demo",
        plan_type: planType,
        regions: localPlan?.regions ?? [
          { code: "US", label: "US", default: true, priceCny: 158, refUsd: 20 },
        ],
      });
    }

    const res = await getSubscriptionPaymentRegions(planType);
    if (res.httpStatus !== 200 || res.envelope.code !== 0) {
      return NextResponse.json({
        mode: "fallback",
        plan_type: planType,
        regions: localPlan?.regions ?? [],
      });
    }

    const localRegionMap = new Map(
      (localPlan?.regions ?? []).map((r) => [r.code.toUpperCase(), r])
    );

    const regions: RegionOption[] = (
      res.envelope.data?.payment_regions ?? []
    ).map((r) => {
      const code = r.code.toUpperCase();
      const matched = localRegionMap.get(code);
      return {
        code,
        label: code,
        default: Boolean(r.default),
        priceCny: matched?.priceCny ?? localPlan?.basePriceCny ?? 158,
        refUsd: matched?.refUsd,
      };
    });

    return NextResponse.json({
      mode: "live",
      plan_type: planType,
      regions: regions.length > 0 ? regions : localPlan?.regions ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to query payment regions",
      },
      { status: 500 }
    );
  }
}
