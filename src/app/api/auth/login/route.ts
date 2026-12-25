import { NextResponse, type NextRequest } from "next/server";
import {
  attachCsrfCookie,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
} from "@/lib/auth/csrf";
import { assertValidCsrf, handleApiError } from "@/lib/auth/server";
import { attachSessionCookie } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validation/auth";
import { loginUser } from "@/services/auth.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const body: unknown = await request.json();
    const input = loginSchema.parse(body);
    const { user, sessionCookie } = await loginUser(input);

    const response = NextResponse.json(
      { user },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );

    attachSessionCookie(
      response,
      sessionCookie.cookieValue,
      sessionCookie.expiresAt,
    );

    const csrfToken =
      request.cookies.get(CSRF_COOKIE_NAME)?.value || generateCsrfToken();
    attachCsrfCookie(response, csrfToken);

    return response;
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
