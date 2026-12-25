import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/lib/auth/server";
import { orderIdParamSchema } from "@/lib/validation/order";
import { getUserOrderById } from "@/services/order.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const rawParams = await context.params;
    const orderId = orderIdParamSchema.parse(rawParams.id);
    const order = await getUserOrderById(user, orderId);

    return NextResponse.json(
      { order },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
