CREATE TYPE "public"."order_line_status" AS ENUM('awaiting_payment', 'queued', 'in_progress', 'delivered', 'failed', 'refund_pending', 'refunded', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('DRAFT', 'QUOTED', 'KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING', 'PAID', 'FULFILLMENT_PENDING', 'FULFILLING', 'DELIVERED', 'COMPLETED', 'PAYMENT_FAILED', 'QUOTE_EXPIRED', 'CANCELLED', 'FULFILLMENT_FAILED', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('created', 'pending', 'unknown', 'paid', 'failed', 'expired');--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cart_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_lines_qty" CHECK ("cart_lines"."quantity" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"unit_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"evidence" jsonb NOT NULL,
	"delivered_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disclosed_at" timestamp with time zone,
	CONSTRAINT "deliveries_line_id_unique" UNIQUE("line_id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	"sms_sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"line_id" uuid,
	"kind" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"actor_user_id" uuid,
	"note" text,
	"customer_visible" boolean DEFAULT true NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"package_id" uuid NOT NULL,
	"game_name" text NOT NULL,
	"label" text NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_irr" bigint NOT NULL,
	"line_total_irr" bigint NOT NULL,
	"sku_price_id" uuid NOT NULL,
	"publication_id" uuid NOT NULL,
	"rule_id" uuid,
	"fx_rate_version_id" uuid,
	"fields" jsonb NOT NULL,
	"cart_line_id" uuid,
	"hold_id" uuid,
	"status" "order_line_status" DEFAULT 'awaiting_payment' NOT NULL,
	"assignee_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"eta_at" timestamp with time zone,
	"alerted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_lines_amounts" CHECK ("order_lines"."quantity" between 1 and 10 and "order_lines"."unit_price_irr" > 0 and "order_lines"."line_total_irr" = "order_lines"."unit_price_irr" * "order_lines"."quantity")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "orders_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1),
	"user_id" uuid NOT NULL,
	"status" "order_status" NOT NULL,
	"quote_id" uuid NOT NULL,
	"kyc_evaluation_id" uuid NOT NULL,
	"required_level" smallint NOT NULL,
	"currency" text DEFAULT 'IRR' NOT NULL,
	"subtotal_irr" bigint NOT NULL,
	"fees_irr" bigint NOT NULL,
	"tax_irr" bigint NOT NULL,
	"total_irr" bigint NOT NULL,
	"quote_snapshot" jsonb NOT NULL,
	"hold_reason" text,
	"expires_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "orders_amounts" CHECK ("orders"."total_irr" >= 0 and "orders"."total_irr" = "orders"."subtotal_irr" + "orders"."fees_irr" + "orders"."tax_irr")
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid,
	"provider" text NOT NULL,
	"event_id" text,
	"kind" text NOT NULL,
	"result" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"status" "payment_status" DEFAULT 'created' NOT NULL,
	"amount_irr" bigint NOT NULL,
	"currency" text DEFAULT 'IRR' NOT NULL,
	"merchant_ref" text NOT NULL,
	"authority" text,
	"provider_txn_id" text,
	"fee_irr" bigint,
	"failure_reason" text,
	"correlation_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_merchant_ref_unique" UNIQUE("merchant_ref"),
	CONSTRAINT "payments_authority_unique" UNIQUE("authority"),
	CONSTRAINT "payments_provider_txn_id_unique" UNIQUE("provider_txn_id"),
	CONSTRAINT "payments_amount" CHECK ("payments"."amount_irr" > 0)
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"line_id" uuid,
	"payment_id" uuid,
	"amount_irr" bigint NOT NULL,
	"method" text DEFAULT 'wallet' NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"previous_line_status" text,
	"requested_by" uuid,
	"decided_by" uuid,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "refunds_amount" CHECK ("refunds"."amount_irr" > 0)
);
--> statement-breakpoint
CREATE TABLE "wallet_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'done' NOT NULL,
	"amount_irr" bigint NOT NULL,
	"balance_after_irr" bigint NOT NULL,
	"refund_id" uuid,
	"order_id" uuid,
	"reason" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_transactions_refund_id_unique" UNIQUE("refund_id"),
	CONSTRAINT "wallet_tx_balance" CHECK ("wallet_transactions"."balance_after_irr" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_line_id_order_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."order_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_id_price_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."price_quotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cart_lines_user_idx" ON "cart_lines" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_sms_idx" ON "notifications" USING btree ("sms_sent_at");--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "order_lines_no_uq" ON "order_lines" USING btree ("order_id","line_no");--> statement-breakpoint
CREATE INDEX "order_lines_status_idx" ON "order_lines" USING btree ("status");--> statement-breakpoint
CREATE INDEX "orders_user_idx" ON "orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_open_unpaid_uq" ON "orders" USING btree ("user_id") WHERE "orders"."status" in ('KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING', 'PAYMENT_FAILED');--> statement-breakpoint
CREATE UNIQUE INDEX "payment_events_event_uq" ON "payment_events" USING btree ("provider","event_id");--> statement-breakpoint
CREATE INDEX "payment_events_payment_idx" ON "payment_events" USING btree ("payment_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_order_idx" ON "payments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payments_status_idx" ON "payments" USING btree ("status","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_live_uq" ON "payments" USING btree ("order_id") WHERE "payments"."status" in ('created', 'pending', 'unknown');--> statement-breakpoint
CREATE INDEX "refunds_status_idx" ON "refunds" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "refunds_line_open_uq" ON "refunds" USING btree ("line_id") WHERE "refunds"."status" in ('requested', 'approved') and "refunds"."line_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "refunds_payment_open_uq" ON "refunds" USING btree ("payment_id") WHERE "refunds"."status" in ('requested', 'approved') and "refunds"."payment_id" is not null;--> statement-breakpoint
CREATE INDEX "wallet_tx_user_idx" ON "wallet_transactions" USING btree ("user_id","created_at");--> statement-breakpoint
-- BIXY-05: history rows are never changed or deleted; payments, deliveries and refunds only move their status columns.
CREATE TRIGGER order_events_immutable BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER payment_events_immutable BEFORE UPDATE OR DELETE ON "payment_events"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER wallet_transactions_immutable BEFORE UPDATE OR DELETE ON "wallet_transactions"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
-- Agreed prices never change after the order exists (PRD §3.3): only state columns move.
CREATE TRIGGER orders_immutable BEFORE UPDATE OR DELETE ON "orders"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'kyc_evaluation_id', 'required_level', 'hold_reason', 'expires_at', 'paid_at', 'updated_at');--> statement-breakpoint
CREATE TRIGGER order_lines_immutable BEFORE UPDATE OR DELETE ON "order_lines"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'hold_id', 'assignee_id', 'attempts', 'last_error', 'eta_at', 'alerted_at', 'updated_at');--> statement-breakpoint
CREATE TRIGGER payments_immutable BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'authority', 'provider_txn_id', 'fee_irr', 'failure_reason', 'verified_at', 'updated_at');--> statement-breakpoint
CREATE TRIGGER deliveries_immutable BEFORE UPDATE OR DELETE ON "deliveries"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('disclosed_at');--> statement-breakpoint
CREATE TRIGGER refunds_immutable BEFORE UPDATE OR DELETE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'decided_by', 'decision_note', 'decided_at');--> statement-breakpoint
-- bixy_app: DELETE only on the cart (rows leave the cart when their order is paid or the customer removes them).
GRANT SELECT, INSERT, UPDATE ON "orders", "order_lines", "order_events", "payments", "payment_events", "deliveries", "refunds", "wallet_transactions", "notifications", "app_settings" TO bixy_app;--> statement-breakpoint
REVOKE DELETE ON "orders", "order_lines", "order_events", "payments", "payment_events", "deliveries", "refunds", "wallet_transactions", "notifications", "app_settings" FROM bixy_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "cart_lines" TO bixy_app;
