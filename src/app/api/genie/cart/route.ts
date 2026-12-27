import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/lib/auth/server";
import { getGenieCartViaMcp } from "@/services/genie/genie-agent.service";
import { resolveMcpEndpointUrl } from "@/services/genie/genie-mcp.service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser(request);
    const cart = await getGenieCartViaMcp(user, {
      mcpUrl: resolveMcpEndpointUrl(request),
    });

    return NextResponse.json(
      { cart },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
