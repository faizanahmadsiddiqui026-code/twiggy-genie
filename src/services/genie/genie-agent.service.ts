import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  jsonSchema,
  stepCountIs,
  streamText,
  toUIMessageStream,
  tool,
  type LanguageModel,
  type LanguageModelUsage,
  type ToolSet,
  type UIMessage,
} from "ai";
import { HttpError } from "@/lib/errors";
import {
  acknowledgePendingHighValueCheckout,
  cancelPendingCheckout,
  createOrReplacePendingCheckout,
  executeWithPendingConfirmation,
  getActivePendingCheckout,
} from "@/services/genie/genie-confirmation.service";
import {
  createConversation,
  getConversationDetail,
  persistAssistantChatMessage,
  persistUserChatMessage,
} from "@/services/genie/genie-conversation.service";
import {
  connectGenieMcpSession,
  type GenieMcpSession,
} from "@/services/genie/genie-mcp.service";
import { buildGenieSystemPrompt } from "@/services/genie/genie-prompt.service";
import {
  assertGroqConfigured,
  isExplicitAffirmativeConfirmation,
  isExplicitHighValueAcknowledgement,
  redactSensitiveValue,
  sanitizeToolErrorMessage,
} from "@/services/genie/genie-safety.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type { GenieCartDto, PendingCheckoutSafeDto } from "@/types/genie";

export interface GenieAgentExecutionOptions {
  modelOverride?: LanguageModel;
  mcpUrl?: string;
  mcpFetch?: Parameters<typeof connectGenieMcpSession>[1] extends infer O
    ? O extends { fetch?: infer F }
      ? F
      : never
    : never;
}

