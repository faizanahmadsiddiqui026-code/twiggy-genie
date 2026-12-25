import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { profileUpdateSchema } from "@/lib/validation/auth";
import {
  getUserProfileById,
  updateUserProfile,
} from "@/services/profile.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const authUser = await requireAuthenticatedUser(request);
    const user = await getUserProfileById(authUser.id);
    return NextResponse.json(
      { user },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const authUser = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const input = profileUpdateSchema.parse(body);
    const user = await updateUserProfile(authUser.id, input);

    return NextResponse.json(
      { user },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
