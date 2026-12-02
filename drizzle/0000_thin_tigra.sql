CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"csv_filename" text NOT NULL,
	"icp_filename" text NOT NULL,
	"icp_text" text NOT NULL,
	"company_fit_prompt" text,
	"title_fit_prompt" text,
	"total_imported" integer DEFAULT 0 NOT NULL,
	"parse_error_count" integer DEFAULT 0 NOT NULL,
	"blank_email_count" integer DEFAULT 0 NOT NULL,
	"malformed_email_count" integer DEFAULT 0 NOT NULL,
	"duplicate_email_count" integer DEFAULT 0 NOT NULL,
	"remaining_after_preprocess" integer DEFAULT 0 NOT NULL,
	"companies_scored" integer DEFAULT 0 NOT NULL,
	"company_fit_count" integer DEFAULT 0 NOT NULL,
	"company_no_fit_count" integer DEFAULT 0 NOT NULL,
	"titles_scored" integer DEFAULT 0 NOT NULL,
	"title_fit_count" integer DEFAULT 0 NOT NULL,
	"title_no_fit_count" integer DEFAULT 0 NOT NULL,
	"personal_email_dropped_count" integer DEFAULT 0 NOT NULL,
	"domain_mismatch_dropped_count" integer DEFAULT 0 NOT NULL,
	"final_qualified_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_fit_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"company_key" text NOT NULL,
	"prompt_hash" text NOT NULL,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"current_stage" text DEFAULT 'import' NOT NULL,
	"last_completed_batch" integer DEFAULT 0 NOT NULL,
	"total_batches" integer DEFAULT 0 NOT NULL,
	"batch_size" integer DEFAULT 500 NOT NULL,
	"resumed_from_batch" integer,
	"was_resumed" boolean DEFAULT false NOT NULL,
	"error_message" text,
	"import_errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"row_index" integer NOT NULL,
	"batch_number" integer NOT NULL,
	"first_name" text,
	"last_name" text,
	"full_name" text,
	"cleaned_first_name" text,
	"cleaned_full_name" text,
	"title" text,
	"seniority" text,
	"department" text,
	"email" text,
	"normalized_email" text,
	"company_name" text,
	"cleaned_company_name" text,
	"company_domain" text,
	"company_website" text,
	"company_industry" text,
	"company_industry_tags" text,
	"company_employee_count" text,
	"company_size" text,
	"company_description" text,
	"company_products" text,
	"company_location" text,
	"company_country" text,
	"linkedin" text,
	"preprocess_status" text DEFAULT 'pending' NOT NULL,
	"company_fit" text,
	"title_fit" text,
	"post_fit_status" text,
	"final_status" text DEFAULT 'pending' NOT NULL,
	"drop_reason" text
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"llm_model" text NOT NULL,
	"batch_size" integer DEFAULT 500 NOT NULL,
	"personal_email_domains" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "title_fit_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"title_key" text NOT NULL,
	"prompt_hash" text NOT NULL,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_fit_cache" ADD CONSTRAINT "company_fit_cache_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "title_fit_cache" ADD CONSTRAINT "title_fit_cache_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_fit_cache_uidx" ON "company_fit_cache" USING btree ("campaign_id","company_key","prompt_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_campaign_id_uidx" ON "jobs" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "leads_campaign_id_idx" ON "leads" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "leads_email_idx" ON "leads" USING btree ("email");--> statement-breakpoint
CREATE INDEX "leads_campaign_email_idx" ON "leads" USING btree ("campaign_id","normalized_email");--> statement-breakpoint
CREATE INDEX "leads_campaign_batch_idx" ON "leads" USING btree ("campaign_id","batch_number");--> statement-breakpoint
CREATE INDEX "leads_campaign_final_idx" ON "leads" USING btree ("campaign_id","final_status");--> statement-breakpoint
CREATE UNIQUE INDEX "title_fit_cache_uidx" ON "title_fit_cache" USING btree ("campaign_id","title_key","prompt_hash");