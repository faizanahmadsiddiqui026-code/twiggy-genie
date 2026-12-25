import type {
  Cart,
  CartItem,
  Dish,
  Prisma,
  Restaurant,
  UserPreference,
} from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type {
  AddCartItemInput,
  UpdateCartItemInput,
} from "@/lib/validation/commerce";
import { calculateDeliveryEta } from "@/services/delivery.service";
import { formatDishDto } from "@/services/dish.service";
import { isDishEligibleForUser } from "@/services/eligibility.service";
import { invalidateCartConfirmations } from "@/services/order-confirmation.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type { CartResponseDto } from "@/types/commerce";

type CartWithItems = Cart & {
  items: (CartItem & {
    dish: Dish & {
      restaurant: Restaurant;
    };
  })[];
};

const CART_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      dish: {
        include: {
          restaurant: true,
        },
      },
    },
  },
} satisfies Prisma.CartInclude;

function formatCartResponse(
  cart: CartWithItems | null,
  user: SafeUserWithProfile,
  defaultBudget: number | null,
): CartResponseDto {
  if (!cart || cart.items.length === 0) {
    return {
      id: cart?.id ?? null,
      status: cart?.status ?? "ACTIVE",
      restaurant: null,
      items: [],
      itemCount: 0,
      totalQuantity: 0,
      subtotal: 0,
      defaultBudget,
      withinBudget: defaultBudget !== null ? true : null,
      deliveryEta: null,
    };
  }

  const restaurant = cart.items[0]!.dish.restaurant;
  let totalQuantity = 0;
  let subtotal = 0;
  let maxPrepMinutes = 0;

  const items = cart.items.map((item) => {
    const lineTotal = item.priceSnapshot * item.quantity;
    totalQuantity += item.quantity;
    subtotal += lineTotal;
    maxPrepMinutes = Math.max(maxPrepMinutes, item.dish.prepMinutes);

    return {
      id: item.id,
      cartId: item.cartId,
      dishId: item.dishId,
      quantity: item.quantity,
      priceSnapshot: item.priceSnapshot,
      lineTotal,
      dish: formatDishDto(item.dish),
    };
  });

  const deliveryEta = calculateDeliveryEta({
    restaurant: {
      latitude: restaurant.latitude,
      longitude: restaurant.longitude,
    },
    user: {
      latitude: user.latitude,
      longitude: user.longitude,
    },
    prepMinutes: maxPrepMinutes,
  });

  return {
    id: cart.id,
    status: cart.status,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      open_hours: restaurant.openHours,
    },
    items,
    itemCount: items.length,
    totalQuantity,
    subtotal,
    defaultBudget,
    withinBudget: defaultBudget !== null ? subtotal <= defaultBudget : null,
    deliveryEta,
  };
}

function assertDishSafeForCart(
  dish: Dish & { restaurant: Restaurant },
  preference: UserPreference | null,
): void {
  if (!dish.restaurant.isOpen) {
    throw new HttpError(
      `Restaurant "${dish.restaurant.name}" is currently closed and cannot accept orders.`,
      409,
      { code: "RESTAURANT_CLOSED" },
    );
  }

  if (!Number.isInteger(dish.price) || dish.price <= 0) {
    throw new HttpError("Dish does not have a valid positive price.", 422, {
      code: "INVALID_DISH_PRICE",
    });
  }

  if (preference) {
    const eligibility = isDishEligibleForUser(dish, {
      diet: preference.diet,
      allergens: preference.allergens,
    });
    if (!eligibility.eligible) {
      throw new HttpError(
        eligibility.reasons[0] ?? "Dish violates your dietary or allergen preferences.",
        422,
        {
          code: "DISH_INELIGIBLE",
          details: eligibility.reasons,
        },
      );
    }
  }
}

export async function getActiveCart(
  user: SafeUserWithProfile,
): Promise<CartResponseDto> {
  const [cart, preference] = await Promise.all([
    prisma.cart.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      include: CART_INCLUDE,
      orderBy: { updatedAt: "desc" },
    }),
    prisma.userPreference.findUnique({
      where: { userId: user.id },
    }),
  ]);

  return formatCartResponse(
    cart,
    user,
    preference?.defaultBudget ?? user.preference?.defaultBudget ?? null,
  );
}

