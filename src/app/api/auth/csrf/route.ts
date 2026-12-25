import { NextResponse, type NextRequest } from "next/server";
import {
  attachCsrfCookie,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
} from "@/lib/auth/csrf";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const existing = request.cookies.get(CSRF_COOKIE_NAME)?.value;
  const csrfToken = existing || generateCsrfToken();

  const response = NextResponse.json(
    { csrfToken },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );

  if (!existing) {
    attachCsrfCookie(response, csrfToken);
  }

  return response;
}
