import type {
  Cart,
  CartItem,
  Dish,
  Order,
  OrderItem,
  OrderStatusHistory,
  Prisma,
  Restaurant,
} from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import {
  canCancelOrder,
  isValidOrderStatusTransition,
  ORDER_STATUS_MESSAGES,
  ORDER_STATUS_TRANSITIONS,
} from "@/lib/order-status";
import { prisma } from "@/lib/prisma";
import { calculateDeliveryEta } from "@/services/delivery.service";
import { isDishEligibleForUser } from "@/services/eligibility.service";
import {
  assertConfirmationOwnershipAndFreshness,
  claimConfirmationRecord,
  computeCartSnapshotHash,
  createPreviewConfirmationRecord,
  generateRawConfirmationId,
  getConfirmationExpiryDate,
  hashConfirmationId,
  HIGH_VALUE_ORDER_THRESHOLD,
  lockConfirmationByRawId,
} from "@/services/order-confirmation.service";
import {
  isOrderReadyForNextTransition,
  syncOrderLifecycleByTimestamps,
} from "@/services/order-simulator.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type { DeliveryEtaResult, PaginationMeta } from "@/types/commerce";
import type {
  CancelOrderResponseDto,
  HighValueAcknowledgementDto,
  OrderDto,
  OrderPreviewDto,
  OrderPreviewItemDto,
} from "@/types/order";

export {
  canCancelOrder,
  isValidOrderStatusTransition,
  ORDER_STATUS_MESSAGES,
  ORDER_STATUS_TRANSITIONS,
};

type ActiveCartFull = Cart & {
  items: (CartItem & {
    dish: Dish & {
      restaurant: Restaurant;
    };
  })[];
};

type OrderWithRelations = Order & {
  restaurant: Restaurant;
  items: (OrderItem & {
    dish: Dish;
  })[];
  statusHistory: OrderStatusHistory[];
};

const ORDER_INCLUDE = {
  restaurant: true,
  items: {
    include: { dish: true },
    orderBy: { createdAt: "asc" as const },
  },
  statusHistory: {
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.OrderInclude;

interface EvaluatedCart {
  cart: ActiveCartFull;
  restaurant: Restaurant;
  items: OrderPreviewItemDto[];
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
  deliveryAddress: string;
  deliveryEta: DeliveryEtaResult;
  cartSnapshotHash: string;
}

async function evaluateActiveCartForCheckout(
  tx: Prisma.TransactionClient,
  user: SafeUserWithProfile,
): Promise<EvaluatedCart> {
  const freshUser = await tx.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      address: true,
      latitude: true,
      longitude: true,
    },
  });

  if (!freshUser) {
    throw new HttpError("Authenticated user not found.", 404, {
      code: "USER_NOT_FOUND",
    });
  }

  const preference = await tx.userPreference.findUnique({
    where: { userId: user.id },
  });

  const cart = await tx.cart.findFirst({
    where: { userId: user.id, status: "ACTIVE" },
    orderBy: { updatedAt: "desc" },
    include: {
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          dish: {
            include: { restaurant: true },
          },
        },
      },
    },
  });

  if (!cart || cart.items.length === 0) {
    throw new HttpError("Your active cart is empty.", 400, {
      code: "EMPTY_CART",
    });
  }

  const restaurant = cart.items[0]!.dish.restaurant;
  if (!restaurant.isOpen) {
    throw new HttpError(
      `Restaurant "${restaurant.name}" is currently closed and cannot accept orders.`,
      409,
      { code: "RESTAURANT_CLOSED" },
    );
  }

  let subtotal = 0;
  let maxPrepMinutes = 0;
  const previewItems: OrderPreviewItemDto[] = [];

  for (const item of cart.items) {
    if (item.dish.restaurantId !== restaurant.id) {
      throw new HttpError(
        "Cart contains dishes from multiple restaurants.",
        409,
        { code: "MIXED_RESTAURANT_CART" },
      );
    }

    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new HttpError("Cart contains an invalid item quantity.", 400, {
        code: "INVALID_QUANTITY",
      });
    }

    if (!Number.isInteger(item.dish.price) || item.dish.price <= 0) {
      throw new HttpError(
        `Dish "${item.dish.name}" has an invalid price.`,
        422,
        { code: "INVALID_DISH_PRICE" },
      );
    }

    if (preference) {
      const eligibility = isDishEligibleForUser(item.dish, {
        diet: preference.diet,
        allergens: preference.allergens,
      });
      if (!eligibility.eligible) {
        throw new HttpError(
          `Dish "${item.dish.name}" is no longer eligible: ${eligibility.reasons.join(" ")}`,
          422,
          {
            code: "DISH_INELIGIBLE",
            details: eligibility.reasons,
          },
        );
      }
    }

    const unitPrice = item.dish.price;
    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;
    maxPrepMinutes = Math.max(maxPrepMinutes, item.dish.prepMinutes);

    previewItems.push({
      dishId: item.dish.id,
      dishName: item.dish.name,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
      prepMinutes: item.dish.prepMinutes,
    });
  }

  const deliveryCharge = 0;
  const totalAmount = subtotal + deliveryCharge;
  const deliveryEta = calculateDeliveryEta({
    restaurant: {
      latitude: restaurant.latitude,
      longitude: restaurant.longitude,
    },
    user: {
      latitude: freshUser.latitude,
      longitude: freshUser.longitude,
    },
    prepMinutes: maxPrepMinutes,
  });

  const cartSnapshotHash = computeCartSnapshotHash({
    userId: freshUser.id,
    cartId: cart.id,
    restaurantId: restaurant.id,
    items: previewItems.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
    subtotal,
    deliveryCharge,
    totalAmount,
  });

  return {
    cart,
    restaurant,
    items: previewItems,
    subtotal,
    deliveryCharge,
    totalAmount,
    deliveryAddress: freshUser.address,
    deliveryEta,
    cartSnapshotHash,
  };
}

