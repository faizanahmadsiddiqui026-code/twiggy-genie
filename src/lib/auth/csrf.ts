import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const CSRF_COOKIE_NAME = "tg_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

export function generateCsrfToken(): string {
  return randomBytes(24).toString("base64url");
}

export function attachCsrfCookie(response: NextResponse, token: string): void {
  response.cookies.set(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

function getAllowedOrigins(request: NextRequest | Request): Set<string> {
  const origins = new Set<string>();

  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // ignore malformed URL
  }

  const host = request.headers.get("host");
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto") ??
      (process.env.NODE_ENV === "production" ? "https" : "http");
    origins.add(`${proto}://${host}`);
  }

  if (process.env.APP_URL) {
    try {
      origins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }

  return origins;
}

function tokensEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Validates same-origin / CSRF protections for state-changing browser requests.
 * Requests authenticated exclusively with an Authorization Bearer token bypass
 * cookie-based CSRF checks.
 */
export function verifyCsrfRequest(request: NextRequest | Request): {
  ok: boolean;
  reason?: string;
} {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    return { ok: true };
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site" && fetchSite !== "none") {
    return { ok: false, reason: "Cross-site request blocked." };
  }

  const allowedOrigins = getAllowedOrigins(request);
  const originHeader = request.headers.get("origin");
  if (originHeader) {
    if (!allowedOrigins.has(originHeader)) {
      return { ok: false, reason: "Invalid request origin." };
    }
  } else {
    const refererHeader = request.headers.get("referer");
    if (refererHeader) {
      try {
        const refererOrigin = new URL(refererHeader).origin;
        if (!allowedOrigins.has(refererOrigin)) {
          return { ok: false, reason: "Invalid request referer." };
        }
      } catch {
        return { ok: false, reason: "Malformed request referer." };
      }
    }
  }

  if ("cookies" in request && typeof request.cookies?.get === "function") {
    const csrfCookie = request.cookies.get(CSRF_COOKIE_NAME)?.value;
    const csrfHeader = request.headers.get(CSRF_HEADER_NAME);
    if (csrfCookie && csrfHeader !== null && !tokensEqual(csrfCookie, csrfHeader)) {
      return { ok: false, reason: "CSRF token mismatch." };
    }
    if (csrfCookie && originHeader && csrfHeader === null) {
      return { ok: false, reason: "Missing CSRF token header." };
    }
  }

  return { ok: true };
}