export function buildAgentToolSet(params: {
  user: SafeUserWithProfile;
  sessionId: string;
  mcpSession: GenieMcpSession;
  userText: string;
}): ToolSet {
  const { user, sessionId, mcpSession, userText } = params;
  const explicitOrderConfirm = isExplicitAffirmativeConfirmation(userText);
  const explicitHighValueAck = isExplicitHighValueAcknowledgement(userText);
  let previewCreatedThisTurn = false;
  let highValueAckedThisTurn = false;

  const toolSet: ToolSet = {};

  for (const def of mcpSession.tools) {
    toolSet[def.name] = tool({
      description: def.description,
      inputSchema: jsonSchema<Record<string, unknown>>(def.inputSchema),
      execute: async (args) => {
        if (def.name === "preview_order") {
          const mcpRes = await mcpSession.callTool("preview_order", {});
          if (mcpRes.isError || !mcpRes.structuredContent) {
            throw new HttpError(
              mcpRes.errorMessage ?? "Unable to preview order.",
              400,
              { code: mcpRes.errorCode ?? "PREVIEW_ERROR" },
            );
          }

          const raw = mcpRes.structuredContent as {
            cartId: string;
            subtotal: number;
            deliveryCharge: number;
            total: number;
            confirmationId: string;
            confirmationExpiresAt: string;
            requiresHighValueAcknowledgement: boolean;
          };

          const pendingCheckout = await createOrReplacePendingCheckout({
            userId: user.id,
            sessionId,
            cartId: raw.cartId,
            rawConfirmationId: raw.confirmationId,
            subtotal: raw.subtotal,
            deliveryCharge: raw.deliveryCharge,
            totalAmount: raw.total,
            requiresHighValueAck: raw.requiresHighValueAcknowledgement,
            expiresAt: raw.confirmationExpiresAt,
          });
          previewCreatedThisTurn = true;

          return {
            ...(redactSensitiveValue(raw) as Record<string, unknown>),
            pendingCheckout,
          };
        }

        if (def.name === "place_order") {
          if (previewCreatedThisTurn) {
            throw new HttpError(
              "An order preview was just generated in this turn. Present the preview and wait for explicit user confirmation in the next step.",
              409,
              { code: "CONFIRMATION_REQUIRED" },
            );
          }

          const active = await getActivePendingCheckout(user.id, sessionId);

          if (!active) {
            throw new HttpError(
              "No active order preview exists. Call preview_order first and obtain explicit user confirmation.",
              409,
              { code: "PREVIEW_REQUIRED" },
            );
          }

          if (active.status === "HIGH_VALUE_ACK_REQUIRED") {
            if (!explicitHighValueAck) {
              throw new HttpError(
                "Orders exceeding ₹2,000 require explicit high-value acknowledgement first, followed by final confirmation.",
                409,
                { code: "HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED" },
              );
            }

            await acknowledgePendingHighValueCheckout(user, sessionId, active.id);
            highValueAckedThisTurn = true;
            throw new HttpError(
              "High-value acknowledgement recorded. Please ask the user for explicit final confirmation before calling place_order.",
              409,
              { code: "FINAL_CONFIRMATION_REQUIRED" },
            );
          }

          if (highValueAckedThisTurn || !explicitOrderConfirm) {
            throw new HttpError(
              "Explicit affirmative user confirmation is required before placing an order. Wait for clear approval such as 'yes, place the order' or the Confirm button.",
              409,
              { code: "CONFIRMATION_REQUIRED" },
            );
          }

          const { result, pendingCheckout } =
            await executeWithPendingConfirmation(
              user,
              sessionId,
              async (rawConfirmationId) => {
                const placedRes = await mcpSession.callTool("place_order", {
                  confirmationId: rawConfirmationId,
                });
                if (placedRes.isError || !placedRes.structuredContent) {
                  throw new HttpError(
                    placedRes.errorMessage ?? "Unable to place order.",
                    409,
                    { code: placedRes.errorCode ?? "ORDER_PLACEMENT_FAILED" },
                  );
                }
                return placedRes.structuredContent;
              },
              active.id,
            );

          return {
            ...(redactSensitiveValue(result) as Record<string, unknown>),
            pendingCheckout,
          };
        }

        const mcpRes = await mcpSession.callTool(def.name, args ?? {});
        if (mcpRes.isError) {
          throw new HttpError(
            mcpRes.errorMessage ?? `Tool ${def.name} failed.`,
            400,
            { code: mcpRes.errorCode ?? "TOOL_ERROR" },
          );
        }

        return redactSensitiveValue(
          mcpRes.structuredContent ?? { message: mcpRes.text },
        );
      },
    });
  }

  return toolSet;
}

const GROQ_REQUEST_TIMEOUT_MS = 45_000;

function createGroqChatModel(): LanguageModel {
  const { apiKey, modelName, baseURL } = assertGroqConfigured();
  const groqProvider = createOpenAICompatible({
    name: "groq",
    baseURL,
    apiKey,
    includeUsage: true,
    supportsStructuredOutputs: true,
    transformRequestBody: (args) => {
      if (!Array.isArray(args.messages)) {
        return args;
      }
      return {
        ...args,
        messages: args.messages.map((msg: Record<string, unknown>) => {
          if (msg && typeof msg === "object" && "reasoning_content" in msg) {
            const rest = { ...msg };
            delete rest.reasoning_content;
            return rest;
          }
          return msg;
        }),
      };
    },
    fetch: async (input, init) => {
      const timeoutSignal = AbortSignal.timeout(GROQ_REQUEST_TIMEOUT_MS);
      const signal = init?.signal
        ? AbortSignal.any([init.signal, timeoutSignal])
        : timeoutSignal;
      return fetch(input, { ...init, signal });
    },
  });
  return groqProvider.chatModel(modelName);
}

