CREATE TYPE "public"."fx_method" AS ENUM('manual', 'service');--> statement-breakpoint
CREATE TYPE "public"."pricing_mode" AS ENUM('FX_BASED', 'BULK_COST', 'FIXED_IRR', 'CUSTOM_FORMULA');--> statement-breakpoint
CREATE TYPE "public"."fx_rate_status" AS ENUM('pending_approval', 'scheduled', 'published', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."pricing_rule_status" AS ENUM('active', 'pending_approval', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."sku_price_status" AS ENUM('ok', 'blocked');--> statement-breakpoint
CREATE TABLE "fx_rate_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"rate_irr" numeric(20, 4) NOT NULL,
	"reason" text NOT NULL,
	"source" text,
	"rollback_of" uuid,
	"status" "fx_rate_status" NOT NULL,
	"effective_at" timestamp with time zone,
	"proposed_by" uuid NOT NULL,
	"approved_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"published_at" timestamp with time zone,
	"publication_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rate_versions_positive" CHECK ("fx_rate_versions"."rate_irr" > 0)
);
--> statement-breakpoint
CREATE TABLE "fx_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"method" "fx_method" DEFAULT 'manual' NOT NULL,
	"stale_after_hours" integer DEFAULT 24 NOT NULL,
	"pause_when_stale" boolean DEFAULT false NOT NULL,
	"approval_threshold_bp" integer DEFAULT 1000 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_series_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "price_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"fx_rate_version_id" uuid,
	"rule_id" uuid,
	"reason" text,
	"changed_count" integer DEFAULT 0 NOT NULL,
	"unchanged_count" integer DEFAULT 0 NOT NULL,
	"blocked_count" integer DEFAULT 0 NOT NULL,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "price_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"currency" text DEFAULT 'IRR' NOT NULL,
	"lines" jsonb NOT NULL,
	"subtotal_irr" bigint NOT NULL,
	"fees_irr" bigint NOT NULL,
	"tax_irr" bigint NOT NULL,
	"total_irr" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"previous_quote_id" uuid,
	"requires_confirmation" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone,
	"signature" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid,
	"package_id" uuid,
	"version" integer NOT NULL,
	"mode" "pricing_mode" NOT NULL,
	"fx_series_id" uuid,
	"params" jsonb NOT NULL,
	"reason" text NOT NULL,
	"expires_at" timestamp with time zone,
	"status" "pricing_rule_status" DEFAULT 'active' NOT NULL,
	"approved_by" uuid,
	"decided_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pricing_rules_scope" CHECK (("pricing_rules"."game_id" is null) <> ("pricing_rules"."package_id" is null))
);
--> statement-breakpoint
CREATE TABLE "sku_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"publication_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"rule_id" uuid,
	"fx_rate_version_id" uuid,
	"status" "sku_price_status" NOT NULL,
	"price_irr" bigint,
	"previous_irr" bigint,
	"error" text,
	"margin_bp" integer,
	"inputs" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sku_prices_price_nonneg" CHECK ("sku_prices"."price_irr" is null or "sku_prices"."price_irr" > 0)
);
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "sku_price_id" uuid;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "fx_series_id" uuid;--> statement-breakpoint
ALTER TABLE "fx_rate_versions" ADD CONSTRAINT "fx_rate_versions_series_id_fx_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."fx_series"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_quotes" ADD CONSTRAINT "price_quotes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_fx_series_id_fx_series_id_fk" FOREIGN KEY ("fx_series_id") REFERENCES "public"."fx_series"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sku_prices" ADD CONSTRAINT "sku_prices_publication_id_price_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."price_publications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sku_prices" ADD CONSTRAINT "sku_prices_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fx_rate_versions_series_version_uq" ON "fx_rate_versions" USING btree ("series_id","version");--> statement-breakpoint
CREATE INDEX "fx_rate_versions_published_idx" ON "fx_rate_versions" USING btree ("series_id","published_at");--> statement-breakpoint
CREATE INDEX "price_quotes_user_idx" ON "price_quotes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "pricing_rules_package_idx" ON "pricing_rules" USING btree ("package_id","version");--> statement-breakpoint
CREATE INDEX "pricing_rules_game_idx" ON "pricing_rules" USING btree ("game_id","version");--> statement-breakpoint
CREATE INDEX "sku_prices_package_idx" ON "sku_prices" USING btree ("package_id","created_at");--> statement-breakpoint
-- Pricing versions are immutable (PRD §6.5): only the listed status columns may change; rows are never deleted.
CREATE FUNCTION bixy_guard_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
  END IF;
  -- TG_ARGV is NULL without arguments; jsonb - NULL would hide every change.
  IF (to_jsonb(NEW) - coalesce(TG_ARGV, '{}'::text[])) IS DISTINCT FROM (to_jsonb(OLD) - coalesce(TG_ARGV, '{}'::text[])) THEN
    RAISE EXCEPTION '% rows are immutable (only % may change)', TG_TABLE_NAME, TG_ARGV;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER fx_rate_versions_immutable BEFORE UPDATE OR DELETE ON "fx_rate_versions"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'approved_by', 'decided_at', 'decision_note', 'published_at', 'publication_id');--> statement-breakpoint
CREATE TRIGGER pricing_rules_immutable BEFORE UPDATE OR DELETE ON "pricing_rules"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'approved_by', 'decided_at');--> statement-breakpoint
CREATE TRIGGER sku_prices_immutable BEFORE UPDATE OR DELETE ON "sku_prices"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER price_quotes_immutable BEFORE UPDATE OR DELETE ON "price_quotes"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('confirmed_at');--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "fx_series", "fx_rate_versions", "pricing_rules", "price_publications", "sku_prices", "price_quotes" TO bixy_app;--> statement-breakpoint
REVOKE DELETE ON "fx_series", "fx_rate_versions", "pricing_rules", "price_publications", "sku_prices", "price_quotes" FROM bixy_app;--> statement-breakpoint
-- BIXY-02 fixed prices become FIXED_IRR rules with a first publication, so every price has a history row.
WITH r AS (
  INSERT INTO "pricing_rules" ("package_id", "version", "mode", "params", "reason", "status")
  SELECT "id", 1, 'FIXED_IRR', jsonb_build_object('priceIrr', "price_irr"::text), 'migrated BIXY-02 fixed price', 'active'
  FROM "packages" WHERE "price_mode" = 'fixed' AND "price_irr" IS NOT NULL
  RETURNING "id", "package_id", "params"
), pub AS (
  INSERT INTO "price_publications" ("kind", "status", "reason", "changed_count", "finished_at")
  SELECT 'migration', 'done', 'BIXY-03 migration of fixed prices', (SELECT count(*) FROM r), now() WHERE EXISTS (SELECT 1 FROM r)
  RETURNING "id"
), sp AS (
  INSERT INTO "sku_prices" ("publication_id", "package_id", "rule_id", "status", "price_irr", "previous_irr", "inputs")
  SELECT pub."id", r."package_id", r."id", 'ok', (r."params"->>'priceIrr')::bigint, (r."params"->>'priceIrr')::bigint, '{"migrated":true}'::jsonb FROM r, pub
  RETURNING "id", "package_id"
)
UPDATE "packages" p SET "sku_price_id" = sp."id" FROM sp WHERE p."id" = sp."package_id";
