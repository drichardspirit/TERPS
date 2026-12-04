# Architecture baseline

LongTail is a pnpm TypeScript monorepo. `apps/web` owns the Next.js Telegram Mini App and HTTP API; `apps/worker` owns long-running Telegram update and background-job processing. Shared code belongs in `packages/*` and must not import from either application. The deployment target is Vercel for the web app, Railway for the worker, and Supabase Postgres for persistence.

The `domain` package is dependency-free. Provider and application adapters depend inward on domain contracts, including provider health, AI analysis, and speech transcription contracts that do not name a vendor. Schemas are validated at boundaries with Zod. The database package owns Drizzle and the Postgres driver. Migrations are stored in `packages/database/drizzle` and reviewed as source changes. The worker starts with Node's built-in HTTP server to keep the liveness process free of an extra runtime framework.

All planned shared packages have workspace manifests. Milestone 0 provides source modules for domain contracts and environment schemas; other package entrypoints are added with their implementation milestones. The schema package is built before either runtime and validates environment configuration at startup without echoing secret values. The architecture check validates workspace references, acyclic dependencies, and the dependency-free domain rule.

Milestone 0 only establishes these boundaries and health checks. Authentication, provider integrations, queues, persistence models, and trading behavior are added in their assigned milestones.
