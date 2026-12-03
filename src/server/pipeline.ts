import { and, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { Readable } from "node:stream";
import { getDb, type Database } from "@/db";
import {
  campaigns,
  companyFitCache,
  jobBatches,
  jobs,
  leads,
  titleFitCache,
  type BatchStage,
  type CampaignStatus,
  type FinalLeadStatus,
  type FitResult,
  type JobStage,
  type JobStatus,
  type PostFitStatus,
  type PreprocessStatus,
} from "@/db/schema";
import {
  cleanCompanyName,
  cleanFirstName,
  cleanFullName,
} from "@/lib/cleaning";
import {
  isValidEmail,
  JOB_LEASE_MS,
  LLM_CONCURRENCY,
  LLM_SUB_BATCH_SIZE,
} from "@/lib/constants";
import { streamCsvInBatches } from "@/lib/csv-stream";
import {
  emailMatchesCompanyDomain,
  extractEmailDomain,
  extractHostFromWebsite,
  isPersonalEmailDomain,
} from "@/lib/domains";
import {
  getLlmAdapter,
  hashPrompt,
  type CompanyClassificationInput,
  type TitleClassificationInput,
} from "@/lib/llm/client";
import { getSettings } from "@/server/settings";

export interface ProgressSnapshot {
  campaign: typeof campaigns.$inferSelect;
  job: typeof jobs.$inferSelect;
  percent: number;
  busy?: boolean;
  interrupted?: boolean;
}

export function computeProgressPercent(
  stage: JobStage,
  lastCompletedBatch: number,
  totalBatches: number
): number {
  if (stage === "completed") return 100;
  const ratio =
    totalBatches > 0
      ? Math.min(1, Math.max(0, lastCompletedBatch / totalBatches))
      : 1;
  switch (stage) {
    case "import":
      return Math.round(ratio * 10);
    case "clean":
      return 10 + Math.round(ratio * 15);
    case "company_fit":
      return 25 + Math.round(ratio * 40);
    case "title_fit":
      return 65 + Math.round(ratio * 25);
    case "finalise":
      return 90 + Math.round(ratio * 10);
  }
}

export async function syncCampaignCounts(
  campaignId: string,
  db: Database = getDb()
): Promise<typeof campaigns.$inferSelect> {
  const [agg] = await db
    .select({
      totalImported: sql<number>`count(*)::int`,
      blankEmailCount: sql<number>`count(*) filter (where ${leads.preprocessStatus} = 'blank_email')::int`,
      malformedEmailCount: sql<number>`count(*) filter (where ${leads.preprocessStatus} = 'malformed_email')::int`,
      duplicateEmailCount: sql<number>`count(*) filter (where ${leads.preprocessStatus} = 'duplicate_email')::int`,
      remainingAfterPreprocess: sql<number>`count(*) filter (where ${leads.preprocessStatus} = 'passed')::int`,
      companyFitCount: sql<number>`count(*) filter (where ${leads.companyFit} = 'fit')::int`,
      companyNoFitCount: sql<number>`count(*) filter (where ${leads.companyFit} = 'no_fit')::int`,
      titleFitCount: sql<number>`count(*) filter (where ${leads.titleFit} = 'fit')::int`,
      titleNoFitCount: sql<number>`count(*) filter (where ${leads.titleFit} = 'no_fit')::int`,
      personalEmailDroppedCount: sql<number>`count(*) filter (where ${leads.postFitStatus} = 'personal_email')::int`,
      domainMismatchDroppedCount: sql<number>`count(*) filter (where ${leads.postFitStatus} = 'domain_mismatch')::int`,
      finalQualifiedCount: sql<number>`count(*) filter (where ${leads.finalStatus} = 'qualified')::int`,
      companiesScored: sql<number>`(select count(*)::int from ${companyFitCache} where ${companyFitCache.campaignId} = ${campaignId})`,
      titlesScored: sql<number>`(select count(*)::int from ${titleFitCache} where ${titleFitCache.campaignId} = ${campaignId})`,
    })
    .from(leads)
    .where(eq(leads.campaignId, campaignId));

  const [updated] = await db
    .update(campaigns)
    .set({
      totalImported: agg?.totalImported ?? 0,
      blankEmailCount: agg?.blankEmailCount ?? 0,
      malformedEmailCount: agg?.malformedEmailCount ?? 0,
      duplicateEmailCount: agg?.duplicateEmailCount ?? 0,
      remainingAfterPreprocess: agg?.remainingAfterPreprocess ?? 0,
      companiesScored: agg?.companiesScored ?? 0,
      companyFitCount: agg?.companyFitCount ?? 0,
      companyNoFitCount: agg?.companyNoFitCount ?? 0,
      titlesScored: agg?.titlesScored ?? 0,
      titleFitCount: agg?.titleFitCount ?? 0,
      titleNoFitCount: agg?.titleNoFitCount ?? 0,
      personalEmailDroppedCount: agg?.personalEmailDroppedCount ?? 0,
      domainMismatchDroppedCount: agg?.domainMismatchDroppedCount ?? 0,
      finalQualifiedCount: agg?.finalQualifiedCount ?? 0,
      updatedAt: new Date(),
    })
    .where(eq(campaigns.id, campaignId))
    .returning();

  if (!updated) {
    throw new Error(`Campaign ${campaignId} not found`);
  }
  return updated;
}

export async function createCampaignFromUpload(params: {
  name: string;
  csvFilename: string;
  csvStream: Readable;
  icpFilename: string;
  icpText: string;
  db?: Database;
}): Promise<{ campaignId: string }> {
  const db = params.db ?? getDb();
  const appSettings = await getSettings(db);
  const batchSize = appSettings.batchSize;

  const promptPromise = getLlmAdapter()
    .generatePrompts(params.icpText, appSettings.llmModel)
    .catch(() => null);

  const [campaign] = await db
    .insert(campaigns)
    .values({
      name: params.name.trim(),
      status: "processing",
      csvFilename: params.csvFilename,
      icpFilename: params.icpFilename,
      icpText: params.icpText,
    })
    .returning();

  if (!campaign) {
    throw new Error("Failed to create campaign");
  }

  const [job] = await db
    .insert(jobs)
    .values({
      campaignId: campaign.id,
      status: "running",
      currentStage: "import",
      lastCompletedBatch: 0,
      totalBatches: 0,
      batchSize,
    })
    .returning();

  if (!job) {
    throw new Error("Failed to create campaign job");
  }

  try {
    const streamResult = await streamCsvInBatches(
      params.csvStream,
      batchSize,
      async (rows, batchNumber) => {
        await db.insert(leads).values(
          rows.map((row) => ({
            campaignId: campaign.id,
            rowIndex: row.rowIndex,
            batchNumber,
            firstName: row.firstName,
            lastName: row.lastName,
            fullName: row.fullName,
            title: row.title,
            seniority: row.seniority,
            department: row.department,
            email: row.email,
            normalizedEmail: row.email ? row.email.trim().toLowerCase() : null,
            companyName: row.companyName,
            companyDomain: extractHostFromWebsite(row.companyWebsite) || null,
            companyWebsite: row.companyWebsite,
            companyIndustry: row.companyIndustry,
            companyIndustryTags: row.companyIndustryTags,
            companyEmployeeCount: row.companyEmployeeCount,
            companySize: row.companySize,
            companyDescription: row.companyDescription,
            companyProducts: row.companyProducts,
            companyLocation: row.companyLocation,
            companyCountry: row.companyCountry,
            linkedin: row.linkedin,
            preprocessStatus: "pending" as PreprocessStatus,
            finalStatus: "pending" as const,
          }))
        );

        await Promise.all([
          db
            .update(jobs)
            .set({
              lastCompletedBatch: batchNumber,
              updatedAt: new Date(),
            })
            .where(eq(jobs.id, job.id)),
          db
            .update(campaigns)
            .set({
              totalImported: sql`${campaigns.totalImported} + ${rows.length}`,
              updatedAt: new Date(),
            })
            .where(eq(campaigns.id, campaign.id)),
        ]);
      }
    );

    const generatedPrompts = await Promise.race([
      promptPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]);

    if (streamResult.totalBatches > 0) {
      const stages: BatchStage[] = [
        "clean",
        "company_fit",
        "title_fit",
        "finalise",
      ];
      const batchRows: Array<typeof jobBatches.$inferInsert> = [];
      for (const stage of stages) {
        for (let b = 1; b <= streamResult.totalBatches; b += 1) {
          batchRows.push({
            campaignId: campaign.id,
            stage,
            batchNumber: b,
            status: "pending",
          });
        }
      }
      await db.insert(jobBatches).values(batchRows).onConflictDoNothing();
    }

    const nextStage: JobStage =
      streamResult.totalImported === 0 ? "completed" : "clean";
    const nextJobStatus: JobStatus =
      streamResult.totalImported === 0 ? "completed" : "running";
    const nextCampaignStatus: CampaignStatus =
      streamResult.totalImported === 0 ? "completed" : "processing";

    await Promise.all([
      db
        .update(campaigns)
        .set({
          totalImported: streamResult.totalImported,
          parseErrorCount: streamResult.parseErrorCount,
          status: nextCampaignStatus,
          ...(generatedPrompts
            ? {
                companyFitPrompt: generatedPrompts.companyFitPrompt,
                titleFitPrompt: generatedPrompts.titleFitPrompt,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(campaigns.id, campaign.id)),
      db
        .update(jobs)
        .set({
          currentStage: nextStage,
          status: nextJobStatus,
          lastCompletedBatch: 0,
          totalBatches: streamResult.totalBatches,
          importErrors: streamResult.importErrors,
          updatedAt: new Date(),
        })
        .where(eq(jobs.id, job.id)),
    ]);

    return { campaignId: campaign.id };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import CSV";
    await db
      .update(campaigns)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(campaigns.id, campaign.id));
    await db
      .update(jobs)
      .set({
        status: "failed",
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, job.id));
    throw err;
  }
}

async function runCleanBatch(
  campaignId: string,
  batchNumber: number,
  db: Database
): Promise<void> {
  const batchLeads = await db
    .select({
      id: leads.id,
      email: leads.email,
    })
    .from(leads)
    .where(
      and(
        eq(leads.campaignId, campaignId),
        eq(leads.batchNumber, batchNumber)
      )
    )
    .orderBy(leads.rowIndex);

  if (batchLeads.length === 0) return;

  const candidateEmails = Array.from(
    new Set(
      batchLeads
        .map((l) => (l.email ?? "").trim().toLowerCase())
        .filter((e) => e.length > 0 && isValidEmail(e))
    )
  );

  const existingPassed = new Set<string>();
  if (candidateEmails.length > 0) {
    const rows = await db
      .select({ normalizedEmail: leads.normalizedEmail })
      .from(leads)
      .where(
        and(
          eq(leads.campaignId, campaignId),
          eq(leads.preprocessStatus, "passed"),
          inArray(leads.normalizedEmail, candidateEmails)
        )
      );
    for (const r of rows) {
      if (r.normalizedEmail) existingPassed.add(r.normalizedEmail);
    }
  }

  const seenInBatch = new Set<string>();
  const tuples = batchLeads.map((lead) => {
    const email = (lead.email ?? "").trim().toLowerCase();
    let preprocessStatus: PreprocessStatus = "passed";
    let finalStatus: FinalLeadStatus = "pending";
    let dropReason: string | null = null;

    if (!email) {
      preprocessStatus = "blank_email";
      finalStatus = "dropped";
      dropReason = "Blank email";
    } else if (!isValidEmail(email)) {
      preprocessStatus = "malformed_email";
      finalStatus = "dropped";
      dropReason = "Malformed email";
    } else if (existingPassed.has(email) || seenInBatch.has(email)) {
      preprocessStatus = "duplicate_email";
      finalStatus = "dropped";
      dropReason = "Duplicate email";
    } else {
      seenInBatch.add(email);
    }

    return sql`(${lead.id}::uuid, ${preprocessStatus}::text, ${finalStatus}::text, ${dropReason}::text)`;
  });

  await db.execute(sql`
    UPDATE leads AS l
    SET
      preprocess_status = v.preprocess_status,
      final_status = v.final_status,
      drop_reason = v.drop_reason
    FROM (VALUES ${sql.join(tuples, sql`, `)}) AS v(
      id,
      preprocess_status,
      final_status,
      drop_reason
    )
    WHERE l.id = v.id
  `);
}

function buildCompanyKey(lead: {
  companyDomain: string | null;
  companyWebsite: string | null;
  companyName: string | null;
}): string {
  const host =
    lead.companyDomain?.trim().toLowerCase() ||
    extractHostFromWebsite(lead.companyWebsite);
  if (host) return host;
  const name = (lead.companyName ?? "").trim().toLowerCase();
  return name ? `name:${name}` : "unknown";
}

function buildTitleKey(lead: {
  title: string | null;
  seniority: string | null;
  department: string | null;
}): string {
  return [
    (lead.title ?? "").trim().toLowerCase(),
    (lead.seniority ?? "").trim().toLowerCase(),
    (lead.department ?? "").trim().toLowerCase(),
  ].join("|");
}

async function runCompanyFitBatch(
  campaign: typeof campaigns.$inferSelect,
  batchNumber: number,
  llmModel: string,
  db: Database
): Promise<void> {
  const prompt = campaign.companyFitPrompt;
  if (!prompt) {
    throw new Error("Company-fit prompt has not been generated yet");
  }
  const promptHash = hashPrompt(prompt);

  const batchLeads = await db
    .select({
      id: leads.id,
      companyName: leads.companyName,
      companyDomain: leads.companyDomain,
      companyWebsite: leads.companyWebsite,
      companyIndustry: leads.companyIndustry,
      companyIndustryTags: leads.companyIndustryTags,
      companyEmployeeCount: leads.companyEmployeeCount,
      companySize: leads.companySize,
      companyDescription: leads.companyDescription,
      companyLocation: leads.companyLocation,
      companyCountry: leads.companyCountry,
    })
    .from(leads)
    .where(
      and(
        eq(leads.campaignId, campaign.id),
        eq(leads.batchNumber, batchNumber),
        eq(leads.preprocessStatus, "passed"),
        isNull(leads.companyFit)
      )
    );

  if (batchLeads.length === 0) return;

  const keyToLeadIds = new Map<string, string[]>();
  const keyToInput = new Map<string, CompanyClassificationInput>();

  for (const lead of batchLeads) {
    const key = buildCompanyKey(lead);
    const list = keyToLeadIds.get(key) ?? [];
    list.push(lead.id);
    keyToLeadIds.set(key, list);

    if (!keyToInput.has(key)) {
      keyToInput.set(key, {
        id: key,
        name: lead.companyName ?? "Unknown",
        domain: lead.companyDomain ?? extractHostFromWebsite(lead.companyWebsite),
        industry: [lead.companyIndustry, lead.companyIndustryTags]
          .filter(Boolean)
          .join(" | "),
        employeeCount:
          lead.companyEmployeeCount ?? lead.companySize ?? "Unknown",
        location:
          lead.companyCountry ?? lead.companyLocation ?? "Unknown",
        description: (lead.companyDescription ?? "").slice(0, 140),
      });
    }
  }

  const allKeys = Array.from(keyToLeadIds.keys());
  const cachedRows = await db
    .select({
      companyKey: companyFitCache.companyKey,
      result: companyFitCache.result,
    })
    .from(companyFitCache)
    .where(
      and(
        eq(companyFitCache.campaignId, campaign.id),
        eq(companyFitCache.promptHash, promptHash),
        inArray(companyFitCache.companyKey, allKeys)
      )
    );

  const resolved = new Map<string, FitResult>();
  for (const row of cachedRows) {
    resolved.set(row.companyKey, row.result);
  }

  const uncachedInputs: CompanyClassificationInput[] = [];
  for (const key of allKeys) {
    if (!resolved.has(key)) {
      const input = keyToInput.get(key);
      if (input) uncachedInputs.push(input);
    }
  }

  const adapter = getLlmAdapter();
  const chunks: CompanyClassificationInput[][] = [];
  for (let i = 0; i < uncachedInputs.length; i += LLM_SUB_BATCH_SIZE) {
    chunks.push(uncachedInputs.slice(i, i + LLM_SUB_BATCH_SIZE));
  }

  for (let i = 0; i < chunks.length; i += LLM_CONCURRENCY) {
    const wave = chunks.slice(i, i + LLM_CONCURRENCY);
    const waveResults = await Promise.all(
      wave.map((chunk) =>
        adapter.classifyCompanies(
          prompt,
          campaign.icpText,
          chunk,
          llmModel
        )
      )
    );

    const cacheInserts: Array<typeof companyFitCache.$inferInsert> = [];
    for (const chunkResults of waveResults) {
      for (const [key, fit] of chunkResults.entries()) {
        resolved.set(key, fit);
        cacheInserts.push({
          campaignId: campaign.id,
          companyKey: key,
          promptHash,
          result: fit,
        });
      }
    }

    if (cacheInserts.length > 0) {
      await db
        .insert(companyFitCache)
        .values(cacheInserts)
        .onConflictDoNothing();
    }
  }

  const fitIds: string[] = [];
  const noFitIds: string[] = [];
  for (const [key, leadIds] of keyToLeadIds.entries()) {
    const result = resolved.get(key) ?? "no_fit";
    if (result === "fit") {
      fitIds.push(...leadIds);
    } else {
      noFitIds.push(...leadIds);
    }
  }

  await Promise.all([
    fitIds.length > 0
      ? db
          .update(leads)
          .set({ companyFit: "fit" })
          .where(inArray(leads.id, fitIds))
      : Promise.resolve(),
    noFitIds.length > 0
      ? db
          .update(leads)
          .set({
            companyFit: "no_fit",
            finalStatus: "dropped",
            dropReason: "Company no fit",
          })
          .where(inArray(leads.id, noFitIds))
      : Promise.resolve(),
  ]);
}

async function runTitleFitBatch(
  campaign: typeof campaigns.$inferSelect,
  batchNumber: number,
  llmModel: string,
  db: Database
): Promise<void> {
  const prompt = campaign.titleFitPrompt;
  if (!prompt) {
    throw new Error("Title-fit prompt has not been generated yet");
  }
  const promptHash = hashPrompt(prompt);

  const batchLeads = await db
    .select({
      id: leads.id,
      title: leads.title,
      seniority: leads.seniority,
      department: leads.department,
    })
    .from(leads)
    .where(
      and(
        eq(leads.campaignId, campaign.id),
        eq(leads.batchNumber, batchNumber),
        eq(leads.preprocessStatus, "passed"),
        eq(leads.companyFit, "fit"),
        isNull(leads.titleFit)
      )
    );

  if (batchLeads.length === 0) return;

  const keyToLeadIds = new Map<string, string[]>();
  const keyToInput = new Map<string, TitleClassificationInput>();

  for (const lead of batchLeads) {
    const key = buildTitleKey(lead);
    const list = keyToLeadIds.get(key) ?? [];
    list.push(lead.id);
    keyToLeadIds.set(key, list);

    if (!keyToInput.has(key)) {
      keyToInput.set(key, {
        id: key,
        title: lead.title ?? "Unknown",
        seniority: lead.seniority ?? "",
        department: lead.department ?? "",
      });
    }
  }

  const allKeys = Array.from(keyToLeadIds.keys());
  const cachedRows = await db
    .select({
      titleKey: titleFitCache.titleKey,
      result: titleFitCache.result,
    })
    .from(titleFitCache)
    .where(
      and(
        eq(titleFitCache.campaignId, campaign.id),
        eq(titleFitCache.promptHash, promptHash),
        inArray(titleFitCache.titleKey, allKeys)
      )
    );

  const resolved = new Map<string, FitResult>();
  for (const row of cachedRows) {
    resolved.set(row.titleKey, row.result);
  }

  const uncachedInputs: TitleClassificationInput[] = [];
  for (const key of allKeys) {
    if (!resolved.has(key)) {
      const input = keyToInput.get(key);
      if (input) uncachedInputs.push(input);
    }
  }

  const adapter = getLlmAdapter();
  const chunks: TitleClassificationInput[][] = [];
  for (let i = 0; i < uncachedInputs.length; i += LLM_SUB_BATCH_SIZE) {
    chunks.push(uncachedInputs.slice(i, i + LLM_SUB_BATCH_SIZE));
  }

  for (let i = 0; i < chunks.length; i += LLM_CONCURRENCY) {
    const wave = chunks.slice(i, i + LLM_CONCURRENCY);
    const waveResults = await Promise.all(
      wave.map((chunk) =>
        adapter.classifyTitles(prompt, campaign.icpText, chunk, llmModel)
      )
    );

    const cacheInserts: Array<typeof titleFitCache.$inferInsert> = [];
    for (const chunkResults of waveResults) {
      for (const [key, fit] of chunkResults.entries()) {
        resolved.set(key, fit);
        cacheInserts.push({
          campaignId: campaign.id,
          titleKey: key,
          promptHash,
          result: fit,
        });
      }
    }

    if (cacheInserts.length > 0) {
      await db
        .insert(titleFitCache)
        .values(cacheInserts)
        .onConflictDoNothing();
    }
  }

  const fitIds: string[] = [];
  const noFitIds: string[] = [];
  for (const [key, leadIds] of keyToLeadIds.entries()) {
    const result = resolved.get(key) ?? "no_fit";
    if (result === "fit") {
      fitIds.push(...leadIds);
    } else {
      noFitIds.push(...leadIds);
    }
  }

  await Promise.all([
    fitIds.length > 0
      ? db
          .update(leads)
          .set({ titleFit: "fit" })
          .where(inArray(leads.id, fitIds))
      : Promise.resolve(),
    noFitIds.length > 0
      ? db
          .update(leads)
          .set({
            titleFit: "no_fit",
            finalStatus: "dropped",
            dropReason: "Title no fit",
          })
          .where(inArray(leads.id, noFitIds))
      : Promise.resolve(),
  ]);
}

async function runFinaliseBatch(
  campaignId: string,
  batchNumber: number,
  personalEmailDomains: readonly string[],
  db: Database
): Promise<void> {
  const batchLeads = await db
    .select({
      id: leads.id,
      firstName: leads.firstName,
      lastName: leads.lastName,
      fullName: leads.fullName,
      normalizedEmail: leads.normalizedEmail,
      companyName: leads.companyName,
      companyWebsite: leads.companyWebsite,
    })
    .from(leads)
    .where(
      and(
        eq(leads.campaignId, campaignId),
        eq(leads.batchNumber, batchNumber),
        eq(leads.preprocessStatus, "passed"),
        eq(leads.companyFit, "fit"),
        eq(leads.titleFit, "fit"),
        isNull(leads.postFitStatus)
      )
    );

  if (batchLeads.length === 0) return;

  const valueTuples = batchLeads.map((lead) => {
    const cleanedFirst = cleanFirstName(lead.firstName);
    const cleanedFull = cleanFullName(
      lead.fullName,
      cleanedFirst,
      lead.lastName
    );
    const cleanedCompany = cleanCompanyName(lead.companyName);
    const emailDomain = extractEmailDomain(lead.normalizedEmail ?? "");
    const companyHost = extractHostFromWebsite(lead.companyWebsite);

    let postFitStatus: PostFitStatus = "passed";
    let finalStatus: FinalLeadStatus = "qualified";
    let dropReason: string | null = null;

    if (isPersonalEmailDomain(emailDomain, companyHost, personalEmailDomains)) {
      postFitStatus = "personal_email";
      finalStatus = "dropped";
      dropReason = "Personal email domain";
    } else if (
      !emailMatchesCompanyDomain(
        emailDomain,
        lead.companyWebsite,
        cleanedCompany || lead.companyName
      )
    ) {
      postFitStatus = "domain_mismatch";
      finalStatus = "dropped";
      dropReason = "Email domain mismatch";
    }

    return sql`(${lead.id}::uuid, ${cleanedFirst || null}::text, ${cleanedFull || null}::text, ${cleanedCompany || null}::text, ${postFitStatus}::text, ${finalStatus}::text, ${dropReason}::text)`;
  });

  await db.execute(sql`
    UPDATE leads AS l
    SET
      cleaned_first_name = v.cleaned_first_name,
      cleaned_full_name = v.cleaned_full_name,
      cleaned_company_name = v.cleaned_company_name,
      post_fit_status = v.post_fit_status,
      final_status = v.final_status,
      drop_reason = v.drop_reason
    FROM (VALUES ${sql.join(valueTuples, sql`, `)}) AS v(
      id,
      cleaned_first_name,
      cleaned_full_name,
      cleaned_company_name,
      post_fit_status,
      final_status,
      drop_reason
    )
    WHERE l.id = v.id
  `);
}

async function claimNextBatchRow(
  campaignId: string,
  stage: BatchStage,
  db: Database
): Promise<{ id: string; batchNumber: number } | null> {
  const leaseCutoff = new Date(Date.now() - JOB_LEASE_MS).toISOString();
  const res = await db.execute(sql`
    UPDATE job_batches
    SET status = 'in_progress', locked_at = NOW()
    WHERE id = (
      SELECT id
      FROM job_batches
      WHERE campaign_id = ${campaignId}::uuid
        AND stage = ${stage}
        AND (
          status = 'pending'
          OR (status = 'in_progress' AND locked_at < ${leaseCutoff}::timestamptz)
        )
      ORDER BY batch_number ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, batch_number
  `);
  const row = res.rows[0] as { id?: string; batch_number?: number } | undefined;
  if (!row?.id || typeof row.batch_number !== "number") return null;
  return { id: row.id, batchNumber: row.batch_number };
}

async function finishBatchAndAdvanceStage(params: {
  jobId: string;
  batchRowId: string;
  campaign: typeof campaigns.$inferSelect;
  stage: BatchStage;
  nextStage: JobStage;
  completeIfZeroRemaining: (c: typeof campaigns.$inferSelect) => boolean;
  db: Database;
}): Promise<ProgressSnapshot> {
  const {
    jobId,
    batchRowId,
    campaign,
    stage,
    nextStage,
    completeIfZeroRemaining,
    db,
  } = params;

  await db
    .update(jobBatches)
    .set({ status: "done", lockedAt: null })
    .where(eq(jobBatches.id, batchRowId));

  const [counts] = await db
    .select({
      doneCount: sql<number>`count(*) filter (where ${jobBatches.status} = 'done')::int`,
      remainingCount: sql<number>`count(*) filter (where ${jobBatches.status} <> 'done')::int`,
    })
    .from(jobBatches)
    .where(
      and(eq(jobBatches.campaignId, campaign.id), eq(jobBatches.stage, stage))
    );

  const doneCount = counts?.doneCount ?? 0;
  const stageDone = (counts?.remainingCount ?? 0) === 0;

  const [updatedCampaign, [latestJob]] = await Promise.all([
    syncCampaignCounts(campaign.id, db),
    db
      .select({ status: jobs.status })
      .from(jobs)
      .where(eq(jobs.id, jobId))
      .limit(1),
  ]);

  const wasStopped = latestJob?.status === "stopped";
  const shouldComplete =
    stageDone && completeIfZeroRemaining(updatedCampaign);

  if (shouldComplete) {
    const [[finalJob], [finalCampaign]] = await Promise.all([
      db
        .update(jobs)
        .set({
          currentStage: "completed",
          status: "completed",
          lastCompletedBatch: doneCount,
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(and(eq(jobs.id, jobId), eq(jobs.currentStage, stage)))
        .returning(),
      db
        .update(campaigns)
        .set({ status: "completed", updatedAt: new Date() })
        .where(eq(campaigns.id, campaign.id))
        .returning(),
    ]);
    if (finalJob && finalCampaign) {
      return {
        campaign: finalCampaign,
        job: finalJob,
        percent: 100,
        interrupted: finalJob.wasResumed,
      };
    }
    return getCampaignProgress(campaign.id, db);
  }

  const [updatedJob] = await db
    .update(jobs)
    .set({
      currentStage: stageDone ? nextStage : stage,
      lastCompletedBatch: stageDone ? 0 : doneCount,
      lockedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(jobs.id, jobId), eq(jobs.currentStage, stage)))
    .returning();

  let finalCampaign = updatedCampaign;
  if (wasStopped) {
    const [stoppedCampaign] = await db
      .update(campaigns)
      .set({ status: "stopped", updatedAt: new Date() })
      .where(eq(campaigns.id, campaign.id))
      .returning();
    if (stoppedCampaign) finalCampaign = stoppedCampaign;
  }

  if (updatedJob) {
    return {
      campaign: finalCampaign,
      job: updatedJob,
      percent: computeProgressPercent(
        updatedJob.currentStage,
        updatedJob.lastCompletedBatch,
        updatedJob.totalBatches
      ),
      interrupted: updatedJob.wasResumed,
    };
  }
  return getCampaignProgress(campaign.id, db);
}

export async function getCampaignProgress(
  campaignId: string,
  db: Database = getDb()
): Promise<ProgressSnapshot> {
  const [[campaign], [job]] = await Promise.all([
    db
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, campaignId))
      .limit(1),
    db
      .select()
      .from(jobs)
      .where(eq(jobs.campaignId, campaignId))
      .limit(1),
  ]);

  if (!campaign) {
    throw new Error("Campaign not found");
  }
  if (!job) {
    throw new Error("Job not found");
  }

  const isStaleLease =
    job.status === "running" &&
    job.lockedAt !== null &&
    Date.now() - job.lockedAt.getTime() > JOB_LEASE_MS;

  return {
    campaign,
    job,
    percent: computeProgressPercent(
      job.currentStage,
      job.lastCompletedBatch,
      job.totalBatches
    ),
    interrupted: isStaleLease || job.wasResumed,
  };
}

export async function processNextBatch(
  campaignId: string,
  db: Database = getDb()
): Promise<ProgressSnapshot> {
  const snapshotBefore = await getCampaignProgress(campaignId, db);
  const currentJob = snapshotBefore.job;

  if (currentJob.status !== "running") {
    return snapshotBefore;
  }

  if (currentJob.currentStage === "completed") {
    await Promise.all([
      db
        .update(jobs)
        .set({ status: "completed", lockedAt: null, updatedAt: new Date() })
        .where(eq(jobs.id, currentJob.id)),
      db
        .update(campaigns)
        .set({ status: "completed", updatedAt: new Date() })
        .where(eq(campaigns.id, campaignId)),
    ]);
    return getCampaignProgress(campaignId, db);
  }

  const stage = currentJob.currentStage as BatchStage;

  if (stage === "clean" || stage === "company_fit" || stage === "title_fit") {
    const leaseCutoff = new Date(Date.now() - JOB_LEASE_MS);
    const [acquiredJob] = await db
      .update(jobs)
      .set({ lockedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(jobs.id, currentJob.id),
          eq(jobs.status, "running"),
          eq(jobs.currentStage, stage),
          or(isNull(jobs.lockedAt), lte(jobs.lockedAt, leaseCutoff))
        )
      )
      .returning();

    if (!acquiredJob) {
      return { ...snapshotBefore, busy: true };
    }

    let claimedId: string | null = null;
    try {
      const claimed = await claimNextBatchRow(campaignId, stage, db);
      if (!claimed) {
        await db
          .update(jobs)
          .set({ lockedAt: null, updatedAt: new Date() })
          .where(eq(jobs.id, acquiredJob.id));
        return { ...(await getCampaignProgress(campaignId, db)), busy: true };
      }
      claimedId = claimed.id;

      const [appSettings, campaignRow] = await Promise.all([
        getSettings(db),
        db
          .select()
          .from(campaigns)
          .where(eq(campaigns.id, campaignId))
          .limit(1)
          .then((r) => r[0]),
      ]);
      if (!campaignRow) throw new Error("Campaign not found");

      let currentCampaign = campaignRow;

      if (stage === "clean") {
        await runCleanBatch(campaignId, claimed.batchNumber, db);

        if (!currentCampaign.companyFitPrompt || !currentCampaign.titleFitPrompt) {
          const prompts = await getLlmAdapter().generatePrompts(
            currentCampaign.icpText,
            appSettings.llmModel
          );
          const [updatedCampaign] = await db
            .update(campaigns)
            .set({
              companyFitPrompt: prompts.companyFitPrompt,
              titleFitPrompt: prompts.titleFitPrompt,
              updatedAt: new Date(),
            })
            .where(eq(campaigns.id, campaignId))
            .returning();
          if (updatedCampaign) currentCampaign = updatedCampaign;
        }

        return finishBatchAndAdvanceStage({
          jobId: acquiredJob.id,
          batchRowId: claimed.id,
          campaign: currentCampaign,
          stage: "clean",
          nextStage: "company_fit",
          completeIfZeroRemaining: (c) => c.remainingAfterPreprocess === 0,
          db,
        });
      }

      if (stage === "company_fit") {
        await runCompanyFitBatch(
          currentCampaign,
          claimed.batchNumber,
          appSettings.llmModel,
          db
        );

        return finishBatchAndAdvanceStage({
          jobId: acquiredJob.id,
          batchRowId: claimed.id,
          campaign: currentCampaign,
          stage: "company_fit",
          nextStage: "title_fit",
          completeIfZeroRemaining: (c) => c.companyFitCount === 0,
          db,
        });
      }

      await runTitleFitBatch(
        currentCampaign,
        claimed.batchNumber,
        appSettings.llmModel,
        db
      );

      return finishBatchAndAdvanceStage({
        jobId: acquiredJob.id,
        batchRowId: claimed.id,
        campaign: currentCampaign,
        stage: "title_fit",
        nextStage: "finalise",
        completeIfZeroRemaining: (c) => c.titleFitCount === 0,
        db,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unexpected pipeline error";
      await Promise.all([
        claimedId
          ? db
              .update(jobBatches)
              .set({ status: "pending", lockedAt: null })
              .where(eq(jobBatches.id, claimedId))
          : Promise.resolve(),
        db
          .update(jobs)
          .set({
            status: "failed",
            errorMessage: message,
            lockedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(jobs.id, acquiredJob.id)),
        db
          .update(campaigns)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(campaigns.id, campaignId)),
      ]);
      throw err;
    }
  }

  const claimed = await claimNextBatchRow(campaignId, stage, db);
  if (!claimed) {
    return { ...snapshotBefore, busy: true };
  }

  try {
    const appSettings = await getSettings(db);
    const currentCampaign = snapshotBefore.campaign;

    if (stage === "finalise") {
      await runFinaliseBatch(
        campaignId,
        claimed.batchNumber,
        appSettings.personalEmailDomains,
        db
      );
      return finishBatchAndAdvanceStage({
        jobId: currentJob.id,
        batchRowId: claimed.id,
        campaign: currentCampaign,
        stage: "finalise",
        nextStage: "completed",
        completeIfZeroRemaining: () => true,
        db,
      });
    }

    return getCampaignProgress(campaignId, db);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected pipeline error";
    await Promise.all([
      db
        .update(jobBatches)
        .set({ status: "pending", lockedAt: null })
        .where(eq(jobBatches.id, claimed.id)),
      db
        .update(jobs)
        .set({
          status: "failed",
          errorMessage: message,
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(jobs.id, currentJob.id)),
      db
        .update(campaigns)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(campaigns.id, campaignId)),
    ]);
    throw err;
  }
}

export async function stopCampaignJob(
  campaignId: string,
  db: Database = getDb()
): Promise<ProgressSnapshot> {
  await Promise.all([
    db
      .update(jobs)
      .set({
        status: "stopped",
        updatedAt: new Date(),
      })
      .where(and(eq(jobs.campaignId, campaignId), eq(jobs.status, "running"))),
    db
      .update(campaigns)
      .set({
        status: "stopped",
        updatedAt: new Date(),
      })
      .where(
        and(eq(campaigns.id, campaignId), eq(campaigns.status, "processing"))
      ),
  ]);

  return getCampaignProgress(campaignId, db);
}

export async function resumeCampaignJob(
  campaignId: string,
  db: Database = getDb()
): Promise<ProgressSnapshot> {
  const [job] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.campaignId, campaignId))
    .limit(1);

  if (!job) {
    throw new Error("Job not found");
  }

  if (job.currentStage !== "completed") {
    await Promise.all([
      db
        .update(jobBatches)
        .set({ status: "pending", lockedAt: null })
        .where(
          and(
            eq(jobBatches.campaignId, campaignId),
            eq(jobBatches.status, "in_progress")
          )
        ),
      db
        .update(jobs)
        .set({
          status: "running",
          wasResumed: true,
          resumedFromBatch: job.lastCompletedBatch,
          errorMessage: null,
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(jobs.id, job.id)),
      db
        .update(campaigns)
        .set({
          status: "processing",
          updatedAt: new Date(),
        })
        .where(eq(campaigns.id, campaignId)),
    ]);
  }

  return getCampaignProgress(campaignId, db);
}
