import { eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { settings } from "@/db/schema";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_LLM_MODEL,
  DEFAULT_PERSONAL_EMAIL_DOMAINS,
} from "@/lib/constants";

export interface AppSettings {
  llmModel: string;
  batchSize: number;
  personalEmailDomains: string[];
}

export async function getSettings(db: Database = getDb()): Promise<AppSettings> {
  const existing = await db
    .select()
    .from(settings)
    .where(eq(settings.id, "default"))
    .limit(1);

  if (existing[0]) {
    return {
      llmModel: existing[0].llmModel,
      batchSize: existing[0].batchSize,
      personalEmailDomains: existing[0].personalEmailDomains,
    };
  }

  const defaults: AppSettings = {
    llmModel: DEFAULT_LLM_MODEL,
    batchSize: DEFAULT_BATCH_SIZE,
    personalEmailDomains: [...DEFAULT_PERSONAL_EMAIL_DOMAINS],
  };

  await db
    .insert(settings)
    .values({
      id: "default",
      llmModel: defaults.llmModel,
      batchSize: defaults.batchSize,
      personalEmailDomains: defaults.personalEmailDomains,
    })
    .onConflictDoNothing();

  return defaults;
}

export async function updateSettings(
  input: AppSettings,
  db: Database = getDb()
): Promise<AppSettings> {
  const cleanedDomains = Array.from(
    new Set(
      input.personalEmailDomains
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean)
    )
  );

  await db
    .insert(settings)
    .values({
      id: "default",
      llmModel: input.llmModel.trim(),
      batchSize: input.batchSize,
      personalEmailDomains: cleanedDomains,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: settings.id,
      set: {
        llmModel: input.llmModel.trim(),
        batchSize: input.batchSize,
        personalEmailDomains: cleanedDomains,
        updatedAt: new Date(),
      },
    });

  return {
    llmModel: input.llmModel.trim(),
    batchSize: input.batchSize,
    personalEmailDomains: cleanedDomains,
  };
}
