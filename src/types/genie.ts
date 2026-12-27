import type { PendingCheckoutStatus } from "@/generated/prisma/client";
import type { SafeUserWithProfile } from "@/types/auth";

export const REQUIRED_GENIE_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type GenieToolName = (typeof REQUIRED_GENIE_TOOL_NAMES)[number];

export interface PendingCheckoutSafeDto {
  id: string;
  sessionId: string;
  cartId: string;
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
  requiresHighValueAck: boolean;
  highValueAcknowledged: boolean;
  status: PendingCheckoutStatus;
  expiresAt: string;
  createdAt: string;
}

export interface GenieConversationSummaryDto {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface GenieStoredMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  parts: unknown[];
  createdAt: string;
}

export interface GenieConversationDetailDto {
  conversation: GenieConversationSummaryDto;
  messages: GenieStoredMessageDto[];
  pendingCheckout: PendingCheckoutSafeDto | null;
}

export interface GenieCartItemDto {
  cartItemId: string;
  dishId: string;
  dishName: string;
  quantity: number;
  unitPrice: number;
  itemTotal: number;
}

export interface GenieCartDto {
  cartId: string | null;
  restaurant: {
    restaurantId: string;
    restaurantName: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
  } | null;
  items: GenieCartItemDto[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  defaultBudget: number | null;
  withinBudget: boolean;
  deliveryEta: {
    available: boolean;
    distanceKm?: number;
    prepMinutes?: number;
    travelMinutes?: number;
    bufferMinutes?: number;
    etaMinutes?: number;
    reason?: string;
  };
}

export interface GenieRestaurantCardDto {
  restaurantId: string;
  restaurantName: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  isOpen: boolean;
  openHours: string;
  untrustedDescription?: string;
  description?: string;
  deliveryEta: GenieCartDto["deliveryEta"];
}

export interface GenieDishCardDto {
  dishId: string;
  restaurantId: string;
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface GenieBootstrapDto {
  user: SafeUserWithProfile;
  conversations: GenieConversationSummaryDto[];
}
