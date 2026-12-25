import type { Dish, Prisma, Restaurant } from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { DishSearchQuery } from "@/lib/validation/commerce";
import { calculateDeliveryEta } from "@/services/delivery.service";
import {
  buildDishDietaryWhere,
  filterEligibleDishes,
  isDishEligibleForUser,
  resolveEffectiveDietaryConstraints,
} from "@/services/eligibility.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type {
  DishDto,
  DishWithRestaurantDto,
  EligibilityResult,
  PaginationMeta,
} from "@/types/commerce";

export function formatDishDto(dish: Dish): DishDto {
  return {
    id: dish.id,
    restaurant_id: dish.restaurantId,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prepMinutes,
    rating: dish.rating,
  };
}

export function formatDishWithRestaurant(
  dish: Dish & { restaurant: Restaurant },
  user?: SafeUserWithProfile | null,
): DishWithRestaurantDto {
  return {
    ...formatDishDto(dish),
    restaurant: {
      id: dish.restaurant.id,
      name: dish.restaurant.name,
      city: dish.restaurant.city,
      cuisine: dish.restaurant.cuisine,
      rating: dish.restaurant.rating,
      open_hours: dish.restaurant.openHours,
      is_open: dish.restaurant.isOpen,
      price_band: dish.restaurant.priceBand,
      latitude: dish.restaurant.latitude,
      longitude: dish.restaurant.longitude,
    },
    deliveryEta: calculateDeliveryEta({
      restaurant: {
        latitude: dish.restaurant.latitude,
        longitude: dish.restaurant.longitude,
      },
      user: user
        ? { latitude: user.latitude, longitude: user.longitude }
        : null,
      prepMinutes: dish.prepMinutes,
    }),
  };
}

export async function searchDishes(
  query: DishSearchQuery,
  user?: SafeUserWithProfile | null,
): Promise<{
  dishes: DishWithRestaurantDto[];
  pagination: PaginationMeta;
}> {
  const userProfile = user?.preference
    ? { diet: user.preference.diet, allergens: user.preference.allergens }
    : null;

  const effectiveConstraints = resolveEffectiveDietaryConstraints(userProfile, {
    diet: query.diet,
    allergens: query.allergens,
    jainFriendly: query.jainFriendly,
  });

  const restaurantFilter: Prisma.RestaurantWhereInput = {
    isOpen: true,
    ...(query.city
      ? { city: { equals: query.city, mode: "insensitive" } }
      : {}),
    ...(query.cuisine
      ? { cuisine: { contains: query.cuisine, mode: "insensitive" } }
      : {}),
  };

  const where: Prisma.DishWhereInput = {
    ...buildDishDietaryWhere(effectiveConstraints),
    restaurant: restaurantFilter,
    ...(query.restaurantId ? { restaurantId: query.restaurantId } : {}),
    ...(query.maxPrice !== undefined ? { price: { lte: query.maxPrice } } : {}),
    ...(query.minRating !== undefined ? { rating: { gte: query.minRating } } : {}),
    ...(query.spiceLevel !== undefined ? { spiceLevel: query.spiceLevel } : {}),
    ...(query.maxPrepMinutes !== undefined
      ? { prepMinutes: { lte: query.maxPrepMinutes } }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [rows, total] = await Promise.all([
    prisma.dish.findMany({
      where,
      include: { restaurant: true },
      orderBy: [{ rating: "desc" }, { price: "asc" }, { id: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.dish.count({ where }),
  ]);

  const safeRows = userProfile ? filterEligibleDishes(rows, userProfile) : rows;

  return {
    dishes: safeRows.map((row) => formatDishWithRestaurant(row, user)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getDishById(
  dishId: string,
  user?: SafeUserWithProfile | null,
): Promise<{
  dish: DishWithRestaurantDto;
  eligibility: EligibilityResult | null;
}> {
  const row = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!row) {
    throw new HttpError(`Dish "${dishId}" not found.`, 404, {
      code: "DISH_NOT_FOUND",
    });
  }

  const eligibility = user?.preference
    ? isDishEligibleForUser(row, {
        diet: user.preference.diet,
        allergens: user.preference.allergens,
      })
    : null;

  return {
    dish: formatDishWithRestaurant(row, user),
    eligibility,
  };
}
