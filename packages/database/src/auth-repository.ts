import { and, eq, gt, lte } from "drizzle-orm";
import type { Database } from "./client.js";
import { authSessions, telegramAuthReplays, users } from "./schema.js";

export type AuthIdentity = {
  telegramUserId: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
};

export type StoredAuthSession = {
  userId: string;
  telegramUserId: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  expiresAt: Date;
};

export type CreateAuthSessionInput = {
  identity: AuthIdentity;
  tokenHash: string;
  payloadHash: string;
  authDate: Date;
  sessionId: string;
  userId: string;
  now: Date;
  expiresAt: Date;
};

export class AuthPayloadReplayedError extends Error {
  constructor() {
    super("Telegram authentication payload was already used");
    this.name = "AuthPayloadReplayedError";
  }
}

export class AuthRepository {
  constructor(private readonly db: Database) {}

  async createSession(input: CreateAuthSessionInput): Promise<StoredAuthSession> {
    return this.db.transaction(async (transaction) => {
      await transaction
        .delete(telegramAuthReplays)
        .where(lte(telegramAuthReplays.expiresAt, input.now));
      await transaction.delete(authSessions).where(lte(authSessions.expiresAt, input.now));

      const replay = await transaction
        .insert(telegramAuthReplays)
        .values({
          payloadHash: input.payloadHash,
          authDate: input.authDate,
          expiresAt: new Date(input.now.getTime() + 60 * 60 * 1_000),
        })
        .onConflictDoNothing({ target: telegramAuthReplays.payloadHash })
        .returning({ payloadHash: telegramAuthReplays.payloadHash });
      if (replay.length === 0) throw new AuthPayloadReplayedError();

      const [user] = await transaction
        .insert(users)
        .values({
          id: input.userId,
          telegramUserId: input.identity.telegramUserId,
          firstName: input.identity.firstName,
          lastName: input.identity.lastName,
          username: input.identity.username,
        })
        .onConflictDoUpdate({
          target: users.telegramUserId,
          set: {
            firstName: input.identity.firstName,
            lastName: input.identity.lastName,
            username: input.identity.username,
            updatedAt: input.now,
          },
        })
        .returning({
          id: users.id,
          telegramUserId: users.telegramUserId,
          firstName: users.firstName,
          lastName: users.lastName,
          username: users.username,
        });
      if (!user) throw new Error("User upsert did not return a row");

      await transaction.insert(authSessions).values({
        id: input.sessionId,
        tokenHash: input.tokenHash,
        userId: user.id,
        authMethod: "telegram",
        createdAt: input.now,
        expiresAt: input.expiresAt,
      });

      return {
        userId: user.id,
        telegramUserId: user.telegramUserId,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        expiresAt: input.expiresAt,
      };
    });
  }

  async findActiveSession(tokenHash: string, now: Date): Promise<StoredAuthSession | null> {
    const [session] = await this.db
      .select({
        userId: users.id,
        telegramUserId: users.telegramUserId,
        firstName: users.firstName,
        lastName: users.lastName,
        username: users.username,
        expiresAt: authSessions.expiresAt,
      })
      .from(authSessions)
      .innerJoin(users, eq(authSessions.userId, users.id))
      .where(and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, now)))
      .limit(1);

    return session ?? null;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
  }
}