export async function addCartItem(
  user: SafeUserWithProfile,
  input: AddCartItemInput,
): Promise<CartResponseDto> {
  return prisma.$transaction(
    async (tx) => {
      const preference = await tx.userPreference.findUnique({
        where: { userId: user.id },
      });
      const dish = await tx.dish.findUnique({
        where: { id: input.dishId },
        include: { restaurant: true },
      });

      if (!dish) {
        throw new HttpError(`Dish "${input.dishId}" not found.`, 404, {
          code: "DISH_NOT_FOUND",
        });
      }

      assertDishSafeForCart(dish, preference);

      let cart = await tx.cart.findFirst({
        where: { userId: user.id, status: "ACTIVE" },
        include: CART_INCLUDE,
        orderBy: { updatedAt: "desc" },
      });

      if (!cart) {
        cart = await tx.cart.create({
          data: {
            userId: user.id,
            status: "ACTIVE",
          },
          include: CART_INCLUDE,
        });
      }

      // Single-restaurant cart rule
      const existingRestaurantId = cart.items[0]?.dish.restaurantId;
      if (existingRestaurantId && existingRestaurantId !== dish.restaurantId) {
        throw new HttpError(
          `Your cart already contains items from ${cart.items[0]!.dish.restaurant.name} (${existingRestaurantId}). Clear existing items before adding dishes from ${dish.restaurant.name} (${dish.restaurantId}).`,
          409,
          {
            code: "MIXED_RESTAURANT_CART",
            details: {
              existingRestaurantId,
              requestedRestaurantId: dish.restaurantId,
            },
          },
        );
      }

      const existingItem = cart.items.find((item) => item.dishId === dish.id);
      if (existingItem) {
        const nextQuantity = existingItem.quantity + input.quantity;
        if (nextQuantity > 50) {
          throw new HttpError("Quantity cannot exceed 50 per item.", 400, {
            code: "MAX_QUANTITY_EXCEEDED",
          });
        }
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: {
            quantity: nextQuantity,
            priceSnapshot: dish.price,
          },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            dishId: dish.id,
            quantity: input.quantity,
            priceSnapshot: dish.price,
          },
        });
      }

      const updatedCart = await tx.cart.findUnique({
        where: { id: cart.id },
        include: CART_INCLUDE,
      });

      await invalidateCartConfirmations(cart.id, tx);

      return formatCartResponse(
        updatedCart,
        user,
        preference?.defaultBudget ?? null,
      );
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function updateCartItemQuantity(
  user: SafeUserWithProfile,
  cartItemId: string,
  input: UpdateCartItemInput,
): Promise<CartResponseDto> {
  return prisma.$transaction(
    async (tx) => {
      const existingItem = await tx.cartItem.findUnique({
        where: { id: cartItemId },
        include: {
          cart: true,
          dish: { include: { restaurant: true } },
        },
      });
      const preference = await tx.userPreference.findUnique({
        where: { userId: user.id },
      });

      if (!existingItem) {
        throw new HttpError(`Cart item "${cartItemId}" not found.`, 404, {
          code: "CART_ITEM_NOT_FOUND",
        });
      }

      if (existingItem.cart.userId !== user.id) {
        throw new HttpError("Forbidden: cart item belongs to another user.", 403, {
          code: "FORBIDDEN_CART_ACCESS",
        });
      }

      if (existingItem.cart.status !== "ACTIVE") {
        throw new HttpError("Cannot modify a non-active cart.", 409, {
          code: "CART_NOT_ACTIVE",
        });
      }

      assertDishSafeForCart(existingItem.dish, preference);

      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: {
          quantity: input.quantity,
          priceSnapshot: existingItem.dish.price,
        },
      });

      const updatedCart = await tx.cart.findUnique({
        where: { id: existingItem.cartId },
        include: CART_INCLUDE,
      });

      await invalidateCartConfirmations(existingItem.cartId, tx);

      return formatCartResponse(
        updatedCart,
        user,
        preference?.defaultBudget ?? null,
      );
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function removeCartItem(
  user: SafeUserWithProfile,
  cartItemId: string,
): Promise<CartResponseDto> {
  return prisma.$transaction(
    async (tx) => {
      const existingItem = await tx.cartItem.findUnique({
        where: { id: cartItemId },
        include: { cart: true },
      });
      const preference = await tx.userPreference.findUnique({
        where: { userId: user.id },
      });

      if (!existingItem) {
        throw new HttpError(`Cart item "${cartItemId}" not found.`, 404, {
          code: "CART_ITEM_NOT_FOUND",
        });
      }

      if (existingItem.cart.userId !== user.id) {
        throw new HttpError("Forbidden: cart item belongs to another user.", 403, {
          code: "FORBIDDEN_CART_ACCESS",
        });
      }

      if (existingItem.cart.status !== "ACTIVE") {
        throw new HttpError("Cannot modify a non-active cart.", 409, {
          code: "CART_NOT_ACTIVE",
        });
      }

      await tx.cartItem.delete({
        where: { id: existingItem.id },
      });

      const updatedCart = await tx.cart.findUnique({
        where: { id: existingItem.cartId },
        include: CART_INCLUDE,
      });

      await invalidateCartConfirmations(existingItem.cartId, tx);

      return formatCartResponse(
        updatedCart,
        user,
        preference?.defaultBudget ?? null,
      );
    },
    { maxWait: 10000, timeout: 30000 },
  );
}
