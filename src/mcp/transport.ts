import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { HttpError } from "@/lib/errors";
import { authenticateMcpRequest } from "@/mcp/auth";
import { createTwiggyMcpServer } from "@/mcp/server";

export async function handleMcpHttpRequest(
  request: Request,
): Promise<Response> {
  let context;
  try {
    context = await authenticateMcpRequest(request);
  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return Response.json(
        {
          error: error.message,
          code: error.code ?? "AUTHENTICATION_REQUIRED",
        },
        {
          status: error.status,
          headers: {
            "WWW-Authenticate": "Bearer",
            "Cache-Control": "no-store",
          },
        },
      );
    }
    return Response.json(
      { error: "Authentication failed.", code: "AUTHENTICATION_REQUIRED" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const server = createTwiggyMcpServer(context);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);

  try {
    const response = await transport.handleRequest(request);
    if (request.method !== "GET") {
      await server.close();
    } else {
      request.signal.addEventListener(
        "abort",
        () => {
          void server.close();
        },
        { once: true },
      );
    }
    return response;
  } catch {
    await server.close();
    return Response.json(
      { error: "MCP transport error.", code: "MCP_TRANSPORT_ERROR" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
