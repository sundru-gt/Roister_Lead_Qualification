CREATE TABLE "job_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"batch_number" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"locked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "job_batches" ADD CONSTRAINT "job_batches_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_batches_uidx" ON "job_batches" USING btree ("campaign_id","stage","batch_number");--> statement-breakpoint
CREATE INDEX "job_batches_claim_idx" ON "job_batches" USING btree ("campaign_id","stage","status","batch_number");