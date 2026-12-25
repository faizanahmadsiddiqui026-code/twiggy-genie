import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, handleApiError } from "@/lib/auth/server";
import { restaurantIdParamSchema } from "@/lib/validation/commerce";
import { getRestaurantDetails } from "@/services/restaurant.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await getCurrentUser(request);
    const rawParams = await context.params;
    const restaurantId = restaurantIdParamSchema.parse(rawParams.id);
    const result = await getRestaurantDetails(restaurantId, user);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
