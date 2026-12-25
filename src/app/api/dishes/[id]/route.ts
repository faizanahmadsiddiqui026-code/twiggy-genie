import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, handleApiError } from "@/lib/auth/server";
import { dishIdParamSchema } from "@/lib/validation/commerce";
import { getDishById } from "@/services/dish.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await getCurrentUser(request);
    const rawParams = await context.params;
    const dishId = dishIdParamSchema.parse(rawParams.id);
    const result = await getDishById(dishId, user);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
