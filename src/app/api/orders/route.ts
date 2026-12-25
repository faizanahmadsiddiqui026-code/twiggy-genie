import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { searchParamsToObject } from "@/lib/validation/commerce";
import {
  confirmationPayloadSchema,
  ordersListQuerySchema,
} from "@/lib/validation/order";
import { listUserOrders, placeOrder } from "@/services/order.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const query = ordersListQuerySchema.parse(
      searchParamsToObject(request.nextUrl.searchParams),
    );
    const result = await listUserOrders(user, query);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const { confirmationId } = confirmationPayloadSchema.parse(body);
    const order = await placeOrder(user, confirmationId);

    return NextResponse.json(
      { order },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
