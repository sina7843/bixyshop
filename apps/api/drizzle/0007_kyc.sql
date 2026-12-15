CREATE TABLE "kyc_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"quote_id" uuid,
	"rule_set_id" uuid,
	"rule_set_version" integer NOT NULL,
	"outcome" text NOT NULL,
	"current_level" smallint NOT NULL,
	"required_level" smallint NOT NULL,
	"decision" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"rule_key" text,
	"reason" text NOT NULL,
	"granted_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid
);
--> statement-breakpoint
CREATE TABLE "kyc_exposures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"evaluation_id" uuid NOT NULL,
	"amount_irr" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "kyc_exposures_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "kyc_exposures_amount" CHECK ("kyc_exposures"."amount_irr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "kyc_identity_vault" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"national_code_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"level" smallint DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	"provider_ref" text,
	"national_code_hash" text,
	"national_code_last4" text,
	"verified_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kyc_profiles_level" CHECK ("kyc_profiles"."level" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "kyc_provider_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"request_id" uuid,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"level" smallint NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"provider" text,
	"provider_result" text,
	"provider_ref" text,
	"national_code_hash" text,
	"national_code_last4" text,
	"consent_version" text NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"evaluation_id" uuid,
	"note" text,
	"reason_id" text,
	"message" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"appeal_of" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_review_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"reason_id" text,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_rule_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"levels" jsonb NOT NULL,
	"limits" jsonb NOT NULL,
	"outage" text NOT NULL,
	"note" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kyc_rule_sets_version_unique" UNIQUE("version")
);
--> statement-breakpoint
CREATE TABLE "kyc_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_set_id" uuid NOT NULL,
	"key" text NOT NULL,
	"origin" text NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean NOT NULL,
	"priority" integer NOT NULL,
	"scope" jsonb NOT NULL,
	"effective_from" timestamp with time zone,
	"effective_to" timestamp with time zone,
	"operator" text NOT NULL,
	"conditions" jsonb NOT NULL,
	"required_level" smallint NOT NULL,
	"action" text NOT NULL,
	"mandatory" boolean NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"note" text NOT NULL,
	"raised_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution_note" text
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "kyc_high_risk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "kyc_always_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "kyc_min_level" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "kyc_high_risk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "kyc_evaluations" ADD CONSTRAINT "kyc_evaluations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_exceptions" ADD CONSTRAINT "kyc_exceptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_exposures" ADD CONSTRAINT "kyc_exposures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_identity_vault" ADD CONSTRAINT "kyc_identity_vault_request_id_kyc_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."kyc_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_profiles" ADD CONSTRAINT "kyc_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_requests" ADD CONSTRAINT "kyc_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_review_decisions" ADD CONSTRAINT "kyc_review_decisions_request_id_kyc_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."kyc_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_rules" ADD CONSTRAINT "kyc_rules_rule_set_id_kyc_rule_sets_id_fk" FOREIGN KEY ("rule_set_id") REFERENCES "public"."kyc_rule_sets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_flags" ADD CONSTRAINT "risk_flags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kyc_evaluations_user_idx" ON "kyc_evaluations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "kyc_evaluations_quote_idx" ON "kyc_evaluations" USING btree ("quote_id");--> statement-breakpoint
CREATE INDEX "kyc_exceptions_user_idx" ON "kyc_exceptions" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE INDEX "kyc_exposures_user_idx" ON "kyc_exposures" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "kyc_profiles_code_hash_idx" ON "kyc_profiles" USING btree ("national_code_hash");--> statement-breakpoint
CREATE INDEX "kyc_requests_user_idx" ON "kyc_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "kyc_requests_status_idx" ON "kyc_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_requests_provider_ref_uq" ON "kyc_requests" USING btree ("provider_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_requests_appeal_uq" ON "kyc_requests" USING btree ("appeal_of");--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_requests_open_uq" ON "kyc_requests" USING btree ("user_id") WHERE "kyc_requests"."status" in ('provider_pending', 'manual_review');--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_rules_set_key_uq" ON "kyc_rules" USING btree ("rule_set_id","key");--> statement-breakpoint
CREATE INDEX "risk_flags_user_idx" ON "risk_flags" USING btree ("user_id","resolved_at");--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_kyc_min_level" CHECK ("packages"."kyc_min_level" between 0 and 3);--> statement-breakpoint
-- BIXY-04: policy versions, their rules, gate decisions and reviewer decisions are history: never changed or deleted.
CREATE TRIGGER kyc_rule_sets_immutable BEFORE UPDATE OR DELETE ON "kyc_rule_sets"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER kyc_rules_immutable BEFORE UPDATE OR DELETE ON "kyc_rules"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER kyc_evaluations_immutable BEFORE UPDATE OR DELETE ON "kyc_evaluations"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER kyc_review_decisions_immutable BEFORE UPDATE OR DELETE ON "kyc_review_decisions"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
-- Only the closing columns move: an exposure is voided, a flag resolved, an exception revoked.
CREATE TRIGGER kyc_exposures_immutable BEFORE UPDATE OR DELETE ON "kyc_exposures"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('voided_at');--> statement-breakpoint
CREATE TRIGGER risk_flags_immutable BEFORE UPDATE OR DELETE ON "risk_flags"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('resolved_at', 'resolved_by', 'resolution_note');--> statement-breakpoint
CREATE TRIGGER kyc_exceptions_immutable BEFORE UPDATE OR DELETE ON "kyc_exceptions"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('revoked_at', 'revoked_by');--> statement-breakpoint
CREATE TRIGGER kyc_provider_events_immutable BEFORE UPDATE OR DELETE ON "kyc_provider_events"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
-- bixy_app: no DELETE except on the identity vault (the encrypted national code is deleted at the decision).
GRANT SELECT, INSERT, UPDATE ON "kyc_rule_sets", "kyc_rules", "kyc_profiles", "kyc_requests", "kyc_review_decisions", "kyc_evaluations", "kyc_exposures", "risk_flags", "kyc_exceptions", "kyc_provider_events" TO bixy_app;--> statement-breakpoint
REVOKE DELETE ON "kyc_rule_sets", "kyc_rules", "kyc_profiles", "kyc_requests", "kyc_review_decisions", "kyc_evaluations", "kyc_exposures", "risk_flags", "kyc_exceptions", "kyc_provider_events" FROM bixy_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "kyc_identity_vault" TO bixy_app;--> statement-breakpoint
REVOKE UPDATE ON "kyc_identity_vault" FROM bixy_app;
