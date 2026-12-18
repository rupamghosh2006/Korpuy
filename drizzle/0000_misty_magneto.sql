CREATE TABLE "bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" varchar(64) NOT NULL,
	"title" varchar(140) NOT NULL,
	"note" text,
	"qr_string" text,
	"merchant_name" varchar(140) NOT NULL,
	"merchant_address" varchar(56) NOT NULL,
	"fystack_wallet_id" varchar(64) NOT NULL,
	"deposit_address" varchar(56) NOT NULL,
	"country" varchar(8) DEFAULT 'US' NOT NULL,
	"currency" varchar(8) DEFAULT 'USD' NOT NULL,
	"total_minor" bigint NOT NULL,
	"target_shares" integer DEFAULT 2 NOT NULL,
	"status" varchar(16) DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"payer_name" varchar(100) NOT NULL,
	"payer_address" varchar(56) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"usdc_amount" varchar(32) NOT NULL,
	"quote_id" varchar(128) NOT NULL,
	"order_id" varchar(128),
	"idempotency_key" uuid DEFAULT gen_random_uuid() NOT NULL,
	"memo" varchar(28) NOT NULL,
	"tx_hash" varchar(64),
	"payout_tx_hash" varchar(64),
	"unsigned_xdr" text,
	"status" varchar(32) DEFAULT 'reserved' NOT NULL,
	"error_message" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bills_token_uq" ON "bills" USING btree ("token");--> statement-breakpoint
CREATE INDEX "bills_status_created_idx" ON "bills" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_memo_uq" ON "payments" USING btree ("memo");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_tx_hash_uq" ON "payments" USING btree ("tx_hash");--> statement-breakpoint
CREATE INDEX "payments_bill_status_idx" ON "payments" USING btree ("bill_id","status");--> statement-breakpoint
CREATE INDEX "payments_order_id_idx" ON "payments" USING btree ("order_id");