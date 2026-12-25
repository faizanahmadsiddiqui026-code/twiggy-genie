import type { CartStatus, DietType, VegType } from "@/generated/prisma/client";

export interface DeliveryEtaAvailable {
  available: true;
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  deliveryBufferMinutes: number;
  averageSpeedKmPerHour: number;
  etaMinutes: number;
}

export interface DeliveryEtaUnavailable {
  available: false;
  reason: string;
  distanceKm: null;
  prepMinutes: number | null;
  travelMinutes: null;
  deliveryBufferMinutes: number;
  averageSpeedKmPerHour: number;
  etaMinutes: null;
}

export type DeliveryEtaResult = DeliveryEtaAvailable | DeliveryEtaUnavailable;

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export interface UserDietaryProfile {
  diet: DietType;
  allergens: string[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface RestaurantDto {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  latitude: number;
  longitude: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  estimated_prep_minutes: number | null;
  deliveryEta: DeliveryEtaResult;
}

export interface RestaurantMenuSummaryDto {
  totalDishes: number;
  vegCount: number;
  eggCount: number;
  nonvegCount: number;
  jainFriendlyCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  minPrepMinutes: number | null;
}

export interface DishDto {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishWithRestaurantDto extends DishDto {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
    latitude: number;
    longitude: number;
  };
  deliveryEta: DeliveryEtaResult;
}

export interface CartItemDto {
  id: string;
  cartId: string;
  dishId: string;
  quantity: number;
  priceSnapshot: number;
  lineTotal: number;
  dish: DishDto;
}

export interface CartResponseDto {
  id: string | null;
  status: CartStatus;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
  } | null;
  items: CartItemDto[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  defaultBudget: number | null;
  withinBudget: boolean | null;
  deliveryEta: DeliveryEtaResult | null;
}
