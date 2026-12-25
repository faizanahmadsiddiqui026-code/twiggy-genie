import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  previewOrderInputSchema,
  previewOrderOutputSchema,
  toMcpErrorResult,
  toMcpSuccessResult,
} from "@/mcp/schemas";
import { previewOrder } from "@/services/order.service";

export function registerPreviewOrderTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Revalidate the active cart, recalculate prices and delivery ETA, and generate a short-lived checkout confirmation ID. Does not place the order.",
      inputSchema: previewOrderInputSchema,
      outputSchema: previewOrderOutputSchema,
    },
    async () => {
      try {
        const preview = await previewOrder(context.user);

        const nextStepNote = preview.requiresHighValueAcknowledgement
          ? `Order total ₹${preview.totalAmount} exceeds ₹${preview.highValueThreshold}. This preview confirmation is NOT placeable yet; user must explicitly acknowledge via POST /api/orders/acknowledge-high-value before calling place_order.`
          : `Order preview ready (₹${preview.totalAmount}). Ask the user to confirm, then call place_order with the confirmationId before ${preview.confirmationExpiresAt}.`;

        const payload = {
          orderPlaced: false as const,
          cartId: preview.cartId,
          restaurant: {
            restaurantId: preview.restaurant.id,
            restaurantName: preview.restaurant.name,
            city: preview.restaurant.city,
            cuisine: preview.restaurant.cuisine,
            isOpen: preview.restaurant.is_open,
          },
          items: preview.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dishName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            itemTotal: item.lineTotal,
          })),
          subtotal: preview.subtotal,
          deliveryCharge: preview.deliveryCharge,
          total: preview.totalAmount,
          deliveryAddress: preview.deliveryAddress,
          deliveryEta: preview.deliveryEta,
          confirmationId: preview.confirmationId,
          confirmationExpiresAt: preview.confirmationExpiresAt,
          requiresHighValueAcknowledgement:
            preview.requiresHighValueAcknowledgement,
          highValueThreshold: preview.highValueThreshold,
          nextStepNote,
        };

        return toMcpSuccessResult(nextStepNote, payload);
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
