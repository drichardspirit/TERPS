import { createHash } from "node:crypto";
import { and, eq, gt, isNotNull, lt, or, sql } from "drizzle-orm";
import type { Database } from "./client.js";
import {
  telegramBotSessions,
  telegramRequestEvents,
  telegramVoiceConsents,
  telegramWebhookInbox,
} from "./schema.js";

export type StoredVoiceConsent = {
  readonly id: string;
  readonly sourceUpdateId: number;
  readonly chatId: number;
  readonly userId: number;
  readonly fileId: string;
  readonly mimeType: string;
  readonly durationMs: number;
  readonly fileSize: number | undefined;
  readonly expiresAt: number;
};

export type NewVoiceConsent = Omit<StoredVoiceConsent, "fileSize"> & {
  readonly fileSize: number | undefined;
};

export type TelegramWebhookStatus = "received" | "processing" | "completed" | "failed";

export class TelegramWebhookRepository {
  constructor(private readonly db: Database) {}

  async acceptUpdate(updateId: number, payload: Record<string, unknown>): Promise<boolean> {
    const inserted = await this.db
      .insert(telegramWebhookInbox)
      .values({ updateId, payload, status: "received" })
      .onConflictDoNothing({ target: telegramWebhookInbox.updateId })
      .returning({ updateId: telegramWebhookInbox.updateId });
    return inserted.length === 1;
  }

  async claimUpdate(
    updateId: number,
    now = new Date(),
  ): Promise<Record<string, unknown> | undefined> {
    return this.db.transaction(async (transaction) => {
      const [inboxRow] = await transaction
        .select({ status: telegramWebhookInbox.status, payload: telegramWebhookInbox.payload })
        .from(telegramWebhookInbox)
        .where(eq(telegramWebhookInbox.updateId, updateId))
        .for("update")
        .limit(1);
      if (inboxRow?.status !== "received" || !inboxRow.payload) return undefined;
      const claimed = await transaction
        .update(telegramWebhookInbox)
        .set({
          status: "processing",
          payload: null,
          attempts: sql`${telegramWebhookInbox.attempts} + 1`,
          processingStartedAt: now,
        })
        .where(
          and(
            eq(telegramWebhookInbox.updateId, updateId),
            eq(telegramWebhookInbox.status, "received"),
          ),
        )
        .returning({ updateId: telegramWebhookInbox.updateId });
      return claimed.length === 1 ? inboxRow.payload : undefined;
    });
  }

  async completeUpdate(updateId: number, now = new Date()): Promise<void> {
    await this.db
      .update(telegramWebhookInbox)
      .set({ status: "completed", payload: null, completedAt: now, failureCode: null })
      .where(
        and(
          eq(telegramWebhookInbox.updateId, updateId),
          eq(telegramWebhookInbox.status, "processing"),
        ),
      );
  }

  async failUpdate(updateId: number, failureCode: string, now = new Date()): Promise<void> {
    await this.db
      .update(telegramWebhookInbox)
      .set({
        status: "failed",
        payload: null,
        completedAt: now,
        failureCode: failureCode.slice(0, 32),
      })
      .where(
        and(
          eq(telegramWebhookInbox.updateId, updateId),
          eq(telegramWebhookInbox.status, "processing"),
        ),
      );
  }

  async failStaleUpdates(before: Date, now = new Date()): Promise<number> {
    const failed = await this.db
      .update(telegramWebhookInbox)
      .set({
        status: "failed",
        payload: null,
        completedAt: now,
        failureCode: "processing_expired",
      })
      .where(
        and(
          or(
            and(
              eq(telegramWebhookInbox.status, "received"),
              lt(telegramWebhookInbox.receivedAt, before),
            ),
            and(
              eq(telegramWebhookInbox.status, "processing"),
              isNotNull(telegramWebhookInbox.processingStartedAt),
              lt(telegramWebhookInbox.processingStartedAt, before),
            ),
          ),
        ),
      )
      .returning({ updateId: telegramWebhookInbox.updateId });
    return failed.length;
  }

  async createVoiceConsent(consent: NewVoiceConsent): Promise<void> {
    await this.db.insert(telegramVoiceConsents).values({
      idHash: this.hashId(consent.id),
      sourceUpdateId: consent.sourceUpdateId,
      chatId: consent.chatId,
      userId: consent.userId,
      fileId: consent.fileId,
      mimeType: consent.mimeType,
      durationMs: consent.durationMs,
      fileSize: consent.fileSize ?? null,
      status: "pending",
      expiresAt: new Date(consent.expiresAt),
    });
  }

  async findVoiceConsent(id: string): Promise<StoredVoiceConsent | undefined> {
    const [record] = await this.db
      .select()
      .from(telegramVoiceConsents)
      .where(eq(telegramVoiceConsents.idHash, this.hashId(id)))
      .limit(1);
    if (!record?.fileId) return undefined;
    return this.toVoiceConsent(record, id);
  }

