import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  formatMcpCart,
  toMcpErrorResult,
  toMcpSuccessResult,
  viewCartInputSchema,
  viewCartOutputSchema,
} from "@/mcp/schemas";
import { getActiveCart } from "@/services/cart.service";

export function registerViewCartTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the authenticated user's active cart, items, unit prices, subtotal, and default budget comparison.",
      inputSchema: viewCartInputSchema,
      outputSchema: viewCartOutputSchema,
    },
    async () => {
      try {
        const cart = await getActiveCart(context.user);
        const payload = formatMcpCart(cart);

        return toMcpSuccessResult(
          payload.items.length === 0
            ? "Your active cart is currently empty."
            : `Cart has ${payload.totalQuantity} item(s) from ${payload.restaurant?.restaurantName ?? "restaurant"} totaling ₹${payload.subtotal}.`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
