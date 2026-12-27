import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  type StreamableHTTPClientTransportOptions,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  BEARER_TOKEN_PREFIX,
  createApiToken,
  revokeApiToken,
} from "@/lib/auth/tokens";
import { getServerEnv } from "@/lib/env";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { SafeUserWithProfile } from "@/types/auth";
import {
  REQUIRED_GENIE_TOOL_NAMES,
  type GenieToolName,
} from "@/types/genie";

export interface DiscoveredMcpTool {
  name: GenieToolName;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolExecutionResult {
  isError: boolean;
  text: string;
  structuredContent?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

export interface GenieMcpSession {
  tools: DiscoveredMcpTool[];
  callTool: (
    name: GenieToolName,
    args: Record<string, unknown>,
  ) => Promise<McpToolExecutionResult>;
  close: () => Promise<void>;
}

const EPHEMERAL_MCP_TOKEN_TTL_MS = 5 * 60 * 1000;

export function resolveMcpEndpointUrl(request?: Request): string {
  const env = getServerEnv();
  if (env.MCP_SERVER_URL) {
    return env.MCP_SERVER_URL;
  }
  if (request) {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.hostname === "localhost" || reqUrl.hostname === "127.0.0.1") {
        return `${reqUrl.origin}/mcp`;
      }
    } catch {
      // Fallback to APP_URL
    }
  }
  return `${env.APP_URL.replace(/\/$/, "")}/mcp`;
}

function parseErrorPayload(text: string): {
  code?: string;
  message?: string;
} {
  try {
    const parsed = JSON.parse(text) as { code?: unknown; message?: unknown };
    return {
      code: typeof parsed.code === "string" ? parsed.code : undefined,
      message: typeof parsed.message === "string" ? parsed.message : undefined,
    };
  } catch {
    return {};
  }
}

export async function connectGenieMcpSession(
  user: SafeUserWithProfile,
  options?: {
    mcpUrl?: string;
    fetch?: StreamableHTTPClientTransportOptions["fetch"];
  },
): Promise<GenieMcpSession> {
  const existingUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true },
  });
  if (!existingUser) {
    throw new HttpError("Authenticated user not found.", 401, {
      code: "AUTHENTICATION_REQUIRED",
    });
  }

  // Mint a short-lived user-scoped MCP bearer credential (never returned to browser or model)
  const ephemeral = await createApiToken(user.id, {
    expiresAt: new Date(Date.now() + EPHEMERAL_MCP_TOKEN_TTL_MS),
    prefix: BEARER_TOKEN_PREFIX,
  });

  const mcpUrl = options?.mcpUrl ?? resolveMcpEndpointUrl();
  const client = new Client({
    name: "twiggy-genie-web-agent",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        authorization: `Bearer ${ephemeral.token}`,
      },
    },
    ...(options?.fetch ? { fetch: options.fetch } : {}),
  });

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await Promise.allSettled([
      transport.close(),
      client.close(),
      revokeApiToken(ephemeral.id, user.id),
    ]);
  };

  try {
    await client.connect(transport);
    const listed = await client.listTools();

    const byName = new Map(listed.tools.map((t) => [t.name, t]));
    const discoveredTools: DiscoveredMcpTool[] = [];

    for (const requiredName of REQUIRED_GENIE_TOOL_NAMES) {
      const def = byName.get(requiredName);
      if (!def) {
        throw new HttpError(
          `Remote MCP server is missing required tool: ${requiredName}`,
          502,
          { code: "MCP_TOOL_MISSING" },
        );
      }
      discoveredTools.push({
        name: requiredName,
        description: def.description ?? requiredName,
        inputSchema: def.inputSchema as unknown as Record<string, unknown>,
      });
    }

    const callTool = async (
      name: GenieToolName,
      args: Record<string, unknown>,
    ): Promise<McpToolExecutionResult> => {
      if (!REQUIRED_GENIE_TOOL_NAMES.includes(name)) {
        throw new HttpError(`Unsupported MCP tool: ${name}`, 400, {
          code: "UNSUPPORTED_TOOL",
        });
      }

      const rawResult = await client.callTool({
        name,
        arguments: args,
      });

      const contentArray = Array.isArray(rawResult.content)
        ? (rawResult.content as Array<{ type?: unknown; text?: unknown }>)
        : [];
      const text = contentArray
        .filter((part) => part.type === "text" && typeof part.text === "string")
        .map((part) => part.text as string)
        .join("\n");

      if (rawResult.isError === true) {
        const err = parseErrorPayload(text);
        return {
          isError: true,
          text,
          errorCode: err.code ?? "TOOL_ERROR",
          errorMessage: err.message ?? (text || "Tool execution failed."),
        };
      }

      return {
        isError: false,
        text,
        structuredContent:
          rawResult.structuredContent &&
          typeof rawResult.structuredContent === "object"
            ? (rawResult.structuredContent as Record<string, unknown>)
            : undefined,
      };
    };

    return {
      tools: discoveredTools,
      callTool,
      close,
    };
  } catch (error: unknown) {
    await close();
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(
      "Unable to connect to the Twiggy MCP server.",
      502,
      { code: "MCP_UNAVAILABLE" },
    );
  }
}