  async cancelVoiceConsent(
    id: string,
    chatId: number,
    userId: number,
    now = new Date(),
  ): Promise<boolean> {
    const cancelled = await this.db
      .update(telegramVoiceConsents)
      .set({ status: "cancelled", fileId: null })
      .where(
        and(
          eq(telegramVoiceConsents.idHash, this.hashId(id)),
          eq(telegramVoiceConsents.chatId, chatId),
          eq(telegramVoiceConsents.userId, userId),
          eq(telegramVoiceConsents.status, "pending"),
          gt(telegramVoiceConsents.expiresAt, now),
        ),
      )
      .returning({ idHash: telegramVoiceConsents.idHash });
    return cancelled.length === 1;
  }

  async consumeVoiceConsent(
    id: string,
    chatId: number,
    userId: number,
    now = new Date(),
  ): Promise<StoredVoiceConsent | undefined> {
    return this.db.transaction(async (transaction) => {
      const [record] = await transaction
        .update(telegramVoiceConsents)
        .set({ status: "consuming", consumedAt: now })
        .where(
          and(
            eq(telegramVoiceConsents.idHash, this.hashId(id)),
            eq(telegramVoiceConsents.chatId, chatId),
            eq(telegramVoiceConsents.userId, userId),
            eq(telegramVoiceConsents.status, "pending"),
            gt(telegramVoiceConsents.expiresAt, now),
            isNotNull(telegramVoiceConsents.fileId),
          ),
        )
        .returning();
      if (!record?.fileId) return undefined;
      await transaction
        .update(telegramVoiceConsents)
        .set({ fileId: null })
        .where(eq(telegramVoiceConsents.idHash, record.idHash));
      return this.toVoiceConsent(record, id);
    });
  }

  async expireVoiceConsents(now = new Date()): Promise<number> {
    const expired = await this.db
      .delete(telegramVoiceConsents)
      .where(lt(telegramVoiceConsents.expiresAt, now))
      .returning({ idHash: telegramVoiceConsents.idHash });
    return expired.length;
  }

  async expireRequestEvents(before: Date): Promise<number> {
    const expired = await this.db
      .delete(telegramRequestEvents)
      .where(lt(telegramRequestEvents.occurredAt, before))
      .returning({ updateId: telegramRequestEvents.updateId });
    return expired.length;
  }

  async expireBotSessions(now = new Date()): Promise<number> {
    const expired = await this.db
      .delete(telegramBotSessions)
      .where(lt(telegramBotSessions.expiresAt, now))
      .returning({ chatId: telegramBotSessions.chatId });
    return expired.length;
  }

  async allowPaidRequest(
    chatId: number,
    kind: "text" | "voice",
    limit: number,
    updateId: number,
    now = new Date(),
  ): Promise<boolean> {
    return this.db.transaction(async (transaction) => {
      const lockKey = `${chatId}:${kind}`;
      await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
      const since = new Date(now.getTime() - 60_000);
      const [row] = await transaction
        .select({ count: sql<number>`count(*)` })
        .from(telegramRequestEvents)
        .where(
          and(
            eq(telegramRequestEvents.chatId, chatId),
            eq(telegramRequestEvents.kind, kind),
            gt(telegramRequestEvents.occurredAt, since),
          ),
        );
      if (Number(row?.count ?? 0) >= limit) return false;
      const inserted = await transaction
        .insert(telegramRequestEvents)
        .values({ updateId, chatId, kind, occurredAt: now })
        .onConflictDoNothing()
        .returning({ updateId: telegramRequestEvents.updateId });
      return inserted.length === 1;
    });
  }

  async getPreviousToken(chatId: number, now = new Date()): Promise<string | undefined> {
    const [record] = await this.db
      .select({ address: telegramBotSessions.previousTokenAddress })
      .from(telegramBotSessions)
      .where(and(eq(telegramBotSessions.chatId, chatId), gt(telegramBotSessions.expiresAt, now)))
      .limit(1);
    return record?.address;
  }

  async rememberPreviousToken(chatId: number, address: string, expiresAt: Date): Promise<void> {
    await this.db
      .insert(telegramBotSessions)
      .values({ chatId, previousTokenAddress: address, expiresAt })
      .onConflictDoUpdate({
        target: telegramBotSessions.chatId,
        set: { previousTokenAddress: address, expiresAt, updatedAt: new Date() },
      });
  }

  private hashId(id: string): string {
    return createHash("sha256").update(id).digest("hex");
  }

  private toVoiceConsent(
    record: typeof telegramVoiceConsents.$inferSelect,
    id: string,
  ): StoredVoiceConsent {
    if (!record.fileId) throw new Error("Consumed consent has no stored file metadata");
    return {
      id,
      sourceUpdateId: record.sourceUpdateId,
      chatId: record.chatId,
      userId: record.userId,
      fileId: record.fileId,
      mimeType: record.mimeType,
      durationMs: record.durationMs,
      fileSize: record.fileSize ?? undefined,
      expiresAt: record.expiresAt.getTime(),
    };
  }
}
