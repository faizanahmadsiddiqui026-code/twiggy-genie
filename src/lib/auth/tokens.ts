import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { SAFE_USER_SELECT, type SafeUserWithProfile } from "@/types/auth";

export const BEARER_TOKEN_PREFIX = "tg_tok_";
export const SESSION_TOKEN_PREFIX = "tg_sess_";
export const DEFAULT_TOKEN_TTL_DAYS = 30;

export interface CreatedApiToken {
  id: string;
  token: string;
  expiresAt: Date | null;
  createdAt: Date;
}

export function hashApiToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function safeDigestEqual(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(aHex, "hex"), Buffer.from(bHex, "hex"));
}

export function generateRawToken(prefix = BEARER_TOKEN_PREFIX): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

export async function createApiToken(
  userId: string,
  options?: {
    expiresAt?: Date | null;
    prefix?: string;
    db?: Prisma.TransactionClient;
  },
): Promise<CreatedApiToken> {
  const prefix = options?.prefix ?? BEARER_TOKEN_PREFIX;
  const rawToken = generateRawToken(prefix);
  const tokenHash = hashApiToken(rawToken);
  const expiresAt =
    options?.expiresAt === undefined
      ? new Date(Date.now() + DEFAULT_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)
      : options.expiresAt;

  const client = options?.db ?? prisma;
  const record = await client.apiToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
    select: {
      id: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return {
    id: record.id,
    token: rawToken,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

export async function authenticateTokenRecord(
  rawToken: string,
  expectedPrefix?: string,
): Promise<{ tokenId: string; user: SafeUserWithProfile } | null> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return null;
  }
  if (expectedPrefix && !trimmed.startsWith(expectedPrefix)) {
    return null;
  }

  const candidateHash = hashApiToken(trimmed);
  const record = await prisma.apiToken.findUnique({
    where: { tokenHash: candidateHash },
    select: {
      id: true,
      tokenHash: true,
      expiresAt: true,
      revokedAt: true,
      user: {
        select: SAFE_USER_SELECT,
      },
    },
  });

  if (!record) {
    return null;
  }
  if (!safeDigestEqual(candidateHash, record.tokenHash)) {
    return null;
  }
  if (record.revokedAt !== null) {
    return null;
  }
  if (record.expiresAt !== null && record.expiresAt <= new Date()) {
    return null;
  }

  return {
    tokenId: record.id,
    user: record.user,
  };
}

export async function authenticateBearerToken(
  token: string,
): Promise<SafeUserWithProfile | null> {
  const trimmed = token.trim();
  if (!trimmed || trimmed.startsWith(SESSION_TOKEN_PREFIX)) {
    return null;
  }
  const match = await authenticateTokenRecord(trimmed);
  return match?.user ?? null;
}

export async function revokeApiToken(
  tokenId: string,
  userId?: string,
): Promise<boolean> {
  const result = await prisma.apiToken.updateMany({
    where: {
      id: tokenId,
      revokedAt: null,
      ...(userId ? { userId } : {}),
    },
    data: {
      revokedAt: new Date(),
    },
  });

  return result.count > 0;
}
