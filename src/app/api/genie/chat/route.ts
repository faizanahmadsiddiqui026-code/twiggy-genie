import type { NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { genieChatRequestSchema } from "@/lib/validation/genie";
import { runGenieChatTurn } from "@/services/genie/genie-agent.service";
import { resolveMcpEndpointUrl } from "@/services/genie/genie-mcp.service";

export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const parsed = genieChatRequestSchema.parse(body);

    const conversationId = parsed.conversationId ?? parsed.id;
    const { response } = await runGenieChatTurn({
      user,
      conversationId,
      incomingMessages: parsed.messages,
      options: {
        mcpUrl: resolveMcpEndpointUrl(request),
      },
    });

    return response;
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
