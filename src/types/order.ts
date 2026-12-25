import type { OrderStatus } from "@/generated/prisma/client";
import type { DeliveryEtaResult } from "@/types/commerce";

export interface OrderPreviewItemDto {
  dishId: string;
  dishName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  prepMinutes: number;
}

export interface OrderPreviewRestaurantDto {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  open_hours: string;
  is_open: boolean;
}

export interface OrderPreviewDto {
  cartId: string;
  restaurant: OrderPreviewRestaurantDto;
  items: OrderPreviewItemDto[];
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
  deliveryAddress: string;
  deliveryEta: DeliveryEtaResult;
  confirmationId: string;
  confirmationExpiresAt: string;
  requiresHighValueAcknowledgement: boolean;
  highValueThreshold: number;
}

export interface HighValueAcknowledgementDto {
  confirmationId: string;
  confirmationExpiresAt: string;
  totalAmount: number;
  highValueAcknowledged: true;
  requiresHighValueAcknowledgement: true;
}

export interface OrderItemDto {
  id: string;
  dishId: string;
  dishName: string;
  quantity: number;
  priceSnapshot: number;
  lineTotal: number;
}

export interface OrderStatusHistoryDto {
  id: string;
  orderId: string;
  previousStatus: OrderStatus | null;
  newStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderDto {
  id: string;
  userId: string;
  cartId: string;
  restaurant: OrderPreviewRestaurantDto;
  items: OrderItemDto[];
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
  deliveryAddress: string;
  status: OrderStatus;
  statusChangedAt: string;
  deliveryEta: DeliveryEtaResult;
  statusHistory: OrderStatusHistoryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CancelOrderResponseDto {
  order: OrderDto;
  message: string;
}

export interface OrderSimulationTransitionDto {
  orderId: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
}

export interface OrderSimulationSummaryDto {
  ordersChecked: number;
  ordersAdvanced: number;
  ordersSkipped: number;
  errors: { orderId: string; error: string }[];
  advanced: OrderSimulationTransitionDto[];
}
