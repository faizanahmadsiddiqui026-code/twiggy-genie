import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  cancelOrderInputSchema,
  cancelOrderOutputSchema,
  toMcpErrorResult,
  toMcpSuccessResult,
} from "@/mcp/schemas";
import { cancelUserOrder } from "@/services/order.service";

export function registerCancelOrderTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order owned by the authenticated user if it is still in PLACED or ACCEPTED status.",
      inputSchema: cancelOrderInputSchema,
      outputSchema: cancelOrderOutputSchema,
    },
    async (args) => {
      try {
        const result = await cancelUserOrder(context.user, args.orderId);

        const payload = {
          orderId: result.order.id,
          status: result.order.status,
          message: result.message,
          updatedAt: result.order.updatedAt,
        };

        return toMcpSuccessResult(
          `Order ${payload.orderId} status is now ${payload.status}.`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
