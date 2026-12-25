import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, handleApiError } from "@/lib/auth/server";
import {
  restaurantSearchQuerySchema,
  searchParamsToObject,
} from "@/lib/validation/commerce";
import { searchRestaurants } from "@/services/restaurant.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getCurrentUser(request);
    const query = restaurantSearchQuerySchema.parse(
      searchParamsToObject(request.nextUrl.searchParams),
    );
    const result = await searchRestaurants(query, user);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
