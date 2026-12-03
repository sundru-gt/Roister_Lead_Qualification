import { and, asc, desc, eq, gt, ilike, or, sql } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { campaigns, jobs, leads } from "@/db/schema";
import { getLlmAdapter } from "@/lib/llm/client";
import { getSettings } from "@/server/settings";

export type LeadFilter = "qualified" | "dropped" | "all";

export interface LeadsQueryResult {
  items: Array<{
    id: string;
    rowIndex: number;
    firstName: string | null;
    fullName: string | null;
    email: string | null;
    title: string | null;
    companyName: string | null;
    companyFit: "fit" | "no_fit" | null;
    titleFit: "fit" | "no_fit" | null;
    finalStatus: "pending" | "qualified" | "dropped";
    dropReason: string | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listCampaigns(db: Database = getDb()) {
  const rows = await db
    .select()
    .from(campaigns)
    .orderBy(desc(campaigns.createdAt));

  const [totals] = await db
    .select({
      totalCampaigns: sql<number>`count(*)::int`,
      totalImported: sql<number>`coalesce(sum(${campaigns.totalImported}), 0)::int`,
      totalQualified: sql<number>`coalesce(sum(${campaigns.finalQualifiedCount}), 0)::int`,
      activeCount: sql<number>`count(*) filter (where ${campaigns.status} = 'processing')::int`,
    })
    .from(campaigns);

  return {
    campaigns: rows,
    stats: {
      totalCampaigns: totals?.totalCampaigns ?? 0,
      totalImported: totals?.totalImported ?? 0,
      totalQualified: totals?.totalQualified ?? 0,
      activeCount: totals?.activeCount ?? 0,
    },
  };
}

export async function getCampaignById(
  campaignId: string,
  db: Database = getDb()
) {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) return null;

  const [job] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.campaignId, campaignId))
    .limit(1);

  return { campaign, job: job ?? null };
}

export async function updateCampaignPrompts(
  campaignId: string,
  prompts: { companyFitPrompt: string; titleFitPrompt: string },
  db: Database = getDb()
) {
  const [updated] = await db
    .update(campaigns)
    .set({
      companyFitPrompt: prompts.companyFitPrompt.trim(),
      titleFitPrompt: prompts.titleFitPrompt.trim(),
      updatedAt: new Date(),
    })
    .where(eq(campaigns.id, campaignId))
    .returning();

  if (!updated) throw new Error("Campaign not found");
  return updated;
}

export async function regenerateCampaignPrompts(
  campaignId: string,
  db: Database = getDb()
) {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) throw new Error("Campaign not found");

  const appSettings = await getSettings(db);
  const generated = await getLlmAdapter().generatePrompts(
    campaign.icpText,
    appSettings.llmModel
  );

  const [updated] = await db
    .update(campaigns)
    .set({
      companyFitPrompt: generated.companyFitPrompt,
      titleFitPrompt: generated.titleFitPrompt,
      updatedAt: new Date(),
    })
    .where(eq(campaigns.id, campaignId))
    .returning();

  if (!updated) throw new Error("Campaign not found");
  return updated;
}

