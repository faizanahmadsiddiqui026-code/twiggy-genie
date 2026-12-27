import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { createConversationSchema } from "@/lib/validation/genie";
import {
  createConversation,
  listUserConversations,
} from "@/services/genie/genie-conversation.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const conversations = await listUserConversations(user.id);
    return NextResponse.json(
      { conversations },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);
    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json().catch(() => ({}));
    const parsed = createConversationSchema.parse(body);

    const conversation = await createConversation(user.id, parsed.title);
    return NextResponse.json(
      { conversation },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
