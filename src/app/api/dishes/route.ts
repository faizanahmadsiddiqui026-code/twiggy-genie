import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, handleApiError } from "@/lib/auth/server";
import {
  dishSearchQuerySchema,
  searchParamsToObject,
} from "@/lib/validation/commerce";
import { searchDishes } from "@/services/dish.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getCurrentUser(request);
    const query = dishSearchQuerySchema.parse(
      searchParamsToObject(request.nextUrl.searchParams),
    );
    const result = await searchDishes(query, user);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
