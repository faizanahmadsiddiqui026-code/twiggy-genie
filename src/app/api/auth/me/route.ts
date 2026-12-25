import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/lib/auth/server";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    return NextResponse.json(
      { user },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
