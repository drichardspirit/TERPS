import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    telegramUserId: varchar("telegram_user_id", { length: 20 }).notNull(),
    username: varchar("username", { length: 64 }),
    firstName: varchar("first_name", { length: 256 }).notNull(),
    lastName: varchar("last_name", { length: 256 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_telegram_user_id_unique").on(table.telegramUserId)],
).enableRLS();

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").primaryKey(),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authMethod: varchar("auth_method", { length: 16 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_hash_unique").on(table.tokenHash),
    index("auth_sessions_expires_at_idx").on(table.expiresAt),
  ],
).enableRLS();

export const telegramAuthReplays = pgTable(
  "telegram_auth_replays",
  {
    payloadHash: char("payload_hash", { length: 64 }).primaryKey(),
    authDate: timestamp("auth_date", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("telegram_auth_replays_expires_at_idx").on(table.expiresAt)],
).enableRLS();

export const telegramWebhookInbox = pgTable(
  "telegram_webhook_inbox",
  {
    updateId: bigint("update_id", { mode: "number" }).primaryKey(),
    payload: jsonb("payload").$type<Record<string, unknown> | null>(),
    status: varchar("status", { length: 16 }).notNull().default("received"),
    attempts: integer("attempts").notNull().default(0),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processingStartedAt: timestamp("processing_started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    failureCode: varchar("failure_code", { length: 32 }),
  },
  (table) => [
    check(
      "telegram_webhook_inbox_status_check",
      sql`${table.status} in ('received', 'processing', 'completed', 'failed')`,
    ),
    index("telegram_webhook_inbox_status_idx").on(table.status, table.receivedAt),
  ],
).enableRLS();

export const telegramVoiceConsents = pgTable(
  "telegram_voice_consents",
  {
    idHash: char("id_hash", { length: 64 }).primaryKey(),
    sourceUpdateId: bigint("source_update_id", { mode: "number" })
      .notNull()
      .references(() => telegramWebhookInbox.updateId, { onDelete: "cascade" }),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
    fileId: varchar("file_id", { length: 512 }),
    mimeType: varchar("mime_type", { length: 100 }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    fileSize: integer("file_size"),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "telegram_voice_consents_status_check",
      sql`${table.status} in ('pending', 'consuming', 'cancelled')`,
    ),
    uniqueIndex("telegram_voice_consents_source_update_unique").on(table.sourceUpdateId),
    index("telegram_voice_consents_expires_at_idx").on(table.expiresAt),
  ],
).enableRLS();

export const telegramRequestEvents = pgTable(
  "telegram_request_events",
  {
    updateId: bigint("update_id", { mode: "number" })
      .notNull()
      .references(() => telegramWebhookInbox.updateId, { onDelete: "cascade" }),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    kind: varchar("kind", { length: 8 }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.updateId, table.kind] }),
    check("telegram_request_events_kind_check", sql`${table.kind} in ('text', 'voice')`),
    index("telegram_request_events_chat_time_idx").on(table.chatId, table.kind, table.occurredAt),
  ],
).enableRLS();

export const telegramBotSessions = pgTable("telegram_bot_sessions", {
  chatId: bigint("chat_id", { mode: "number" }).primaryKey(),
  previousTokenAddress: varchar("previous_token_address", { length: 128 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

const micros = (name: string) => bigint(name, { mode: "bigint" }).notNull();
export const paperAccounts = pgTable(
  "paper_accounts",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    cash: micros("cash"),
    initialCash: micros("initial_cash"),
    lastTrade: micros("last_trade").default(sql.raw("0")),
  },
  () => [check("paper_cash", sql.raw("cash >= 0 AND initial_cash > 0 AND last_trade >= 0"))],
).enableRLS();
const owner = () =>
  uuid("user_id")
    .notNull()
    .references(() => paperAccounts.userId, { onDelete: "cascade" });
export const paperPositions = pgTable(
  "paper_positions",
  {
    userId: owner(),
    id: uuid("id").notNull(),
    side: text("side").notNull(),
    margin: micros("margin"),
    leverage: integer("leverage").notNull(),
    entry: micros("entry"),
    opened: micros("opened"),
    closed: bigint("closed", { mode: "bigint" }),
    model: integer("model").notNull(),
    feeBps: integer("fee_bps").notNull(),
    fundingBps: integer("funding_bps").notNull(),
    maintenanceBps: integer("maintenance_bps").notNull(),
    fundingMs: integer("funding_ms").notNull(),
    entryFee: micros("entry_fee"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("paper_open").on(t.userId).where(sql.raw("closed IS NULL")),
    check(
      "paper_position_valid",
      sql.raw(
        "side IN ('long','short') AND margin>=1000000 AND leverage BETWEEN 1 AND 10 AND entry>0 AND opened>=0 AND (closed IS NULL OR closed>=opened)",
      ),
    ),
    check(
      "paper_terms",
      sql.raw(
        "model=1 AND fee_bps BETWEEN 0 AND 9999 AND funding_bps>=0 AND maintenance_bps BETWEEN 0 AND 9999 AND funding_ms>0 AND entry_fee=ceil(margin::numeric*leverage*fee_bps/10000)",
      ),
    ),
  ],
).enableRLS();
export const paperEvents = pgTable(
  "paper_events",
  {
    seq: bigint("seq", { mode: "bigint" }).generatedAlwaysAsIdentity().primaryKey(),
    userId: owner(),
    positionId: uuid("position_id"),
    kind: text("kind").notNull(),
    amount: micros("amount"),
    at: timestamp("at", { withTimezone: true }).notNull().default(sql.raw("clock_timestamp()")),
    details: jsonb("details").notNull(),
  },
  (t) => [
    foreignKey({
      name: "paper_event_position",
      columns: [t.userId, t.positionId],
      foreignColumns: [paperPositions.userId, paperPositions.id],
    }),
    index("paper_history").on(t.userId, t.seq.desc()),
    uniqueIndex("paper_once").on(t.userId, t.positionId, sql.raw("(kind='open')")),
    uniqueIndex("paper_seed_once").on(t.userId).where(sql.raw("kind='seed'")),
    check("paper_details", sql.raw("jsonb_typeof(details)='object'")),
    check(
      "paper_direction",
      sql.raw(
        "(kind='seed')=(position_id IS NULL) AND ((kind='seed' AND amount>0) OR (kind='open' AND amount<0) OR (kind IN ('close','liquidation') AND amount>=0))",
      ),
    ),
  ],
).enableRLS();
