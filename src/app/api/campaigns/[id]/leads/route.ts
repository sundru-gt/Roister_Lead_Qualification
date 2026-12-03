import { NextResponse } from "next/server";
import { queryCampaignLeads, type LeadFilter } from "@/server/campaigns";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const filterParam = searchParams.get("filter") ?? "all";
    const filter: LeadFilter =
      filterParam === "qualified" || filterParam === "dropped"
        ? filterParam
        : "all";
    const search = searchParams.get("search") ?? "";
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10) || 1;
    const pageSize =
      Number.parseInt(searchParams.get("pageSize") ?? "25", 10) || 25;
    const afterRowRaw = searchParams.get("afterRowIndex");
    const afterRowIndex =
      afterRowRaw !== null ? Number.parseInt(afterRowRaw, 10) : undefined;
    const knownTotalRaw = searchParams.get("knownTotal");
    const knownTotal =
      knownTotalRaw !== null ? Number.parseInt(knownTotalRaw, 10) : undefined;

    const result = await queryCampaignLeads({
      campaignId: id,
      filter,
      search,
      page,
      pageSize,
      afterRowIndex:
        afterRowIndex !== undefined && Number.isFinite(afterRowIndex)
          ? afterRowIndex
          : undefined,
      knownTotal:
        knownTotal !== undefined && Number.isFinite(knownTotal)
          ? knownTotal
          : undefined,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load leads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
