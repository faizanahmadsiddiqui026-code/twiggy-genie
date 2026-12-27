import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import {
  deleteConversation,
  getConversationDetail,
} from "@/services/genie/genie-conversation.service";

const idSchema = z.string().trim().min(1).max(64);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const sessionId = idSchema.parse(id);
    const detail = await getConversationDetail(user.id, sessionId);

    return NextResponse.json(detail, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    assertValidCsrf(request);
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const sessionId = idSchema.parse(id);

    await deleteConversation(user.id, sessionId);
    return NextResponse.json(
      { deleted: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
