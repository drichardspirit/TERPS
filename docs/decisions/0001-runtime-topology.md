# Decision 0001: Separate web and worker runtimes

Status: accepted

Use Next.js for the Telegram Mini App and request/response API, plus a separate Node.js worker for webhooks and background jobs. Deploy the web app on Vercel, the worker on Railway, and persistence on Supabase Postgres. Deployments can scale independently. Milestone 0 starts the worker with Node's built-in HTTP server so its health and shutdown behavior are verifiable before job handlers exist.
