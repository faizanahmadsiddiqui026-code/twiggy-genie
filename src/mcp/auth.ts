import { extractBearerToken } from "@/lib/auth/server";
import { authenticateBearerToken } from "@/lib/auth/tokens";
import { HttpError } from "@/lib/errors";
import { createMcpUserContext, type McpUserContext } from "@/mcp/context";

/**
 * Authenticates an incoming MCP HTTP request strictly via Authorization: Bearer <token>.
 * Never logs raw tokens or personal user details.
 */
export async function authenticateMcpRequest(
  request: Request,
): Promise<McpUserContext> {
  const bearerToken = extractBearerToken(request);
  if (!bearerToken) {
    throw new HttpError("Authentication required: missing Bearer token.", 401, {
      code: "AUTHENTICATION_REQUIRED",
    });
  }

  const user = await authenticateBearerToken(bearerToken);
  if (!user) {
    throw new HttpError(
      "Authentication failed: invalid, expired, or revoked Bearer token.",
      401,
      { code: "AUTHENTICATION_REQUIRED" },
    );
  }

  return createMcpUserContext(user);
}
