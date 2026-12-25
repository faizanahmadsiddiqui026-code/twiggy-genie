import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/auth/server";
import { evalTokenSchema } from "@/lib/validation/auth";
import { createEvaluationUserAndToken } from "@/services/auth.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body: unknown = await request.json();
    const input = evalTokenSchema.parse(body);
    const { token } = await createEvaluationUserAndToken(input);

    return NextResponse.json(
      { token },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
