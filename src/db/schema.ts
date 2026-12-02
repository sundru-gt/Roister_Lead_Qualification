import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type CampaignStatus =
  | "pending"
  | "processing"
  | "stopped"
  | "completed"
  | "failed";

export type JobStatus = "running" | "stopped" | "completed" | "failed";

export type JobStage =
  | "import"
  | "clean"
  | "company_fit"
  | "title_fit"
  | "finalise"
  | "completed";

export type FitResult = "fit" | "no_fit";

export type PreprocessStatus =
  | "pending"
  | "passed"
  | "blank_email"
  | "malformed_email"
  | "duplicate_email";

export type PostFitStatus = "passed" | "personal_email" | "domain_mismatch";

export type FinalLeadStatus = "pending" | "qualified" | "dropped";

export interface ImportErrorEntry {
  row: number;
  message: string;
}

export const campaigns = pgTable("campaigns", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  status: text("status").$type<CampaignStatus>().notNull().default("pending"),
  csvFilename: text("csv_filename").notNull(),
  icpFilename: text("icp_filename").notNull(),
  icpText: text("icp_text").notNull(),
  companyFitPrompt: text("company_fit_prompt"),
  titleFitPrompt: text("title_fit_prompt"),
  totalImported: integer("total_imported").notNull().default(0),
  parseErrorCount: integer("parse_error_count").notNull().default(0),
  blankEmailCount: integer("blank_email_count").notNull().default(0),
  malformedEmailCount: integer("malformed_email_count").notNull().default(0),
  duplicateEmailCount: integer("duplicate_email_count").notNull().default(0),
  remainingAfterPreprocess: integer("remaining_after_preprocess")
    .notNull()
    .default(0),
  companiesScored: integer("companies_scored").notNull().default(0),
  companyFitCount: integer("company_fit_count").notNull().default(0),
  companyNoFitCount: integer("company_no_fit_count").notNull().default(0),
  titlesScored: integer("titles_scored").notNull().default(0),
  titleFitCount: integer("title_fit_count").notNull().default(0),
  titleNoFitCount: integer("title_no_fit_count").notNull().default(0),
  personalEmailDroppedCount: integer("personal_email_dropped_count")
    .notNull()
    .default(0),
  domainMismatchDroppedCount: integer("domain_mismatch_dropped_count")
    .notNull()
    .default(0),
  finalQualifiedCount: integer("final_qualified_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    status: text("status").$type<JobStatus>().notNull().default("running"),
    currentStage: text("current_stage")
      .$type<JobStage>()
      .notNull()
      .default("import"),
    lastCompletedBatch: integer("last_completed_batch").notNull().default(0),
    totalBatches: integer("total_batches").notNull().default(0),
    batchSize: integer("batch_size").notNull().default(500),
    resumedFromBatch: integer("resumed_from_batch"),
    wasResumed: boolean("was_resumed").notNull().default(false),
    errorMessage: text("error_message"),
    importErrors: jsonb("import_errors")
      .$type<ImportErrorEntry[]>()
      .notNull()
      .default([]),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("jobs_campaign_id_uidx").on(table.campaignId)]
);

export type BatchStage = "clean" | "company_fit" | "title_fit" | "finalise";
export type BatchStatus = "pending" | "in_progress" | "done";

export const jobBatches = pgTable(
  "job_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    stage: text("stage").$type<BatchStage>().notNull(),
    batchNumber: integer("batch_number").notNull(),
    status: text("status").$type<BatchStatus>().notNull().default("pending"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("job_batches_uidx").on(
      table.campaignId,
      table.stage,
      table.batchNumber
    ),
    index("job_batches_claim_idx").on(
      table.campaignId,
      table.stage,
      table.status,
      table.batchNumber
    ),
  ]
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    rowIndex: integer("row_index").notNull(),
    batchNumber: integer("batch_number").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    fullName: text("full_name"),
    cleanedFirstName: text("cleaned_first_name"),
    cleanedFullName: text("cleaned_full_name"),
    title: text("title"),
    seniority: text("seniority"),
    department: text("department"),
    email: text("email"),
    normalizedEmail: text("normalized_email"),
    companyName: text("company_name"),
    cleanedCompanyName: text("cleaned_company_name"),
    companyDomain: text("company_domain"),
    companyWebsite: text("company_website"),
    companyIndustry: text("company_industry"),
    companyIndustryTags: text("company_industry_tags"),
    companyEmployeeCount: text("company_employee_count"),
    companySize: text("company_size"),
    companyDescription: text("company_description"),
    companyProducts: text("company_products"),
    companyLocation: text("company_location"),
    companyCountry: text("company_country"),
    linkedin: text("linkedin"),
    preprocessStatus: text("preprocess_status")
      .$type<PreprocessStatus>()
      .notNull()
      .default("pending"),
    companyFit: text("company_fit").$type<FitResult>(),
    titleFit: text("title_fit").$type<FitResult>(),
    postFitStatus: text("post_fit_status").$type<PostFitStatus>(),
    finalStatus: text("final_status")
      .$type<FinalLeadStatus>()
      .notNull()
      .default("pending"),
    dropReason: text("drop_reason"),
  },
  (table) => [
    index("leads_campaign_id_idx").on(table.campaignId),
    index("leads_email_idx").on(table.email),
    index("leads_campaign_email_idx").on(table.campaignId, table.normalizedEmail),
    index("leads_campaign_batch_idx").on(table.campaignId, table.batchNumber),
    index("leads_campaign_final_idx").on(table.campaignId, table.finalStatus),
    index("leads_campaign_row_idx").on(table.campaignId, table.rowIndex),
    index("leads_campaign_final_row_idx").on(
      table.campaignId,
      table.finalStatus,
      table.rowIndex
    ),
  ]
);

export const companyFitCache = pgTable(
  "company_fit_cache",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    companyKey: text("company_key").notNull(),
    promptHash: text("prompt_hash").notNull(),
    result: text("result").$type<FitResult>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("company_fit_cache_uidx").on(
      table.campaignId,
      table.companyKey,
      table.promptHash
    ),
  ]
);

export const titleFitCache = pgTable(
  "title_fit_cache",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    titleKey: text("title_key").notNull(),
    promptHash: text("prompt_hash").notNull(),
    result: text("result").$type<FitResult>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("title_fit_cache_uidx").on(
      table.campaignId,
      table.titleKey,
      table.promptHash
    ),
  ]
);

export const settings = pgTable("settings", {
  id: text("id").primaryKey().default("default"),
  llmModel: text("llm_model").notNull(),
  batchSize: integer("batch_size").notNull().default(500),
  personalEmailDomains: jsonb("personal_email_domains")
    .$type<string[]>()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