export async function runGenieChatTurn(params: {
  user: SafeUserWithProfile;
  conversationId?: string;
  incomingMessages: Array<{
    id?: string;
    role: "user" | "assistant" | "system";
    parts?: Array<{ type: string; [key: string]: unknown }>;
    content?: string;
  }>;
  options?: GenieAgentExecutionOptions;
}): Promise<{ conversationId: string; response: Response }> {
  const { user, incomingMessages, options } = params;

  const model = options?.modelOverride
    ? options.modelOverride
    : createGroqChatModel();

  let sessionId = params.conversationId;
  if (!sessionId) {
    const created = await createConversation(user.id);
    sessionId = created.id;
  }

  const latestIncoming = incomingMessages[incomingMessages.length - 1];
  const { plainText: userText } = await persistUserChatMessage({
    userId: user.id,
    sessionId,
    message: latestIncoming,
  });

  const detail = await getConversationDetail(user.id, sessionId);
  const historyForModel: Array<Omit<UIMessage, "id">> = detail.messages.map(
    (msg) => ({
      role: msg.role,
      parts: (msg.parts.length > 0
        ? msg.parts
        : [{ type: "text", text: msg.content }]) as UIMessage["parts"],
    }),
  );

  const mcpSession = await connectGenieMcpSession(user, {
    mcpUrl: options?.mcpUrl,
    fetch: options?.mcpFetch,
  });

  try {
    const toolSet = buildAgentToolSet({
      user,
      sessionId,
      mcpSession,
      userText,
    });

    const systemPrompt = buildGenieSystemPrompt(user, detail.pendingCheckout);
    const modelMessages = await convertToModelMessages(historyForModel, {
      tools: toolSet,
      ignoreIncompleteToolCalls: true,
    });

    const originalMessages: UIMessage[] = detail.messages.map((m) => ({
      id: m.id,
      role: m.role,
      parts: (m.parts.length > 0
        ? m.parts
        : [{ type: "text", text: m.content }]) as UIMessage["parts"],
    }));

    let capturedUsage: LanguageModelUsage | undefined;
    const configuredModelId = options?.modelOverride
      ? "test-override"
      : (process.env.GROQ_MODEL || "openai/gpt-oss-20b");

    const uiStream = createUIMessageStream<UIMessage>({
      originalMessages,
      onError: (err) => sanitizeToolErrorMessage(err),
      execute: async ({ writer }) => {
        const result = streamText({
          model,
          system: systemPrompt,
          messages: modelMessages,
          tools: toolSet,
          stopWhen: stepCountIs(8),
          onFinish: ({ totalUsage }) => {
            capturedUsage = totalUsage;
          },
        });

        writer.merge(
          toUIMessageStream({
            stream: result.stream,
            tools: toolSet,
            onError: (err) => sanitizeToolErrorMessage(err),
            redactToolErrors: false,
          }),
        );
      },
      onEnd: async ({ responseMessage }) => {
        try {
          if (responseMessage) {
            const assistantParts = Array.isArray(responseMessage.parts)
              ? responseMessage.parts
              : [];
            const assistantText = assistantParts
              .filter(
                (p): p is { type: "text"; text: string } =>
                  p.type === "text" && typeof p.text === "string",
              )
              .map((p) => p.text)
              .join("\n")
              .trim();

            await persistAssistantChatMessage({
              userId: user.id,
              sessionId,
              content: assistantText || "Tool step completed.",
              parts: assistantParts,
              metadata: {
                model: configuredModelId,
                ...(capturedUsage
                  ? {
                      usage: {
                        inputTokens: capturedUsage.inputTokens ?? null,
                        outputTokens: capturedUsage.outputTokens ?? null,
                        totalTokens:
                          capturedUsage.totalTokens ??
                          (capturedUsage.inputTokens !== undefined &&
                          capturedUsage.outputTokens !== undefined
                            ? capturedUsage.inputTokens +
                              capturedUsage.outputTokens
                            : null),
                      },
                    }
                  : {}),
              },
            });
          }
        } finally {
          await mcpSession.close();
        }
      },
    });

    return {
      conversationId: sessionId,
      response: createUIMessageStreamResponse({
        stream: uiStream,
        headers: {
          "X-Genie-Conversation-Id": sessionId,
          "Cache-Control": "no-store",
        },
      }),
    };
  } catch (error: unknown) {
    await mcpSession.close();
    throw error;
  }
}

