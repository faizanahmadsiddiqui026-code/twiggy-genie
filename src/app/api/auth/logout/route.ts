import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  readSessionCookieValue,
} from "@/lib/auth/server";
import {
  clearSessionCookie,
  invalidateBrowserSession,
} from "@/lib/auth/session";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const sessionCookie = await readSessionCookieValue(request);
    await invalidateBrowserSession(sessionCookie);

    const response = NextResponse.json(
      { success: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    clearSessionCookie(response);
    return response;
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
