import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import * as schema from "@/db/schema";
import { setLlmAdapterForTesting, type LlmAdapter } from "@/lib/llm/client";
import { streamQualifiedLeadsCsv } from "@/server/campaigns";
import {
  createCampaignFromUpload,
  processNextBatch,
  resumeCampaignJob,
  stopCampaignJob,
} from "@/server/pipeline";
import { updateSettings } from "@/server/settings";

async function createTestDb(): Promise<Database> {
  const client = new PGlite();
  const drizzleDir = path.resolve(process.cwd(), "drizzle");
  const sqlFiles = fs
    .readdirSync(drizzleDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of sqlFiles) {
    const migrationSql = fs.readFileSync(path.join(drizzleDir, file), "utf8");
    const statements = migrationSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await client.exec(stmt);
    }
  }
  return drizzle(client, { schema }) as unknown as Database;
}

describe("resumable lead qualification pipeline", () => {
  beforeAll(() => {
    const mockAdapter: LlmAdapter = {
      async generatePrompts() {
        return {
          companyFitPrompt:
            "Approve B2B SaaS and consulting companies with 51-200 employees.",
          titleFitPrompt:
            "Approve CTO, CMO, VP of Strategy, Director of Sales, and Engineering Manager.",
        };
      },
      async classifyCompanies(_prompt, _icp, companies) {
        const out = new Map<string, "fit" | "no_fit">();
        for (const c of companies) {
          out.set(
            c.id,
            c.industry.toLowerCase().includes("construction") ? "no_fit" : "fit"
          );
        }
        return out;
      },
      async classifyTitles(_prompt, _icp, titles) {
        const out = new Map<string, "fit" | "no_fit">();
        for (const t of titles) {
          out.set(
            t.id,
            t.title.toLowerCase().includes("intern") ? "no_fit" : "fit"
          );
        }
        return out;
      },
    };
    setLlmAdapterForTesting(mockAdapter);
  });

  it("processes batches, supports stop/resume midway, reconciles all counts, and streams CSV export", async () => {
    const db = await createTestDb();
    await updateSettings(
      {
        llmModel: "test-model",
        batchSize: 3,
        personalEmailDomains: ["gmail.com", "yahoo.com"],
      },
      db
    );

    const csv = [
      "First Name,Last Name,Full Name,Title,Email,Company Name,Company Website,Company Industry",
      "Dr. Mary Ann,Jones,Dr. Mary Ann Jones,Chief Marketing Officer,mary@acme.com,Acme Inc,https://acme.com,Software",
      "Jane,Smith,Jane Smith,Director of Sales,jane@gmail.com,Acme Inc,https://acme.com,Software",
      "Pat,Lee,Pat Lee,VP of Strategy,pat@acme.io,Northwind LLC,https://acme.com,Software",
      "Lee,Wong,Lee Wong,Director of Sales,lee@otherco.com,Acme Inc,https://acme.com,Software",
      "Bob,Builder,Bob Builder,CTO,bob@buildco.com,BuildCo Ltd.,https://buildco.com,Construction",
      "Tim,Junior,Tim Junior,Marketing Intern,tim@acme.com,Acme Inc,https://acme.com,Software",
      "Dup,One,Dup One,CTO,mary@acme.com,Acme Inc,https://acme.com,Software",
      "Bad,Email,Bad Email,CTO,not-an-email,Acme Inc,https://acme.com,Software",
      "No,Email,No Email,CTO,,Acme Inc,https://acme.com,Software",
      '"Unclosed quote row,bad',
    ].join("\n");

    const { campaignId } = await createCampaignFromUpload({
      name: "Integration Test",
      csvFilename: "leads.csv",
      csvStream: Readable.from([csv]),
      icpFilename: "icp.pdf",
      icpText: "Target B2B Software companies. Decision makers: CMO, CTO, VP.",
      db,
    });

    let snap = await processNextBatch(campaignId, db);
    expect(snap.job.currentStage).toBe("clean");
    expect(snap.job.lastCompletedBatch).toBe(1);

    snap = await processNextBatch(campaignId, db);
    expect(snap.job.lastCompletedBatch).toBe(2);

    snap = await stopCampaignJob(campaignId, db);
    expect(snap.job.status).toBe("stopped");

    snap = await resumeCampaignJob(campaignId, db);
    expect(snap.job.status).toBe("running");
    expect(snap.job.wasResumed).toBe(true);
    expect(snap.job.resumedFromBatch).toBe(2);

    while (snap.job.status === "running") {
      snap = await processNextBatch(campaignId, db);
    }

    expect(snap.job.status).toBe("completed");
    expect(snap.campaign.parseErrorCount).toBe(1);
    expect(snap.campaign.totalImported).toBe(9);
    expect(snap.campaign.blankEmailCount).toBe(1);
    expect(snap.campaign.malformedEmailCount).toBe(1);
    expect(snap.campaign.duplicateEmailCount).toBe(1);
    expect(snap.campaign.remainingAfterPreprocess).toBe(6);

    expect(snap.campaign.companyFitCount).toBe(5);
    expect(snap.campaign.companyNoFitCount).toBe(1);

    expect(snap.campaign.titleFitCount).toBe(4);
    expect(snap.campaign.titleNoFitCount).toBe(1);

    expect(snap.campaign.personalEmailDroppedCount).toBe(1);
    expect(snap.campaign.domainMismatchDroppedCount).toBe(1);
    expect(snap.campaign.finalQualifiedCount).toBe(2);

    const exportStream = streamQualifiedLeadsCsv(campaignId, db);
    const reader = exportStream.getReader();
    const decoder = new TextDecoder();
    let exported = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      exported += decoder.decode(value, { stream: true });
    }
    exported += decoder.decode();

    const lines = exported.trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("Mary,");
    expect(lines[1]).toContain("mary@acme.com");
    expect(lines[1]).toContain(",Acme,");
    expect(lines[2]).toContain("pat@acme.io");
    expect(lines[2]).toContain(",Northwind,");
  });
});
