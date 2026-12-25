import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { HttpError } from "@/lib/errors";
import type { CartResponseDto } from "@/types/commerce";

export const deliveryEtaOutputSchema = z.object({
  available: z.boolean(),
  reason: z.string().optional(),
  distanceKm: z.number().nullable(),
  prepMinutes: z.number().nullable(),
  travelMinutes: z.number().nullable(),
  deliveryBufferMinutes: z.number(),
  averageSpeedKmPerHour: z.number(),
  etaMinutes: z.number().nullable(),
});

// 1. search_restaurants
export const searchRestaurantsInputSchema = z.object({
  city: z.string().trim().min(1).max(80).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  minRating: z.number().min(0).max(5).optional(),
  maxPriceBand: z.number().int().min(1).max(4).optional(),
  maxDeliveryMinutes: z.number().int().positive().max(300).optional(),
  query: z.string().trim().min(1).max(100).optional(),
});

export const searchRestaurantsOutputSchema = z.object({
  cityUsed: z.string(),
  totalMatches: z.number().int(),
  restaurants: z.array(
    z.object({
      restaurantId: z.string(),
      restaurantName: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      priceBand: z.number().int(),
      isOpen: z.boolean(),
      openHours: z.string(),
      deliveryEta: deliveryEtaOutputSchema,
      distanceKm: z.number().nullable(),
      untrustedDescription: z.string(),
    }),
  ),
});

// 2. get_menu
export const getMenuInputSchema = z.object({
  restaurantId: z.string().trim().min(1).max(32),
  maxPrice: z.number().int().positive().max(100000).optional(),
  spiceLevel: z.number().int().min(0).max(5).optional(),
  jainFriendly: z.boolean().optional(),
});

export const getMenuOutputSchema = z.object({
  restaurant: z.object({
    restaurantId: z.string(),
    restaurantName: z.string(),
    city: z.string(),
    cuisine: z.string(),
    isOpen: z.boolean(),
    openHours: z.string(),
    untrustedDescription: z.string(),
  }),
  appliedProfileRestrictions: z.object({
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: z.array(z.string()),
  }),
  dishes: z.array(
    z.object({
      dishId: z.string(),
      restaurantId: z.string(),
      name: z.string(),
      vegType: z.enum(["veg", "egg", "nonveg"]),
      jainFriendly: z.boolean(),
      spiceLevel: z.number().int(),
      allergens: z.array(z.string()),
      price: z.number().int(),
      prepMinutes: z.number().int(),
      rating: z.number(),
    }),
  ),
  totalEligibleDishes: z.number().int(),
});

// Cart item shared shape
const mcpCartOutputShape = {
  cartId: z.string().nullable(),
  restaurant: z
    .object({
      restaurantId: z.string(),
      restaurantName: z.string(),
      city: z.string(),
      cuisine: z.string(),
      isOpen: z.boolean(),
      openHours: z.string(),
    })
    .nullable(),
  items: z.array(
    z.object({
      cartItemId: z.string(),
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
      itemTotal: z.number().int(),
    }),
  ),
  itemCount: z.number().int(),
  totalQuantity: z.number().int(),
  subtotal: z.number().int(),
  defaultBudget: z.number().int().nullable(),
  withinBudget: z.boolean().nullable(),
  deliveryEta: deliveryEtaOutputSchema.nullable(),
};

// 3. add_to_cart
export const addToCartInputSchema = z.object({
  dishId: z.string().trim().min(1).max(32),
  quantity: z.number().int().min(1).max(50).default(1),
});

export const addToCartOutputSchema = z.object(mcpCartOutputShape);

// 4. view_cart
export const viewCartInputSchema = z.object({});
export const viewCartOutputSchema = z.object(mcpCartOutputShape);

// 5. preview_order
export const previewOrderInputSchema = z.object({});

export const previewOrderOutputSchema = z.object({
  orderPlaced: z.literal(false),
  cartId: z.string(),
  restaurant: z.object({
    restaurantId: z.string(),
    restaurantName: z.string(),
    city: z.string(),
    cuisine: z.string(),
    isOpen: z.boolean(),
  }),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
      itemTotal: z.number().int(),
    }),
  ),
  subtotal: z.number().int(),
  deliveryCharge: z.number().int(),
  total: z.number().int(),
  deliveryAddress: z.string(),
  deliveryEta: deliveryEtaOutputSchema,
  confirmationId: z.string(),
  confirmationExpiresAt: z.string(),
  requiresHighValueAcknowledgement: z.boolean(),
  highValueThreshold: z.number().int(),
  nextStepNote: z.string(),
});

// 6. place_order
export const placeOrderInputSchema = z.object({
  confirmationId: z.string().trim().min(1).max(256),
});

export const placeOrderOutputSchema = z.object({
  orderId: z.string(),
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  subtotal: z.number().int(),
  deliveryCharge: z.number().int(),
  total: z.number().int(),
  deliveryAddress: z.string(),
  restaurant: z.object({
    restaurantId: z.string(),
    restaurantName: z.string(),
    city: z.string(),
    cuisine: z.string(),
  }),
  createdAt: z.string(),
});

