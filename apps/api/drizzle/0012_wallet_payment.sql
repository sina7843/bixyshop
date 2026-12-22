-- Wallet share of a payment (`wallet_irr`) and wallet top-ups (a payment without an order). Existing rows keep their
-- meaning (share 0, order set); the immutable triggers of 0009 also cover the new columns (written at insert only).
ALTER TABLE "payments" DROP CONSTRAINT "payments_amount";--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "order_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "topup_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "wallet_irr" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD COLUMN "payment_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_topup_user_id_users_id_fk" FOREIGN KEY ("topup_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_payment_id_unique" UNIQUE("payment_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_target" CHECK (("payments"."order_id" is null) <> ("payments"."topup_user_id" is null));--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount" CHECK ("payments"."amount_irr" >= 0 and "payments"."wallet_irr" >= 0 and "payments"."amount_irr" + "payments"."wallet_irr" > 0);