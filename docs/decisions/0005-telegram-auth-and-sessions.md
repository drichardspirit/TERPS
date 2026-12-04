# Decision 0005: Verify Telegram identity and persist opaque sessions

Status: accepted

The web app accepts Telegram identity only from server-verified `initData`. It applies Telegram's bot-token HMAC procedure, compares signatures in constant time, accepts payloads for at most 15 minutes with 30 seconds of future clock skew, validates the signed user structure, and rejects duplicate query fields. Client-side `initDataUnsafe` is never used for identity.

The database stores Telegram user records, SHA-256 fingerprints of consumed initData, and hashes of random session tokens. A unique replay fingerprint is inserted in the same PostgreSQL transaction that creates a session, so concurrent requests cannot consume one payload twice. Browsers receive only the random opaque token in a `Secure` (in production), `HttpOnly`, `SameSite=Lax` cookie with a seven-day lifetime. Logout revokes the database row and expires the cookie.

The local demo login is available only when `LOCAL_AUTH_ENABLED=true` and the runtime is development or test. Its signed cookie uses an ephemeral process key and a fixed demo identity; it does not create a Telegram user or require a wallet. Restarting the local server invalidates local demo cookies. Production always disables this path.

PostgreSQL is required for Telegram authentication and durable session authorization. If it is not configured or unavailable, Telegram login fails closed. This preserves replay guarantees across web instances instead of relying on per-process memory.
