import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { addCartItemSchema } from "@/lib/validation/commerce";
import { addCartItem } from "@/services/cart.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const input = addCartItemSchema.parse(body);
    const cart = await addCartItem(user, input);

    return NextResponse.json(
      { cart },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
