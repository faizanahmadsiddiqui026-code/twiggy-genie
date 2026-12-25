import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { confirmationPayloadSchema } from "@/lib/validation/order";
import { acknowledgeHighValueOrder } from "@/services/order.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const { confirmationId } = confirmationPayloadSchema.parse(body);
    const acknowledgement = await acknowledgeHighValueOrder(
      user,
      confirmationId,
    );

    return NextResponse.json(acknowledgement, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
