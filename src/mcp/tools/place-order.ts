import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  placeOrderInputSchema,
  placeOrderOutputSchema,
  toMcpErrorResult,
  toMcpSuccessResult,
} from "@/mcp/schemas";
import { placeOrder } from "@/services/order.service";

export function registerPlaceOrderTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order using a valid, non-expired, unconsumed confirmationId returned from preview_order (or /api/orders/acknowledge-high-value for orders > ₹2,000).",
      inputSchema: placeOrderInputSchema,
      outputSchema: placeOrderOutputSchema,
    },
    async (args) => {
      try {
        const order = await placeOrder(context.user, args.confirmationId);

        const payload = {
          orderId: order.id,
          status: order.status,
          subtotal: order.subtotal,
          deliveryCharge: order.deliveryCharge,
          total: order.totalAmount,
          deliveryAddress: order.deliveryAddress,
          restaurant: {
            restaurantId: order.restaurant.id,
            restaurantName: order.restaurant.name,
            city: order.restaurant.city,
            cuisine: order.restaurant.cuisine,
          },
          createdAt: order.createdAt,
        };

        return toMcpSuccessResult(
          `Order ${payload.orderId} placed successfully with ${payload.restaurant.restaurantName} for ₹${payload.total}.`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
