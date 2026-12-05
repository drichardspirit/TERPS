# Decision 0001: Separate web and worker runtimes

Status: accepted

For the current TERPS application, use Next.js for the Telegram Mini App and request/response API, plus a separate Node.js worker for webhooks and background jobs. The current deployment target is Vercel for the web app, Railway for the worker, and Supabase Postgres for application data. Deployments can scale independently. Milestone 0 starts the worker with Node's built-in HTTP server so its health and shutdown behavior are verifiable before job handlers exist. This decision does not cover the custom Solana protocol or its keeper; those are separate components defined in [Decision 0008](0008-custom-terps-perps-protocol.md).
