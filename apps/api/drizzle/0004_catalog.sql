CREATE TYPE "public"."order_field_type" AS ENUM('text', 'number', 'choice');--> statement-breakpoint
CREATE TYPE "public"."fulfillment_type" AS ENUM('code', 'player_topup', 'manual');--> statement-breakpoint
CREATE TYPE "public"."game_status" AS ENUM('draft', 'published', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."inventory_hold_status" AS ENUM('held', 'released', 'consumed');--> statement-breakpoint
CREATE TYPE "public"."package_tag" AS ENUM('none', 'bestseller', 'new');--> statement-breakpoint
CREATE TYPE "public"."price_mode" AS ENUM('fixed', 'usd');--> statement-breakpoint
CREATE TYPE "public"."procurement_currency" AS ENUM('USD', 'IRR');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('pending', 'approved', 'rejected', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."supplier_kind" AS ENUM('publisher', 'distributor', 'reseller');--> statement-breakpoint
CREATE TYPE "public"."supplier_status" AS ENUM('active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."inventory_unit_status" AS ENUM('available', 'reserved', 'delivered', 'void');--> statement-breakpoint
CREATE TABLE "categories" (
	"slug" text PRIMARY KEY NOT NULL,
	"title_fa" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_fa" text NOT NULL,
	"name_en" text NOT NULL,
	"publisher" text,
	"unit_name" text NOT NULL,
	"categories" text[] DEFAULT '{}'::text[] NOT NULL,
	"platforms" text[] NOT NULL,
	"regions" text[] NOT NULL,
	"delivery_note" text,
	"about" text,
	"image" text,
	"artwork_permission_ref" text,
	"status" "game_status" DEFAULT 'draft' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"search_text" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "games_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "inventory_holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hold_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" "inventory_hold_status" DEFAULT 'held' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_holds_qty" CHECK ("inventory_holds"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"code_enc" text NOT NULL,
	"code_hash" text NOT NULL,
	"status" "inventory_unit_status" DEFAULT 'available' NOT NULL,
	"hold_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" "order_field_type" NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"help" text,
	"min_length" integer,
	"max_length" integer,
	"options" text[] DEFAULT '{}'::text[] NOT NULL,
	"package_ids" uuid[],
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"label" text NOT NULL,
	"unit_name" text,
	"platform" text NOT NULL,
	"region" text NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"eta_minutes" integer NOT NULL,
	"region_locked" boolean DEFAULT true NOT NULL,
	"restrictions" text,
	"price_mode" "price_mode" DEFAULT 'fixed' NOT NULL,
	"price_irr" bigint,
	"usd_cents" bigint,
	"dollar_name" text,
	"profit_percent_bp" integer,
	"profit_fixed_irr" bigint,
	"tag" "package_tag" DEFAULT 'none' NOT NULL,
	"note" text,
	"available" boolean DEFAULT true NOT NULL,
	"listed" boolean DEFAULT false NOT NULL,
	"low_stock_threshold" integer DEFAULT 5 NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "packages_price_nonneg" CHECK ("packages"."price_irr" is null or "packages"."price_irr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "publisher_policy_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"publisher_terms_ref" text NOT NULL,
	"evidence_ref" text NOT NULL,
	"supply_path" text NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"regions" text[] NOT NULL,
	"platforms" text[] NOT NULL,
	"psp_category_accepted" boolean NOT NULL,
	"psp_ref" text,
	"restrictions" text,
	"review_due_at" timestamp with time zone NOT NULL,
	"status" "review_status" DEFAULT 'pending' NOT NULL,
	"submitted_by" uuid NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text
);
--> statement-breakpoint
CREATE TABLE "supplier_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"currency" "procurement_currency" NOT NULL,
	"amount_paid_minor" bigint NOT NULL,
	"fees_minor" bigint DEFAULT 0 NOT NULL,
	"units_received" integer NOT NULL,
	"units_available" integer NOT NULL,
	"units_reserved" integer DEFAULT 0 NOT NULL,
	"usd_irr_rate" numeric(14, 4),
	"invoice_ref" text NOT NULL,
	"region" text NOT NULL,
	"purchased_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_batches_amounts" CHECK ("supplier_batches"."amount_paid_minor" >= 0 and "supplier_batches"."fees_minor" >= 0 and "supplier_batches"."units_received" > 0),
	CONSTRAINT "supplier_batches_counts" CHECK ("supplier_batches"."units_available" >= 0 and "supplier_batches"."units_reserved" >= 0 and "supplier_batches"."units_available" + "supplier_batches"."units_reserved" <= "supplier_batches"."units_received")
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" "supplier_kind" NOT NULL,
	"contact_ref" text,
	"provenance" text NOT NULL,
	"status" "supplier_status" DEFAULT 'active' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holds" ADD CONSTRAINT "inventory_holds_batch_id_supplier_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."supplier_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_units" ADD CONSTRAINT "inventory_units_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_units" ADD CONSTRAINT "inventory_units_batch_id_supplier_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."supplier_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_fields" ADD CONSTRAINT "order_fields_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publisher_policy_reviews" ADD CONSTRAINT "publisher_policy_reviews_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publisher_policy_reviews" ADD CONSTRAINT "publisher_policy_reviews_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_batches" ADD CONSTRAINT "supplier_batches_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_batches" ADD CONSTRAINT "supplier_batches_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_status_idx" ON "games" USING btree ("status");--> statement-breakpoint
CREATE INDEX "inventory_holds_hold_idx" ON "inventory_holds" USING btree ("hold_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_units_code_uq" ON "inventory_units" USING btree ("package_id","code_hash");--> statement-breakpoint
CREATE INDEX "inventory_units_pkg_status_idx" ON "inventory_units" USING btree ("package_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "order_fields_game_key_uq" ON "order_fields" USING btree ("game_id","key");--> statement-breakpoint
CREATE INDEX "packages_game_idx" ON "packages" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "policy_reviews_package_idx" ON "publisher_policy_reviews" USING btree ("package_id","status");--> statement-breakpoint
CREATE INDEX "supplier_batches_package_idx" ON "supplier_batches" USING btree ("package_id","purchased_at");--> statement-breakpoint
-- Same grants as the default privileges of 0003 give, spelled out (the api role bixy_app; no TRUNCATE).
GRANT SELECT, INSERT, UPDATE, DELETE ON "categories", "games", "packages", "order_fields", "suppliers", "publisher_policy_reviews", "supplier_batches", "inventory_units", "inventory_holds" TO bixy_app;--> statement-breakpoint
-- Compliance reviews are evidence: the api may add and decide them, never delete them.
REVOKE DELETE ON "publisher_policy_reviews" FROM bixy_app;--> statement-breakpoint
-- Reference categories (slugs used by the store URLs ?category=…).
INSERT INTO "categories" ("slug", "title_fa", "sort") VALUES ('mobile-games', 'بازی موبایل', 1), ('pc-games', 'بازی کامپیوتر', 2), ('gift-cards', 'گیفت‌کارت', 3), ('game-currency', 'ارز بازی', 4);