export function formatOrderDto(
  order: OrderWithRelations,
  userCoords: { latitude: number | null; longitude: number | null },
): OrderDto {
  let maxPrepMinutes = 0;
  const items = order.items.map((item) => {
    maxPrepMinutes = Math.max(maxPrepMinutes, item.dish.prepMinutes);
    return {
      id: item.id,
      dishId: item.dishId,
      dishName: item.dish.name,
      quantity: item.quantity,
      priceSnapshot: item.priceSnapshot,
      lineTotal: item.priceSnapshot * item.quantity,
    };
  });

  return {
    id: order.id,
    userId: order.userId,
    cartId: order.cartId,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      cuisine: order.restaurant.cuisine,
      open_hours: order.restaurant.openHours,
      is_open: order.restaurant.isOpen,
    },
    items,
    subtotal: order.subtotal,
    deliveryCharge: order.deliveryCharge,
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    status: order.status,
    statusChangedAt: order.statusChangedAt.toISOString(),
    deliveryEta: calculateDeliveryEta({
      restaurant: {
        latitude: order.restaurant.latitude,
        longitude: order.restaurant.longitude,
      },
      user: userCoords,
      prepMinutes: maxPrepMinutes > 0 ? maxPrepMinutes : null,
    }),
    statusHistory: order.statusHistory.map((entry) => ({
      id: entry.id,
      orderId: entry.orderId,
      previousStatus: entry.previousStatus,
      newStatus: entry.newStatus,
      note: entry.note,
      createdAt: entry.createdAt.toISOString(),
    })),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export async function previewOrder(
  user: SafeUserWithProfile,
): Promise<OrderPreviewDto> {
  return prisma.$transaction(
    async (tx) => {
      const evaluated = await evaluateActiveCartForCheckout(tx, user);

      const confirmation = await createPreviewConfirmationRecord(tx, {
        userId: user.id,
        cartId: evaluated.cart.id,
        cartSnapshotHash: evaluated.cartSnapshotHash,
        subtotal: evaluated.subtotal,
        deliveryCharge: evaluated.deliveryCharge,
        totalAmount: evaluated.totalAmount,
      });

      return {
        cartId: evaluated.cart.id,
        restaurant: {
          id: evaluated.restaurant.id,
          name: evaluated.restaurant.name,
          city: evaluated.restaurant.city,
          cuisine: evaluated.restaurant.cuisine,
          open_hours: evaluated.restaurant.openHours,
          is_open: evaluated.restaurant.isOpen,
        },
        items: evaluated.items,
        subtotal: evaluated.subtotal,
        deliveryCharge: evaluated.deliveryCharge,
        totalAmount: evaluated.totalAmount,
        deliveryAddress: evaluated.deliveryAddress,
        deliveryEta: evaluated.deliveryEta,
        confirmationId: confirmation.rawConfirmationId,
        confirmationExpiresAt: confirmation.expiresAt.toISOString(),
        requiresHighValueAcknowledgement:
          confirmation.requiresHighValueAcknowledgement,
        highValueThreshold: HIGH_VALUE_ORDER_THRESHOLD,
      };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function acknowledgeHighValueOrder(
  user: SafeUserWithProfile,
  rawConfirmationId: string,
): Promise<HighValueAcknowledgementDto> {
  return prisma.$transaction(
    async (tx) => {
      const existing = await lockConfirmationByRawId(tx, rawConfirmationId);
      assertConfirmationOwnershipAndFreshness(existing, user.id);

      if (
        !existing.requiresHighValueAck ||
        existing.totalAmount <= HIGH_VALUE_ORDER_THRESHOLD
      ) {
        throw new HttpError(
          "This order does not require high-value acknowledgement.",
          400,
          { code: "HIGH_VALUE_ACK_NOT_REQUIRED" },
        );
      }

      if (existing.isPlaceable && existing.highValueAckAt !== null) {
        throw new HttpError(
          "This high-value order has already been acknowledged.",
          409,
          { code: "ALREADY_ACKNOWLEDGED" },
        );
      }

      const evaluated = await evaluateActiveCartForCheckout(tx, user);

      if (
        existing.cartId !== evaluated.cart.id ||
        existing.cartSnapshotHash !== evaluated.cartSnapshotHash ||
        existing.totalAmount !== evaluated.totalAmount
      ) {
        await tx.orderConfirmation.update({
          where: { id: existing.id },
          data: { invalidatedAt: new Date() },
        });
        throw new HttpError(
          "Your cart or item prices changed since preview. Please request a new order preview.",
          409,
          { code: "CART_CHANGED_AFTER_PREVIEW" },
        );
      }

      const now = new Date();
      await claimConfirmationRecord(tx, existing.id, { highValueAckAt: now });

      const finalRawConfirmationId = generateRawConfirmationId();
      const finalExpiresAt = getConfirmationExpiryDate();

      await tx.orderConfirmation.create({
        data: {
          confirmationId: hashConfirmationId(finalRawConfirmationId),
          userId: user.id,
          cartId: evaluated.cart.id,
          cartSnapshotHash: evaluated.cartSnapshotHash,
          subtotal: evaluated.subtotal,
          deliveryCharge: evaluated.deliveryCharge,
          totalAmount: evaluated.totalAmount,
          requiresHighValueAck: true,
          highValueAckAt: now,
          isPlaceable: true,
          expiresAt: finalExpiresAt,
        },
      });

      return {
        confirmationId: finalRawConfirmationId,
        confirmationExpiresAt: finalExpiresAt.toISOString(),
        totalAmount: evaluated.totalAmount,
        highValueAcknowledged: true,
        requiresHighValueAcknowledgement: true,
      };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function placeOrder(
  user: SafeUserWithProfile,
  rawConfirmationId: string,
): Promise<OrderDto> {
  return prisma.$transaction(
    async (tx) => {
      const confirmation = await lockConfirmationByRawId(tx, rawConfirmationId);
      assertConfirmationOwnershipAndFreshness(confirmation, user.id);

      if (
        !confirmation.isPlaceable ||
        (confirmation.totalAmount > HIGH_VALUE_ORDER_THRESHOLD &&
          confirmation.highValueAckAt === null)
      ) {
        throw new HttpError(
          `Orders exceeding ₹${HIGH_VALUE_ORDER_THRESHOLD} require explicit acknowledgement via /api/orders/acknowledge-high-value before placement.`,
          409,
          { code: "HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED" },
        );
      }

      const evaluated = await evaluateActiveCartForCheckout(tx, user);

      if (
        confirmation.cartId !== evaluated.cart.id ||
        confirmation.cartSnapshotHash !== evaluated.cartSnapshotHash ||
        confirmation.totalAmount !== evaluated.totalAmount
      ) {
        throw new HttpError(
          "Your cart or item prices changed after preview. Please request a new order preview.",
          409,
          { code: "CART_CHANGED_AFTER_PREVIEW" },
        );
      }

      await claimConfirmationRecord(tx, confirmation.id);

      const cartClaim = await tx.cart.updateMany({
        where: {
          id: evaluated.cart.id,
          userId: user.id,
          status: "ACTIVE",
        },
        data: {
          status: "CHECKED_OUT",
        },
      });

      if (cartClaim.count !== 1) {
        throw new HttpError("Active cart was already checked out.", 409, {
          code: "CART_ALREADY_CHECKED_OUT",
        });
      }

      const now = new Date();
      const createdOrder = await tx.order.create({
        data: {
          userId: user.id,
          restaurantId: evaluated.restaurant.id,
          cartId: evaluated.cart.id,
          subtotal: evaluated.subtotal,
          deliveryCharge: evaluated.deliveryCharge,
          totalAmount: evaluated.totalAmount,
          deliveryAddress: evaluated.deliveryAddress,
          status: "PLACED",
          statusChangedAt: now,
          items: {
            create: evaluated.items.map((item) => ({
              dishId: item.dishId,
              quantity: item.quantity,
              priceSnapshot: item.unitPrice,
            })),
          },
          statusHistory: {
            create: {
              previousStatus: null,
              newStatus: "PLACED",
              note: ORDER_STATUS_MESSAGES.PLACED,
              createdAt: now,
            },
          },
        },
        include: ORDER_INCLUDE,
      });

      return formatOrderDto(createdOrder, {
        latitude: user.latitude,
        longitude: user.longitude,
      });
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function listUserOrders(
  user: SafeUserWithProfile,
  options?: { page?: number; limit?: number },
): Promise<{
  orders: OrderDto[];
  pagination: PaginationMeta;
}> {
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.OrderWhereInput = { userId: user.id };

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: ORDER_INCLUDE,
      skip,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);

  const now = new Date();
  const readyOrderIds = orders
    .filter((order) =>
      isOrderReadyForNextTransition(order.status, order.statusChangedAt, now),
    )
    .map((order) => order.id);

  let resolvedOrders = orders;
  if (readyOrderIds.length > 0) {
    await Promise.all(
      readyOrderIds.map((id) => syncOrderLifecycleByTimestamps(id, { now })),
    );
    resolvedOrders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: ORDER_INCLUDE,
      skip,
      take: limit,
    });
  }

  return {
    orders: resolvedOrders.map((order) =>
      formatOrderDto(order, {
        latitude: user.latitude,
        longitude: user.longitude,
      }),
    ),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getUserOrderById(
  user: SafeUserWithProfile,
  orderId: string,
): Promise<OrderDto> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: ORDER_INCLUDE,
  });

  // Return 404 for both missing orders and orders owned by other users to prevent ID disclosure
  if (!order || order.userId !== user.id) {
    throw new HttpError(`Order "${orderId}" not found.`, 404, {
      code: "ORDER_NOT_FOUND",
    });
  }

  const now = new Date();
  let resolvedOrder = order;
  if (isOrderReadyForNextTransition(order.status, order.statusChangedAt, now)) {
    await syncOrderLifecycleByTimestamps(order.id, { now });
    resolvedOrder =
      (await prisma.order.findUnique({
        where: { id: order.id },
        include: ORDER_INCLUDE,
      })) ?? order;
  }

  return formatOrderDto(resolvedOrder, {
    latitude: user.latitude,
    longitude: user.longitude,
  });
}

export async function cancelUserOrder(
  user: SafeUserWithProfile,
  orderId: string,
): Promise<CancelOrderResponseDto> {
  return prisma.$transaction(
    async (tx) => {
      // Lock order row to serialize against concurrent simulator ticks or duplicate cancellations
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${orderId}
        FOR UPDATE
      `;

      const existing = await tx.order.findUnique({
        where: { id: orderId },
        include: ORDER_INCLUDE,
      });

      if (!existing) {
        throw new HttpError(`Order "${orderId}" not found.`, 404, {
          code: "ORDER_NOT_FOUND",
        });
      }

      if (existing.userId !== user.id) {
        throw new HttpError("Forbidden: order belongs to another user.", 403, {
          code: "FORBIDDEN_ORDER_ACCESS",
        });
      }

      if (existing.status === "CANCELLED") {
        throw new HttpError("Order is already cancelled.", 409, {
          code: "ORDER_ALREADY_CANCELLED",
        });
      }

      if (existing.status === "DELIVERED") {
        throw new HttpError("Delivered orders cannot be cancelled.", 409, {
          code: "ORDER_ALREADY_DELIVERED",
        });
      }

      if (
        !canCancelOrder(existing.status) ||
        !isValidOrderStatusTransition(existing.status, "CANCELLED")
      ) {
        throw new HttpError(
          `Orders in "${existing.status}" status cannot be cancelled once preparation or delivery has begun.`,
          409,
          { code: "ORDER_CANCELLATION_NOT_PERMITTED" },
        );
      }

      const now = new Date();

      const updatedCount = await tx.order.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
        },
        data: {
          status: "CANCELLED",
          statusChangedAt: now,
        },
      });

      if (updatedCount.count !== 1) {
        throw new HttpError(
          "Order status changed concurrently; please refresh.",
          409,
          { code: "CONCURRENT_ORDER_UPDATE" },
        );
      }

      // Ensure initial PLACED entry exists if order predated Phase 7, then record CANCELLED
      if (existing.statusHistory.length === 0) {
        await tx.orderStatusHistory.createMany({
          data: [
            {
              orderId: existing.id,
              previousStatus: null,
              newStatus: "PLACED",
              note: ORDER_STATUS_MESSAGES.PLACED,
              createdAt: existing.createdAt,
            },
          ],
          skipDuplicates: true,
        });
      }

      await tx.orderStatusHistory.createMany({
        data: [
          {
            orderId: existing.id,
            previousStatus: existing.status,
            newStatus: "CANCELLED",
            note: ORDER_STATUS_MESSAGES.CANCELLED,
            createdAt: now,
          },
        ],
        skipDuplicates: true,
      });

      const updated = await tx.order.findUniqueOrThrow({
        where: { id: existing.id },
        include: ORDER_INCLUDE,
      });

      return {
        order: formatOrderDto(updated, {
          latitude: user.latitude,
          longitude: user.longitude,
        }),
        message: "Order cancelled successfully.",
      };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}
