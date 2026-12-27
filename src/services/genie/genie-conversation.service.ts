import type { Prisma } from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getActivePendingCheckout } from "@/services/genie/genie-confirmation.service";
import {
  extractPlainTextFromUiMessage,
  redactSensitiveValue,
} from "@/services/genie/genie-safety.service";
import type {
  GenieConversationDetailDto,
  GenieConversationSummaryDto,
  GenieStoredMessageDto,
} from "@/types/genie";

const DEFAULT_CONVERSATION_TITLE = "New Chat";

function normalizeStoredParts(
  rawParts: unknown,
  fallbackContent: string,
): unknown[] {
  if (Array.isArray(rawParts)) {
    const validParts = rawParts.filter(
      (part) =>
        part !== null &&
        typeof part === "object" &&
        "type" in part &&
        typeof (part as { type?: unknown }).type === "string",
    );
    if (validParts.length > 0) {
      return validParts.map((part) => redactSensitiveValue(part));
    }
  }
  return fallbackContent ? [{ type: "text", text: fallbackContent }] : [];
}

function deriveTitleFromPrompt(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return DEFAULT_CONVERSATION_TITLE;
  }
  return cleaned.length > 64 ? `${cleaned.slice(0, 61)}...` : cleaned;
}

export async function listUserConversations(
  userId: string,
): Promise<GenieConversationSummaryDto[]> {
  const sessions = await prisma.chatSession.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
      _count: {
        select: { messages: true },
      },
    },
  });

  return sessions.map((session) => ({
    id: session.id,
    title: session.title,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
    messageCount: session._count.messages,
  }));
}

export async function createConversation(
  userId: string,
  title?: string,
): Promise<GenieConversationSummaryDto> {
  const created = await prisma.chatSession.create({
    data: {
      userId,
      title: title?.trim() || DEFAULT_CONVERSATION_TITLE,
    },
    include: {
      _count: { select: { messages: true } },
    },
  });

  return {
    id: created.id,
    title: created.title,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    messageCount: created._count.messages,
  };
}

export async function assertOwnedConversation(
  userId: string,
  sessionId: string,
) {
  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId },
  });
  if (!session) {
    throw new HttpError("Conversation not found.", 404, {
      code: "CONVERSATION_NOT_FOUND",
    });
  }
  return session;
}

export async function getConversationDetail(
  userId: string,
  sessionId: string,
): Promise<GenieConversationDetailDto> {
  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!session) {
    throw new HttpError("Conversation not found.", 404, {
      code: "CONVERSATION_NOT_FOUND",
    });
  }

  const messages: GenieStoredMessageDto[] = session.messages
    .filter((msg) => msg.role === "user" || msg.role === "assistant")
    .map((msg) => ({
      id: msg.id,
      role: msg.role as "user" | "assistant",
      content: msg.content,
      parts: normalizeStoredParts(msg.parts, msg.content),
      createdAt: msg.createdAt.toISOString(),
    }));

  const pendingCheckout = await getActivePendingCheckout(userId, session.id);

  return {
    conversation: {
      id: session.id,
      title: session.title,
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
      messageCount: messages.length,
    },
    messages,
    pendingCheckout,
  };
}

export async function deleteConversation(
  userId: string,
  sessionId: string,
): Promise<void> {
  const deleted = await prisma.chatSession.deleteMany({
    where: { id: sessionId, userId },
  });
  if (deleted.count === 0) {
    throw new HttpError("Conversation not found.", 404, {
      code: "CONVERSATION_NOT_FOUND",
    });
  }
}

export async function persistUserChatMessage(params: {
  userId: string;
  sessionId: string;
  message: {
    content?: string;
    parts?: Array<{ type: string; [key: string]: unknown }>;
  };
}): Promise<{ id: string; plainText: string }> {
  const session = await assertOwnedConversation(params.userId, params.sessionId);
  const plainText = extractPlainTextFromUiMessage(params.message);
  if (!plainText) {
    throw new HttpError("Message text cannot be empty.", 400, {
      code: "EMPTY_MESSAGE",
    });
  }

  const sanitizedParts = redactSensitiveValue(
    Array.isArray(params.message.parts) && params.message.parts.length > 0
      ? params.message.parts
      : [{ type: "text", text: plainText }],
  ) as Prisma.InputJsonValue;

  const updatedSession = await prisma.chatSession.update({
    where: { id: session.id },
    data: {
      title:
        session.title === DEFAULT_CONVERSATION_TITLE
          ? deriveTitleFromPrompt(plainText)
          : session.title,
      updatedAt: new Date(),
      messages: {
        create: {
          role: "user",
          content: plainText,
          parts: sanitizedParts,
        },
      },
    },
    select: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true },
      },
    },
  });

  return { id: updatedSession.messages[0].id, plainText };
}

export async function persistAssistantChatMessage(params: {
  userId: string;
  sessionId: string;
  content: string;
  parts: unknown[];
  metadata?: Record<string, unknown>;
}): Promise<{ id: string }> {
  await assertOwnedConversation(params.userId, params.sessionId);

  const sanitizedContent =
    (redactSensitiveValue(params.content) as string) ||
    "Action completed.";
  const sanitizedParts = redactSensitiveValue(
    params.parts.length > 0
      ? params.parts
      : [{ type: "text", text: sanitizedContent }],
  ) as Prisma.InputJsonValue;

  const updatedSession = await prisma.chatSession.update({
    where: { id: params.sessionId },
    data: {
      updatedAt: new Date(),
      messages: {
        create: {
          role: "assistant",
          content: sanitizedContent,
          parts: sanitizedParts,
          ...(params.metadata
            ? {
                metadata: redactSensitiveValue(
                  params.metadata,
                ) as Prisma.InputJsonValue,
              }
            : {}),
        },
      },
    },
    select: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true },
      },
    },
  });

  return { id: updatedSession.messages[0].id };
}
