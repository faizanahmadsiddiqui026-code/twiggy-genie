import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpUserContext } from "@/mcp/context";
import {
  formatUntrustedText,
  getMenuInputSchema,
  getMenuOutputSchema,
  toMcpErrorResult,
  toMcpSuccessResult,
} from "@/mcp/schemas";
import { getRestaurantMenu } from "@/services/restaurant.service";

export function registerGetMenuTool(
  server: McpServer,
  context: McpUserContext,
): void {
  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Retrieve a restaurant's menu strictly filtered by the authenticated user's mandatory dietary restrictions and allergen exclusions, plus optional restrictive filters.",
      inputSchema: getMenuInputSchema,
      outputSchema: getMenuOutputSchema,
    },
    async (args) => {
      try {
        const result = await getRestaurantMenu(
          args.restaurantId,
          {
            maxPrice: args.maxPrice ?? undefined,
            spiceLevel: args.spiceLevel ?? undefined,
            jainFriendly: args.jainFriendly ?? undefined,
            sortBy: "rating",
            page: 1,
            limit: 15,
          },
          context.user,
        );

        const payload = {
          restaurant: {
            restaurantId: result.restaurant.id,
            restaurantName: result.restaurant.name,
            city: result.restaurant.city,
            cuisine: result.restaurant.cuisine,
            isOpen: result.restaurant.is_open,
            openHours: result.restaurant.open_hours,
            untrustedDescription: formatUntrustedText(
              result.restaurant.description,
            ),
          },
          appliedProfileRestrictions: {
            diet: context.diet,
            allergens: context.allergens,
          },
          dishes: result.dishes.map((d) => ({
            dishId: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          })),
          totalEligibleDishes: result.pagination.total,
        };

        return toMcpSuccessResult(
          `Loaded ${payload.dishes.length} eligible dish(es) for ${payload.restaurant.restaurantName} (${payload.restaurant.isOpen ? "OPEN" : "CLOSED"}).`,
          payload,
        );
      } catch (error: unknown) {
        return toMcpErrorResult(error);
      }
    },
  );
}
