CREATE TYPE "public"."ticket_priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('OPEN', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_STAFF', 'ESCALATED', 'RESOLVED', 'CLOSED');--> statement-breakpoint
CREATE TABLE "canned_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "chat_provider_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"conversation_id" text NOT NULL,
	"ticket_id" uuid NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedupe_key" text NOT NULL,
	"kind" text NOT NULL,
	"ticket_id" uuid,
	"order_id" uuid,
	"notified" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	CONSTRAINT "support_alerts_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "support_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"uploaded_by" uuid,
	"file_name" text NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"scan_status" text DEFAULT 'pending' NOT NULL,
	"data_b64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author" text NOT NULL,
	"author_user_id" uuid,
	"author_name" text,
	"internal" boolean DEFAULT false NOT NULL,
	"body" text NOT NULL,
	"attachment_id" uuid,
	"source" text DEFAULT 'web' NOT NULL,
	"provider_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_messages_author" CHECK ("support_messages"."author" in ('customer', 'staff', 'system'))
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "support_tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 5001 CACHE 1),
	"user_id" uuid,
	"guest_contact" text,
	"guest_name" text,
	"channel" text NOT NULL,
	"category" text NOT NULL,
	"subject" text NOT NULL,
	"status" "ticket_status" DEFAULT 'OPEN' NOT NULL,
	"priority" "ticket_priority" DEFAULT 'normal' NOT NULL,
	"order_id" uuid,
	"row_no" integer,
	"payment_id" uuid,
	"incident_event_id" uuid,
	"assignee_id" uuid,
	"first_response_due_at" timestamp with time zone,
	"resolution_due_at" timestamp with time zone,
	"first_responded_at" timestamp with time zone,
	"escalated_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"last_customer_at" timestamp with time zone,
	"last_staff_at" timestamp with time zone,
	"customer_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_tickets_number_unique" UNIQUE("number"),
	CONSTRAINT "support_tickets_owner" CHECK ("support_tickets"."user_id" is not null or "support_tickets"."guest_contact" is not null or "support_tickets"."channel" = 'chat'),
	CONSTRAINT "support_tickets_row" CHECK ("support_tickets"."row_no" is null or ("support_tickets"."order_id" is not null and "support_tickets"."row_no" >= 1))
);
--> statement-breakpoint
ALTER TABLE "chat_provider_links" ADD CONSTRAINT "chat_provider_links_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_provider_links_uq" ON "chat_provider_links" USING btree ("provider","conversation_id");--> statement-breakpoint
CREATE INDEX "support_alerts_open_idx" ON "support_alerts" USING btree ("acknowledged_at","created_at");--> statement-breakpoint
CREATE INDEX "support_messages_ticket_idx" ON "support_messages" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "support_messages_provider_uq" ON "support_messages" USING btree ("source","provider_message_id") WHERE "support_messages"."provider_message_id" is not null;--> statement-breakpoint
CREATE INDEX "support_tickets_user_idx" ON "support_tickets" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "support_tickets_status_idx" ON "support_tickets" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "support_tickets_order_idx" ON "support_tickets" USING btree ("order_id");--> statement-breakpoint
-- BIXY-06: messages and attachments are append-only (scan result is the only change); bixy_app never deletes support rows.
CREATE TRIGGER support_messages_immutable BEFORE UPDATE OR DELETE ON "support_messages"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER support_attachments_immutable BEFORE UPDATE OR DELETE ON "support_attachments"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('scan_status');--> statement-breakpoint
CREATE TRIGGER chat_provider_links_immutable BEFORE UPDATE OR DELETE ON "chat_provider_links"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable();--> statement-breakpoint
CREATE TRIGGER support_alerts_immutable BEFORE UPDATE OR DELETE ON "support_alerts"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('notified', 'acknowledged_by', 'acknowledged_at');--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "support_tickets", "support_messages", "support_attachments", "chat_provider_links", "support_alerts", "canned_texts" TO bixy_app;--> statement-breakpoint
REVOKE DELETE ON "support_tickets", "support_messages", "support_attachments", "chat_provider_links", "support_alerts", "canned_texts" FROM bixy_app;
