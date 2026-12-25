import { NextResponse, type NextRequest } from "next/server";
import {
  attachCsrfCookie,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
} from "@/lib/auth/csrf";
import { assertValidCsrf, handleApiError } from "@/lib/auth/server";
import { attachSessionCookie } from "@/lib/auth/session";
import { signupSchema } from "@/lib/validation/auth";
import { signupUser } from "@/services/auth.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const body: unknown = await request.json();
    const input = signupSchema.parse(body);
    const { user, sessionCookie } = await signupUser(input);

    const response = NextResponse.json(
      { user },
      { status: 201, headers: { "Cache-Control": "no-store" } },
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
