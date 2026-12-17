CREATE TABLE "ops_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedupe_key" text NOT NULL,
	"kind" text NOT NULL,
	"severity" text DEFAULT 'warn' NOT NULL,
	"permission" text NOT NULL,
	"text" text NOT NULL,
	"subject_type" text,
	"subject_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	CONSTRAINT "ops_alerts_dedupe_key_unique" UNIQUE("dedupe_key"),
	CONSTRAINT "ops_alerts_severity" CHECK ("ops_alerts"."severity" in ('info', 'warn', 'critical'))
);
--> statement-breakpoint
CREATE TABLE "vendor_onboarding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'candidate' NOT NULL,
	"contract_ref" text,
	"evidence_ref" text,
	"iran_e2e_tested_at" timestamp with time zone,
	"note" text,
	"proposed_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_onboarding_status" CHECK ("vendor_onboarding"."status" in ('candidate', 'evaluating', 'approved', 'rejected')),
	CONSTRAINT "vendor_onboarding_approved" CHECK ("vendor_onboarding"."status" <> 'approved' or ("vendor_onboarding"."approved_by" is not null and "vendor_onboarding"."approved_by" <> "vendor_onboarding"."proposed_by" and "vendor_onboarding"."contract_ref" is not null and "vendor_onboarding"."evidence_ref" is not null))
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "sms_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "sms_next_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "sms_dead_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "sms_error" text;--> statement-breakpoint
CREATE INDEX "ops_alerts_open_idx" ON "ops_alerts" USING btree ("acknowledged_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_onboarding_kind_name_uq" ON "vendor_onboarding" USING btree ("kind","name");--> statement-breakpoint
-- BIXY-07: the app reads and writes alerts and the vendor matrix; it never deletes them.
GRANT SELECT, INSERT, UPDATE ON "ops_alerts", "vendor_onboarding" TO bixy_app;--> statement-breakpoint
REVOKE DELETE ON "ops_alerts", "vendor_onboarding" FROM bixy_app;
