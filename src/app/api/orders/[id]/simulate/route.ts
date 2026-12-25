import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { HttpError } from "@/lib/errors";
import { orderIdParamSchema } from "@/lib/validation/order";
import { getUserOrderById } from "@/services/order.service";
import { processSingleOrder } from "@/services/order-simulator.service";

/**
 * Development-only manual simulator endpoint for stepping a single order
 * owned by the authenticated user. Disabled in production.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    if (process.env.NODE_ENV !== "development") {
      throw new HttpError("Development-only endpoint.", 403, {
        code: "FORBIDDEN_IN_PRODUCTION",
      });
    }

    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const rawParams = await context.params;
    const orderId = orderIdParamSchema.parse(rawParams.id);

    // Enforces ownership (404 for missing or other user's order)
    await getUserOrderById(user, orderId);

    const outcome = await processSingleOrder(orderId, { force: true });
    const order = await getUserOrderById(user, orderId);

    return NextResponse.json(
      { outcome, order },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
