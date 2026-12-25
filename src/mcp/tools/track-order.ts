import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  toMcpErrorResult,
  toMcpSuccessResult,
  trackOrderInputSchema,
  trackOrderOutputSchema,
} from "@/mcp/schemas";
import { getUserOrderById } from "@/services/order.service";

export function registerTrackOrderTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track an order owned by the authenticated user, returning items, current status, status history, and delivery ETA.",
      inputSchema: trackOrderInputSchema,
      outputSchema: trackOrderOutputSchema,
    },
    async (args) => {
      try {
        const order = await getUserOrderById(context.user, args.orderId);

        const payload = {
          orderId: order.id,
          currentStatus: order.status,
          restaurant: {
            restaurantId: order.restaurant.id,
            restaurantName: order.restaurant.name,
            city: order.restaurant.city,
            cuisine: order.restaurant.cuisine,
          },
          items: order.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dishName,
            quantity: item.quantity,
            unitPrice: item.priceSnapshot,
            itemTotal: item.lineTotal,
          })),
          total: order.totalAmount,
          deliveryAddress: order.deliveryAddress,
          deliveryEta: order.deliveryEta,
          statusHistory: order.statusHistory.map((entry) => ({
            id: entry.id,
            previousStatus: entry.previousStatus,
            newStatus: entry.newStatus,
            note: entry.note,
            createdAt: entry.createdAt,
          })),
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
        };

        return toMcpSuccessResult(
          `Order ${payload.orderId} is currently ${payload.currentStatus}.`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
