import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import {
  authenticateTokenRecord,
  createApiToken,
  revokeApiToken,
  SESSION_TOKEN_PREFIX,
} from "@/lib/auth/tokens";
import type { SafeUserWithProfile } from "@/types/auth";

export const SESSION_COOKIE_NAME = "tg_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error(
      "AUTH_SECRET is not configured. Set AUTH_SECRET in your environment.",
    );
  }
  return secret;
}

function signSessionToken(rawToken: string): string {
  const signature = createHmac("sha256", getAuthSecret())
    .update(rawToken, "utf8")
    .digest("base64url");
  return `${rawToken}.${signature}`;
}

export function verifySignedSessionCookie(cookieValue: string): string | null {
  const dotIndex = cookieValue.lastIndexOf(".");
  if (dotIndex <= 0) {
    return null;
  }

  const rawToken = cookieValue.slice(0, dotIndex);
  const providedSig = cookieValue.slice(dotIndex + 1);
  if (!rawToken.startsWith(SESSION_TOKEN_PREFIX) || !providedSig) {
    return null;
  }

  const expectedSig = createHmac("sha256", getAuthSecret())
    .update(rawToken, "utf8")
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return rawToken;
}

export async function createBrowserSession(userId: string): Promise<{
  cookieValue: string;
  expiresAt: Date;
}> {
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const created = await createApiToken(userId, {
    expiresAt,
    prefix: SESSION_TOKEN_PREFIX,
  });

  return {
    cookieValue: signSessionToken(created.token),
    expiresAt,
  };
}

export async function resolveBrowserSession(
  cookieValue: string | undefined,
): Promise<{ tokenId: string; user: SafeUserWithProfile } | null> {
  if (!cookieValue) {
    return null;
  }
  const rawToken = verifySignedSessionCookie(cookieValue);
  if (!rawToken) {
    return null;
  }
  return authenticateTokenRecord(rawToken, SESSION_TOKEN_PREFIX);
}

export async function invalidateBrowserSession(
  cookieValue: string | undefined,
): Promise<boolean> {
  const match = await resolveBrowserSession(cookieValue);
  if (!match) {
    return false;
  }
  return revokeApiToken(match.tokenId, match.user.id);
}

export function attachSessionCookie(
  response: NextResponse,
  cookieValue: string,
  expiresAt: Date,
): void {
  response.cookies.set(SESSION_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}
