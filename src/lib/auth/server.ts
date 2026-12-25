import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { verifyCsrfRequest } from "@/lib/auth/csrf";
import { resolveBrowserSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { authenticateBearerToken } from "@/lib/auth/tokens";
import { HttpError } from "@/lib/errors";
import type { SafeUserWithProfile } from "@/types/auth";

export class AuthError extends HttpError {
  constructor(message: string, status = 401) {
    super(message, status, { code: "AUTH_ERROR" });
    this.name = "AuthError";
  }
}

export function extractBearerToken(request: NextRequest | Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export async function readSessionCookieValue(
  request?: NextRequest | Request,
): Promise<string | undefined> {
  if (request && "cookies" in request && typeof request.cookies?.get === "function") {
    return request.cookies.get(SESSION_COOKIE_NAME)?.value;
  }
  if (request) {
    const cookieHeader = request.headers.get("cookie");
    if (!cookieHeader) {
      return undefined;
    }
    for (const part of cookieHeader.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === SESSION_COOKIE_NAME) {
        return decodeURIComponent(rest.join("="));
      }
    }
    return undefined;
  }

  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value;
}

export async function getCurrentUser(
  request?: NextRequest | Request,
): Promise<SafeUserWithProfile | null> {
  if (request) {
    const bearer = extractBearerToken(request);
    if (bearer) {
      return authenticateBearerToken(bearer);
    }
  }

  const sessionCookie = await readSessionCookieValue(request);
  const resolved = await resolveBrowserSession(sessionCookie);
  return resolved?.user ?? null;
}

export async function requireAuthenticatedUser(
  request?: NextRequest | Request,
): Promise<SafeUserWithProfile> {
  const user = await getCurrentUser(request);
  if (!user) {
    throw new AuthError("Authentication required.", 401);
  }
  return user;
}

export async function requireBearerUser(
  request: NextRequest | Request,
): Promise<SafeUserWithProfile> {
  const bearer = extractBearerToken(request);
  if (!bearer) {
    throw new AuthError("Bearer token required.", 401);
  }
  const user = await authenticateBearerToken(bearer);
  if (!user) {
    throw new AuthError("Invalid, expired, or revoked bearer token.", 401);
  }
  return user;
}

export function assertValidCsrf(request: NextRequest | Request): void {
  const result = verifyCsrfRequest(request);
  if (!result.ok) {
    throw new AuthError(result.reason ?? "CSRF validation failed.", 403);
  }
}

export function handleApiError(error: unknown): NextResponse {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    (error as { digest?: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
  ) {
    throw error;
  }
  if (error instanceof HttpError) {
    return NextResponse.json(
      {
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Invalid request payload.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  console.error("Unexpected API error:", error);
  return NextResponse.json(
    { error: "Internal server error." },
    { status: 500 },
  );
}
