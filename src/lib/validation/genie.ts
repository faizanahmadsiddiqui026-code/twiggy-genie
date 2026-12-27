import { z } from "zod";

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

export const genieUiPartSchema = z
  .object({
    type: z.string().min(1).max(120),
  })
  .passthrough();

export const genieIncomingMessageSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    role: z.enum(["user", "assistant", "system"]),
    parts: z.array(genieUiPartSchema).max(50).optional(),
    content: z.string().max(4000).optional(),
  })
  .passthrough();

export const genieChatRequestSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(64).optional(),
    id: z.string().trim().min(1).max(64).optional(),
    messages: z.array(genieIncomingMessageSchema).min(1).max(60),
  })
  .refine(
    (data) => {
      const last = data.messages[data.messages.length - 1];
      return last?.role === "user";
    },
    { message: "The latest message in a chat request must be from the user." },
  );

export const genieConfirmActionSchema = z.object({
  conversationId: z.string().trim().min(1).max(64),
  pendingCheckoutId: z.string().trim().min(1).max(64).optional(),
  action: z.enum([
    "acknowledge_high_value",
    "confirm_order",
    "cancel_preview",
  ]),
});
