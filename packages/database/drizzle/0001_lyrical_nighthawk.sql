CREATE TABLE "telegram_bot_sessions" (
	"chat_id" bigint PRIMARY KEY NOT NULL,
	"previous_token_address" varchar(128) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_request_events" (
	"update_id" bigint NOT NULL,
	"chat_id" bigint NOT NULL,
	"kind" varchar(8) NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_request_events_update_id_kind_pk" PRIMARY KEY("update_id","kind")
);
--> statement-breakpoint
CREATE TABLE "telegram_voice_consents" (
	"id_hash" char(64) PRIMARY KEY NOT NULL,
	"source_update_id" bigint NOT NULL,
	"chat_id" bigint NOT NULL,
	"user_id" bigint NOT NULL,
	"file_id" varchar(512),
	"mime_type" varchar(100) NOT NULL,
	"duration_ms" integer NOT NULL,
	"file_size" integer,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "telegram_webhook_inbox" (
	"update_id" bigint PRIMARY KEY NOT NULL,
	"payload" jsonb,
	"status" varchar(16) DEFAULT 'received' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processing_started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"failure_code" varchar(32)
);
--> statement-breakpoint
ALTER TABLE "telegram_request_events" ADD CONSTRAINT "telegram_request_events_update_id_telegram_webhook_inbox_update_id_fk" FOREIGN KEY ("update_id") REFERENCES "public"."telegram_webhook_inbox"("update_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_voice_consents" ADD CONSTRAINT "telegram_voice_consents_source_update_id_telegram_webhook_inbox_update_id_fk" FOREIGN KEY ("source_update_id") REFERENCES "public"."telegram_webhook_inbox"("update_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telegram_request_events_chat_time_idx" ON "telegram_request_events" USING btree ("chat_id","kind","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_voice_consents_source_update_unique" ON "telegram_voice_consents" USING btree ("source_update_id");--> statement-breakpoint
CREATE INDEX "telegram_voice_consents_expires_at_idx" ON "telegram_voice_consents" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "telegram_webhook_inbox_status_idx" ON "telegram_webhook_inbox" USING btree ("status","received_at");