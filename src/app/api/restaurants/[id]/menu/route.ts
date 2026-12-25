import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, handleApiError } from "@/lib/auth/server";
import {
  menuQuerySchema,
  restaurantIdParamSchema,
  searchParamsToObject,
} from "@/lib/validation/commerce";
import { getRestaurantMenu } from "@/services/restaurant.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await getCurrentUser(request);
    const rawParams = await context.params;
    const restaurantId = restaurantIdParamSchema.parse(rawParams.id);
    const query = menuQuerySchema.parse(
      searchParamsToObject(request.nextUrl.searchParams),
    );
    const result = await getRestaurantMenu(restaurantId, query, user);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
