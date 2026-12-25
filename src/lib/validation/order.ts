import { z } from "zod";

export const confirmationPayloadSchema = z.object({
  confirmationId: z
    .string()
    .trim()
    .min(1, "confirmationId is required.")
    .max(256),
});

export const orderIdParamSchema = z
  .string()
  .trim()
  .min(1, "Order ID is required.")
  .max(64);

export const ordersListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const simulatorBodySchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
});

export type ConfirmationPayloadInput = z.infer<
  typeof confirmationPayloadSchema
>;
export type OrdersListQuery = z.infer<typeof ordersListQuerySchema>;
