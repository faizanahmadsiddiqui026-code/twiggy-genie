import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import {
  cartItemIdParamSchema,
  updateCartItemSchema,
} from "@/lib/validation/commerce";
import { removeCartItem, updateCartItemQuantity } from "@/services/cart.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const rawParams = await context.params;
    const cartItemId = cartItemIdParamSchema.parse(rawParams.id);
    const body: unknown = await request.json();
    const input = updateCartItemSchema.parse(body);
    const cart = await updateCartItemQuantity(user, cartItemId, input);

    return NextResponse.json(
      { cart },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const rawParams = await context.params;
    const cartItemId = cartItemIdParamSchema.parse(rawParams.id);
    const cart = await removeCartItem(user, cartItemId);

    return NextResponse.json(
      { cart },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
