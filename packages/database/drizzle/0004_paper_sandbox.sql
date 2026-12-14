CREATE TABLE public."paper_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"cash" bigint NOT NULL,
	"initial_cash" bigint NOT NULL,
	"last_trade" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "paper_cash" CHECK (cash >= 0 AND initial_cash > 0 AND last_trade >= 0)
);
--> statement-breakpoint
ALTER TABLE public."paper_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE public."paper_events" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name public."paper_events_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"position_id" uuid,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"details" jsonb NOT NULL,
	CONSTRAINT "paper_details" CHECK (jsonb_typeof(details)='object'),
	CONSTRAINT "paper_direction" CHECK ((kind='seed')=(position_id IS NULL) AND ((kind='seed' AND amount>0) OR (kind='open' AND amount<0) OR (kind IN ('close','liquidation') AND amount>=0)))
);
--> statement-breakpoint
ALTER TABLE public."paper_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE public."paper_positions" (
	"user_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"side" text NOT NULL,
	"margin" bigint NOT NULL,
	"leverage" integer NOT NULL,
	"entry" bigint NOT NULL,
	"opened" bigint NOT NULL,
	"closed" bigint,
	"model" integer NOT NULL,
	"fee_bps" integer NOT NULL,
	"funding_bps" integer NOT NULL,
	"maintenance_bps" integer NOT NULL,
	"funding_ms" integer NOT NULL,
	"entry_fee" bigint NOT NULL,
	CONSTRAINT "paper_positions_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "paper_position_valid" CHECK (side IN ('long','short') AND margin>=1000000 AND leverage BETWEEN 1 AND 10 AND entry>0 AND opened>=0 AND (closed IS NULL OR closed>=opened)),
	CONSTRAINT "paper_terms" CHECK (model=1 AND fee_bps BETWEEN 0 AND 9999 AND funding_bps>=0 AND maintenance_bps BETWEEN 0 AND 9999 AND funding_ms>0 AND entry_fee=ceil(margin::numeric*leverage*fee_bps/10000))
);
--> statement-breakpoint
ALTER TABLE public."paper_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."paper_accounts" ADD CONSTRAINT "paper_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public."paper_events" ADD CONSTRAINT "paper_events_user_id_paper_accounts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."paper_accounts"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public."paper_events" ADD CONSTRAINT "paper_event_position" FOREIGN KEY ("user_id","position_id") REFERENCES "public"."paper_positions"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public."paper_positions" ADD CONSTRAINT "paper_positions_user_id_paper_accounts_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."paper_accounts"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paper_history" ON public."paper_events" USING btree ("user_id","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "paper_once" ON public."paper_events" USING btree ("user_id","position_id",(kind='open'));--> statement-breakpoint
CREATE UNIQUE INDEX "paper_seed_once" ON public."paper_events" USING btree ("user_id") WHERE kind='seed';--> statement-breakpoint
CREATE INDEX "paper_open" ON public."paper_positions" USING btree ("user_id") WHERE closed IS NULL;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE public.paper_events_seq_seq FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON public.paper_accounts,public.paper_positions,public.paper_events FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
 IF EXISTS(SELECT FROM pg_roles WHERE rolname=r) THEN
 EXECUTE format('REVOKE ALL ON public.paper_accounts,public.paper_positions,public.paper_events FROM %I',r);
 EXECUTE format('REVOKE ALL ON SEQUENCE public.paper_events_seq_seq FROM %I',r);
 END IF;
 END LOOP;
END $$;