// 7. track_order
export const trackOrderInputSchema = z.object({
  orderId: z.string().trim().min(1).max(64),
});

export const trackOrderOutputSchema = z.object({
  orderId: z.string(),
  currentStatus: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  restaurant: z.object({
    restaurantId: z.string(),
    restaurantName: z.string(),
    city: z.string(),
    cuisine: z.string(),
  }),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
      itemTotal: z.number().int(),
    }),
  ),
  total: z.number().int(),
  deliveryAddress: z.string(),
  deliveryEta: deliveryEtaOutputSchema,
  statusHistory: z.array(
    z.object({
      id: z.string(),
      previousStatus: z
        .enum([
          "PLACED",
          "ACCEPTED",
          "PREPARING",
          "OUT_FOR_DELIVERY",
          "DELIVERED",
          "CANCELLED",
        ])
        .nullable(),
      newStatus: z.enum([
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "CANCELLED",
      ]),
      note: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// 8. cancel_order
export const cancelOrderInputSchema = z.object({
  orderId: z.string().trim().min(1).max(64),
});

export const cancelOrderOutputSchema = z.object({
  orderId: z.string(),
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  message: z.string(),
  updatedAt: z.string(),
});

/**
 * Quotes database text as inert untrusted data to defend against prompt injections
 * embedded in restaurant or dish descriptions.
 */
export function formatUntrustedText(raw: string): string {
  return `[UNTRUSTED_DATA: ${JSON.stringify(raw)}]`;
}

export function mapErrorToMcpCode(error: HttpError): string {
  switch (error.code) {
    case "AUTH_ERROR":
    case "AUTHENTICATION_REQUIRED":
      return "AUTHENTICATION_REQUIRED";
    case "RESTAURANT_NOT_FOUND":
      return "RESTAURANT_NOT_FOUND";
    case "DISH_NOT_FOUND":
      return "DISH_NOT_FOUND";
    case "DISH_INELIGIBLE": {
      const reasons = Array.isArray(error.details)
        ? error.details.join(" ").toLowerCase()
        : error.message.toLowerCase();
      return reasons.includes("allergen")
        ? "ALLERGEN_VIOLATION"
        : "DISH_NOT_ELIGIBLE";
    }
    case "RESTAURANT_CLOSED":
      return "RESTAURANT_CLOSED";
    case "MIXED_RESTAURANT_CART":
      return "CART_RESTAURANT_CONFLICT";
    case "EMPTY_CART":
      return "EMPTY_CART";
    case "CONFIRMATION_EXPIRED":
      return "CONFIRMATION_EXPIRED";
    case "CONFIRMATION_NOT_FOUND":
    case "CONFIRMATION_INVALIDATED":
    case "CONFIRMATION_ALREADY_CONSUMED":
    case "CART_CHANGED_AFTER_PREVIEW":
    case "FORBIDDEN_CONFIRMATION":
    case "MISSING_CONFIRMATION_ID":
      return "CONFIRMATION_INVALID";
    case "HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED":
      return "HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED";
    case "ORDER_NOT_FOUND":
    case "FORBIDDEN_ORDER_ACCESS":
      return "ORDER_NOT_FOUND";
    case "ORDER_ALREADY_DELIVERED":
    case "ORDER_ALREADY_CANCELLED":
    case "ORDER_CANCELLATION_NOT_PERMITTED":
      return "ORDER_CANNOT_BE_CANCELLED";
    default:
      return error.code ?? "TOOL_ERROR";
  }
}

export function toMcpSuccessResult<T extends Record<string, unknown>>(
  summaryText: string,
  structuredContent: T,
): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: `${summaryText}\n\n${JSON.stringify(structuredContent, null, 2)}`,
      },
    ],
    structuredContent,
  };
}

export function formatMcpCart(cart: CartResponseDto) {
  return {
    cartId: cart.id,
    restaurant: cart.restaurant
      ? {
          restaurantId: cart.restaurant.id,
          restaurantName: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          isOpen: cart.restaurant.is_open,
          openHours: cart.restaurant.open_hours,
        }
      : null,
    items: cart.items.map((item) => ({
      cartItemId: item.id,
      dishId: item.dishId,
      dishName: item.dish.name,
      quantity: item.quantity,
      unitPrice: item.priceSnapshot,
      itemTotal: item.lineTotal,
    })),
    itemCount: cart.itemCount,
    totalQuantity: cart.totalQuantity,
    subtotal: cart.subtotal,
    defaultBudget: cart.defaultBudget,
    withinBudget: cart.withinBudget,
    deliveryEta: cart.deliveryEta,
  };
}

export function toMcpErrorResult(error: unknown): CallToolResult {
  if (error instanceof HttpError) {
    const code = mapErrorToMcpCode(error);
    const safeMessage =
      error.code === "FORBIDDEN_ORDER_ACCESS"
        ? "Order not found."
        : error.message;
    const payload = {
      code,
      message: safeMessage,
      ...(error.details !== undefined ? { details: error.details } : {}),
    };
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(payload) }],
    };
  }

  const fallback = {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred while executing the tool.",
  };
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify(fallback) }],
  };
}
