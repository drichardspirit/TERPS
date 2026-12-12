ALTER TABLE "auth_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_auth_replays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_bot_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_request_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_voice_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_webhook_inbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.auth_sessions FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.telegram_auth_replays FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.telegram_bot_sessions FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.telegram_request_events FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.telegram_voice_consents FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.telegram_webhook_inbox FROM PUBLIC;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE public.users FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
  role_name text;
  table_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      FOREACH table_name IN ARRAY ARRAY[
        'auth_sessions',
        'telegram_auth_replays',
        'telegram_bot_sessions',
        'telegram_request_events',
        'telegram_voice_consents',
        'telegram_webhook_inbox',
        'users'
      ] LOOP
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', table_name, role_name);
      END LOOP;
    END IF;
  END LOOP;
END $$;
