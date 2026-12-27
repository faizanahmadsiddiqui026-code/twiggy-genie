"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { GenieInput } from "@/components/genie/GenieInput";
import { GenieMessage } from "@/components/genie/GenieMessage";
import { GenieSuggestions } from "@/components/genie/GenieSuggestions";
import { GenieTypingIndicator } from "@/components/genie/GenieTypingIndicator";
import { GenieWelcome } from "@/components/genie/GenieWelcome";
import { ensureCsrfToken } from "@/lib/client/csrf";
import type { SafeUserWithProfile } from "@/types/auth";
import type { PendingCheckoutSafeDto } from "@/types/genie";

interface GenieChatProps {
  chatKey: string;
  user: SafeUserWithProfile;
  initialMessages: UIMessage[];
  activeConversationId: string | null;
  activePendingCheckout: PendingCheckoutSafeDto | null;
  onConversationResolved: (conversationId: string) => void;
  onTurnFinished: () => Promise<void>;
  onConfirmAction: (
    action: "acknowledge_high_value" | "confirm_order" | "cancel_preview",
    pendingCheckoutId?: string,
  ) => Promise<void>;
  confirmLoading?: boolean;
  externalPromptSignal?: { id: number; text: string } | null;
}

export function GenieChat({
  chatKey,
  user,
  initialMessages,
  activeConversationId,
  activePendingCheckout,
  onConversationResolved,
  onTurnFinished,
  onConfirmAction,
  confirmLoading = false,
  externalPromptSignal = null,
}: GenieChatProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastExternalIdRef = useRef<number | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<UIMessage>({
        api: "/api/genie/chat",
        credentials: "same-origin",
        headers: async () => ({
          "x-csrf-token": await ensureCsrfToken(),
        }),
        prepareSendMessagesRequest: ({ messages, body }) => ({
          body: {
            ...(body ?? {}),
            messages,
          },
        }),
        fetch: async (input, init) => {
          const response = await fetch(input, init);
          const resolvedId = response.headers.get("X-Genie-Conversation-Id");
          if (resolvedId) {
            onConversationResolved(resolvedId);
          }
          if (!response.ok) {
            let errMessage = "Unable to reach Genie right now.";
            try {
              const payload = (await response.clone().json()) as {
                error?: string;
              };
              if (payload.error) {
                errMessage = payload.error;
              }
            } catch {
              // Keep fallback message
            }
            throw new Error(errMessage);
          }
          return response;
        },
      }),
    [onConversationResolved],
  );

  const {
    messages,
    sendMessage,
    stop,
    status,
    error,
    clearError,
  } = useChat<UIMessage>({
    id: chatKey,
    messages: initialMessages,
    transport,
    onFinish: () => {
      void onTurnFinished();
    },
  });

  const isStreaming = status === "submitted" || status === "streaming";

  const handleSendText = useCallback(
    async (text: string) => {
      clearError();
      await sendMessage(
        { text },
        {
          body: {
            conversationId: activeConversationId ?? undefined,
          },
        },
      );
    },
    [clearError, sendMessage, activeConversationId],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    if (
      externalPromptSignal &&
      externalPromptSignal.id !== lastExternalIdRef.current &&
      !isStreaming
    ) {
      lastExternalIdRef.current = externalPromptSignal.id;
      void handleSendText(externalPromptSignal.text);
    }
  }, [externalPromptSignal, isStreaming, handleSendText]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 ? (
            <div className="space-y-6">
              <GenieWelcome
                userName={user.name}
                city={user.city}
                diet={user.preference?.diet ?? "veg"}
                allergens={user.preference?.allergens ?? []}
                defaultBudget={user.preference?.defaultBudget ?? null}
              />
              <GenieSuggestions
                disabled={isStreaming}
                onSelectPrompt={(prompt) => void handleSendText(prompt)}
              />
            </div>
          ) : null}

          {messages.map((message) => (
            <GenieMessage
              key={message.id}
              message={message}
              activePendingCheckout={activePendingCheckout}
              onQuickPrompt={(prompt) => void handleSendText(prompt)}
              onConfirmAction={onConfirmAction}
              onRefreshPreview={() =>
                void handleSendText("Preview my order for checkout.")
              }
              busy={isStreaming}
              confirmLoading={confirmLoading}
            />
          ))}

          {isStreaming ? <GenieTypingIndicator /> : null}

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              <span>{error.message}</span>
              <button
                type="button"
                onClick={() => clearError()}
                className="rounded-full border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          <div ref={bottomRef} />
        </div>
      </div>

      <GenieInput
        isStreaming={isStreaming}
        onStop={() => void stop()}
        onSend={handleSendText}
      />
    </div>
  );
}
