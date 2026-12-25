import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/lib/auth/server";
import { getActiveCart } from "@/services/cart.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const cart = await getActiveCart(user);

    return NextResponse.json(
      { cart },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