export async function queryCampaignLeads(params: {
  campaignId: string;
  filter: LeadFilter;
  search: string;
  page: number;
  pageSize: number;
  afterRowIndex?: number;
  knownTotal?: number;
  db?: Database;
}): Promise<LeadsQueryResult> {
  const db = params.db ?? getDb();
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(10, params.pageSize));
  const offset = (page - 1) * pageSize;

  const baseConditions = [eq(leads.campaignId, params.campaignId)];
  if (params.filter === "qualified") {
    baseConditions.push(eq(leads.finalStatus, "qualified"));
  } else if (params.filter === "dropped") {
    baseConditions.push(eq(leads.finalStatus, "dropped"));
  }

  const searchTerm = params.search.trim();
  if (searchTerm) {
    const pattern = `%${searchTerm}%`;
    const searchClause = or(
      ilike(leads.email, pattern),
      ilike(leads.firstName, pattern),
      ilike(leads.fullName, pattern),
      ilike(leads.cleanedFirstName, pattern),
      ilike(leads.cleanedFullName, pattern),
      ilike(leads.companyName, pattern),
      ilike(leads.cleanedCompanyName, pattern),
      ilike(leads.title, pattern)
    );
    if (searchClause) baseConditions.push(searchClause);
  }

  const countWhere = and(...baseConditions);
  const rowConditions = [...baseConditions];
  const useCursor =
    typeof params.afterRowIndex === "number" && params.afterRowIndex >= 0;
  if (useCursor) {
    rowConditions.push(gt(leads.rowIndex, params.afterRowIndex!));
  }
  const rowsWhere = and(...rowConditions);

  const countPromise =
    typeof params.knownTotal === "number" && params.knownTotal >= 0
      ? Promise.resolve([{ total: params.knownTotal }])
      : db
          .select({ total: sql<number>`count(*)::int` })
          .from(leads)
          .where(countWhere);

  const rowsQuery = db
    .select({
      id: leads.id,
      rowIndex: leads.rowIndex,
      firstName: leads.firstName,
      cleanedFirstName: leads.cleanedFirstName,
      fullName: leads.fullName,
      cleanedFullName: leads.cleanedFullName,
      email: leads.email,
      title: leads.title,
      companyName: leads.companyName,
      cleanedCompanyName: leads.cleanedCompanyName,
      companyFit: leads.companyFit,
      titleFit: leads.titleFit,
      finalStatus: leads.finalStatus,
      dropReason: leads.dropReason,
    })
    .from(leads)
    .where(rowsWhere)
    .orderBy(asc(leads.rowIndex))
    .limit(pageSize);

  const rowsPromise = useCursor ? rowsQuery : rowsQuery.offset(offset);
  const [countRows, rows] = await Promise.all([countPromise, rowsPromise]);
  const total = countRows[0]?.total ?? 0;

  return {
    items: rows.map((r) => ({
      id: r.id,
      rowIndex: r.rowIndex,
      firstName: r.cleanedFirstName ?? r.firstName,
      fullName: r.cleanedFullName ?? r.fullName,
      email: r.email,
      title: r.title,
      companyName: r.cleanedCompanyName ?? r.companyName,
      companyFit: r.companyFit,
      titleFit: r.titleFit,
      finalStatus: r.finalStatus,
      dropReason: r.dropReason,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  const safe = /^[\s]*[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function streamQualifiedLeadsCsv(
  campaignId: string,
  db: Database = getDb()
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const chunkSize = 500;
  let lastRowIndex = 0;
  let headerSent = false;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!headerSent) {
          headerSent = true;
          const header =
            [
              "First Name",
              "Full Name",
              "Email",
              "Title",
              "Company",
              "Company Website",
              "Company Industry",
              "Company Employee Count",
              "Location",
              "LinkedIn",
            ].join(",") + "\r\n";
          controller.enqueue(encoder.encode(header));
        }

        const rows = await db
          .select({
            rowIndex: leads.rowIndex,
            cleanedFirstName: leads.cleanedFirstName,
            firstName: leads.firstName,
            cleanedFullName: leads.cleanedFullName,
            fullName: leads.fullName,
            normalizedEmail: leads.normalizedEmail,
            email: leads.email,
            title: leads.title,
            cleanedCompanyName: leads.cleanedCompanyName,
            companyName: leads.companyName,
            companyWebsite: leads.companyWebsite,
            companyIndustry: leads.companyIndustry,
            companyEmployeeCount: leads.companyEmployeeCount,
            companyLocation: leads.companyLocation,
            linkedin: leads.linkedin,
          })
          .from(leads)
          .where(
            and(
              eq(leads.campaignId, campaignId),
              eq(leads.finalStatus, "qualified"),
              gt(leads.rowIndex, lastRowIndex)
            )
          )
          .orderBy(asc(leads.rowIndex))
          .limit(chunkSize);

        if (rows.length === 0) {
          controller.close();
          return;
        }

        let csvChunk = "";
        for (const row of rows) {
          lastRowIndex = row.rowIndex;
          csvChunk +=
            [
              escapeCsvCell(row.cleanedFirstName ?? row.firstName),
              escapeCsvCell(row.cleanedFullName ?? row.fullName),
              escapeCsvCell(row.normalizedEmail ?? row.email),
              escapeCsvCell(row.title),
              escapeCsvCell(row.cleanedCompanyName ?? row.companyName),
              escapeCsvCell(row.companyWebsite),
              escapeCsvCell(row.companyIndustry),
              escapeCsvCell(row.companyEmployeeCount),
              escapeCsvCell(row.companyLocation),
              escapeCsvCell(row.linkedin),
            ].join(",") + "\r\n";
        }

        controller.enqueue(encoder.encode(csvChunk));
      } catch (err) {
        controller.error(err);
      }
    },
  });
}