export async function getGenieCartViaMcp(
  user: SafeUserWithProfile,
  options?: Pick<GenieAgentExecutionOptions, "mcpUrl" | "mcpFetch">,
): Promise<GenieCartDto> {
  const mcpSession = await connectGenieMcpSession(user, {
    mcpUrl: options?.mcpUrl,
    fetch: options?.mcpFetch,
  });

  try {
    const res = await mcpSession.callTool("view_cart", {});
    if (res.isError || !res.structuredContent) {
      throw new HttpError(
        res.errorMessage ?? "Unable to load cart from MCP.",
        502,
        { code: res.errorCode ?? "MCP_CART_ERROR" },
      );
    }
    return res.structuredContent as unknown as GenieCartDto;
  } finally {
    await mcpSession.close();
  }
}

export async function confirmGenieCheckoutAction(params: {
  user: SafeUserWithProfile;
  conversationId: string;
  action: "acknowledge_high_value" | "confirm_order" | "cancel_preview";
  pendingCheckoutId?: string;
  options?: Pick<GenieAgentExecutionOptions, "mcpUrl" | "mcpFetch">;
}): Promise<{
  status: string;
  pendingCheckout: PendingCheckoutSafeDto | null;
  order?: Record<string, unknown>;
  message: string;
}> {
  const { user, conversationId, action, pendingCheckoutId, options } = params;

  if (action === "cancel_preview") {
    const cancelled = await cancelPendingCheckout(
      user.id,
      conversationId,
      pendingCheckoutId,
    );
    const msg = "Order preview cancelled. No order was placed.";
    await persistAssistantChatMessage({
      userId: user.id,
      sessionId: conversationId,
      content: msg,
      parts: [{ type: "text", text: msg }],
    });
    return {
      status: "CANCELLED",
      pendingCheckout: cancelled,
      message: msg,
    };
  }

  if (action === "acknowledge_high_value") {
    const acked = await acknowledgePendingHighValueCheckout(
      user,
      conversationId,
      pendingCheckoutId,
    );
    const msg = `High-value order acknowledgement recorded for ₹${acked.totalAmount}. Please click Confirm Order to place your order.`;
    await persistAssistantChatMessage({
      userId: user.id,
      sessionId: conversationId,
      content: msg,
      parts: [{ type: "text", text: msg }],
    });
    return {
      status: acked.status,
      pendingCheckout: acked,
      message: msg,
    };
  }

  const mcpSession = await connectGenieMcpSession(user, {
    mcpUrl: options?.mcpUrl,
    fetch: options?.mcpFetch,
  });

  try {
    const { result, pendingCheckout } = await executeWithPendingConfirmation(
      user,
      conversationId,
      async (rawConfirmationId) => {
        const res = await mcpSession.callTool("place_order", {
          confirmationId: rawConfirmationId,
        });
        if (res.isError || !res.structuredContent) {
          throw new HttpError(
            res.errorMessage ?? "Unable to place order.",
            409,
            { code: res.errorCode ?? "ORDER_PLACEMENT_FAILED" },
          );
        }
        return redactSensitiveValue(res.structuredContent) as Record<
          string,
          unknown
        >;
      },
      pendingCheckoutId,
    );

    const orderId = String(result.orderId ?? "");
    const statusText = String(result.status ?? "PLACED");
    const msg = `Order ${orderId} has been placed (${statusText}).`;

    await persistAssistantChatMessage({
      userId: user.id,
      sessionId: conversationId,
      content: msg,
      parts: [
        {
          type: "tool-place_order",
          toolCallId: `confirm_${pendingCheckout.id}`,
          state: "output-available",
          input: {},
          output: result,
        },
        { type: "text", text: msg },
      ],
    });

    return {
      status: statusText,
      pendingCheckout,
      order: result,
      message: msg,
    };
  } finally {
    await mcpSession.close();
  }
}
