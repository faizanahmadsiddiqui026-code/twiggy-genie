import { NextResponse, type NextRequest } from "next/server";
import {
  assertValidCsrf,
  handleApiError,
  requireAuthenticatedUser,
} from "@/lib/auth/server";
import { genieConfirmActionSchema } from "@/lib/validation/genie";
import { confirmGenieCheckoutAction } from "@/services/genie/genie-agent.service";
import { resolveMcpEndpointUrl } from "@/services/genie/genie-mcp.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    assertValidCsrf(request);

    const user = await requireAuthenticatedUser(request);
    const body: unknown = await request.json();
    const parsed = genieConfirmActionSchema.parse(body);

    const result = await confirmGenieCheckoutAction({
      user,
      conversationId: parsed.conversationId,
      action: parsed.action,
      pendingCheckoutId: parsed.pendingCheckoutId,
      options: {
        mcpUrl: resolveMcpEndpointUrl(request),
      },
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
