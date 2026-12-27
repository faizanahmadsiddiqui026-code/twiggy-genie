import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  addToCartInputSchema,
  addToCartOutputSchema,
  formatMcpCart,
  toMcpErrorResult,
  toMcpSuccessResult,
} from "@/mcp/schemas";
import { addCartItem } from "@/services/cart.service";

export function registerAddToCartTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "add_to_cart",
    {
      title: "Add Item to Cart",
      description:
        "Add an eligible dish to the authenticated user's active cart after enforcing open-restaurant, dietary, allergen, single-restaurant, and DB price rules.",
      inputSchema: addToCartInputSchema,
      outputSchema: addToCartOutputSchema,
    },
    async (args) => {
      try {
        const cart = await addCartItem(context.user, {
          dishId: args.dishId,
          quantity: args.quantity ?? 1,
        });
        const payload = formatMcpCart(cart);

        return toMcpSuccessResult(
          `Updated cart (${payload.totalQuantity} item(s), subtotal ₹${payload.subtotal}).`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
