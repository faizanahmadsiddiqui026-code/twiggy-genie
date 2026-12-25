import type { Prisma, Restaurant } from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type {
  MenuQuery,
  RestaurantSearchQuery,
} from "@/lib/validation/commerce";
import {
  calculateDeliveryEta,
  isValidCoordinatePair,
} from "@/services/delivery.service";
import { formatDishDto } from "@/services/dish.service";
import {
  buildDishDietaryWhere,
  filterEligibleDishes,
  resolveEffectiveDietaryConstraints,
} from "@/services/eligibility.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type {
  DishDto,
  PaginationMeta,
  RestaurantDto,
  RestaurantMenuSummaryDto,
} from "@/types/commerce";

function formatRestaurantDto(
  restaurant: Restaurant,
  estimatedPrepMinutes: number | null,
  user?: SafeUserWithProfile | null,
): RestaurantDto {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    latitude: restaurant.latitude,
    longitude: restaurant.longitude,
    rating: restaurant.rating,
    open_hours: restaurant.openHours,
    is_open: restaurant.isOpen,
    price_band: restaurant.priceBand,
    estimated_prep_minutes: estimatedPrepMinutes,
    deliveryEta: calculateDeliveryEta({
      restaurant: {
        latitude: restaurant.latitude,
        longitude: restaurant.longitude,
      },
      user: user
        ? { latitude: user.latitude, longitude: user.longitude }
        : null,
      prepMinutes: estimatedPrepMinutes,
    }),
  };
}

async function getMinPrepMinutesByRestaurant(
  restaurantIds: string[],
): Promise<Map<string, number | null>> {
  if (restaurantIds.length === 0) {
    return new Map();
  }

  const grouped = await prisma.dish.groupBy({
    by: ["restaurantId"],
    where: { restaurantId: { in: restaurantIds } },
    _min: { prepMinutes: true },
  });

  return new Map(
    grouped.map((row) => [row.restaurantId, row._min.prepMinutes]),
  );
}

export async function searchRestaurants(
  query: RestaurantSearchQuery,
  user?: SafeUserWithProfile | null,
): Promise<{
  restaurants: RestaurantDto[];
  pagination: PaginationMeta;
}> {
  const userCoords = user
    ? { latitude: user.latitude, longitude: user.longitude }
    : null;

  if (query.maxDeliveryMinutes !== undefined && !isValidCoordinatePair(userCoords)) {
    throw new HttpError(
      "User delivery coordinates are required to filter by maxDeliveryMinutes.",
      400,
      { code: "MISSING_COORDINATES" },
    );
  }

  const where: Prisma.RestaurantWhereInput = {
    ...(query.city ? { city: { equals: query.city, mode: "insensitive" } } : {}),
    ...(query.cuisine
      ? { cuisine: { contains: query.cuisine, mode: "insensitive" } }
      : {}),
    ...(query.query
      ? {
          OR: [
            { name: { contains: query.query, mode: "insensitive" } },
            { cuisine: { contains: query.query, mode: "insensitive" } },
            { description: { contains: query.query, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.minRating !== undefined ? { rating: { gte: query.minRating } } : {}),
    ...(query.maxPriceBand !== undefined
      ? { priceBand: { lte: query.maxPriceBand } }
      : {}),
    ...(query.isOpen !== undefined ? { isOpen: query.isOpen } : {}),
  };

  const skip = (query.page - 1) * query.limit;

  // When ETA filtering or ETA sorting with coordinates is active, compute ETAs across the SQL-filtered subset
  if (
    query.maxDeliveryMinutes !== undefined ||
    (query.sortBy === "deliveryEta" && isValidCoordinatePair(userCoords))
  ) {
    const candidates = await prisma.restaurant.findMany({
      where,
      orderBy: [{ rating: "desc" }, { id: "asc" }],
    });

    const prepMap = await getMinPrepMinutesByRestaurant(
      candidates.map((r) => r.id),
    );

    let enriched = candidates.map((r) =>
      formatRestaurantDto(r, prepMap.get(r.id) ?? null, user),
    );

    if (query.maxDeliveryMinutes !== undefined) {
      enriched = enriched.filter(
        (r) =>
          r.deliveryEta.available &&
          r.deliveryEta.etaMinutes <= query.maxDeliveryMinutes!,
      );
    }

    if (query.sortBy === "deliveryEta") {
      enriched.sort((a, b) => {
        const etaA = a.deliveryEta.available
          ? a.deliveryEta.etaMinutes
          : Number.POSITIVE_INFINITY;
        const etaB = b.deliveryEta.available
          ? b.deliveryEta.etaMinutes
          : Number.POSITIVE_INFINITY;
        if (etaA !== etaB) return etaA - etaB;
        return b.rating - a.rating;
      });
    } else if (query.sortBy === "price") {
      enriched.sort((a, b) =>
        a.price_band !== b.price_band
          ? a.price_band - b.price_band
          : b.rating - a.rating,
      );
    }

    const total = enriched.length;
    return {
      restaurants: enriched.slice(skip, skip + query.limit),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  const orderBy: Prisma.RestaurantOrderByWithRelationInput[] =
    query.sortBy === "price"
      ? [{ priceBand: "asc" }, { rating: "desc" }, { id: "asc" }]
      : [{ rating: "desc" }, { id: "asc" }];

  const [rows, total] = await Promise.all([
    prisma.restaurant.findMany({
      where,
      orderBy,
      skip,
      take: query.limit,
    }),
    prisma.restaurant.count({ where }),
  ]);

  const prepMap = await getMinPrepMinutesByRestaurant(rows.map((r) => r.id));

  return {
    restaurants: rows.map((r) =>
      formatRestaurantDto(r, prepMap.get(r.id) ?? null, user),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getRestaurantDetails(
  restaurantId: string,
  user?: SafeUserWithProfile | null,
): Promise<{
  restaurant: RestaurantDto;
  menuSummary: RestaurantMenuSummaryDto;
}> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!restaurant) {
    throw new HttpError(`Restaurant "${restaurantId}" not found.`, 404, {
      code: "RESTAURANT_NOT_FOUND",
    });
  }

  const [aggregates, vegGroups, jainFriendlyCount] = await Promise.all([
    prisma.dish.aggregate({
      where: { restaurantId },
      _count: { id: true },
      _min: { price: true, prepMinutes: true },
      _max: { price: true },
    }),
    prisma.dish.groupBy({
      by: ["vegType"],
      where: { restaurantId },
      _count: { id: true },
    }),
    prisma.dish.count({
      where: { restaurantId, jainFriendly: true },
    }),
  ]);

  const vegCounts = new Map(vegGroups.map((g) => [g.vegType, g._count.id]));
  const minPrepMinutes = aggregates._min.prepMinutes ?? null;

  return {
    restaurant: formatRestaurantDto(restaurant, minPrepMinutes, user),
    menuSummary: {
      totalDishes: aggregates._count.id,
      vegCount: vegCounts.get("veg") ?? 0,
      eggCount: vegCounts.get("egg") ?? 0,
      nonvegCount: vegCounts.get("nonveg") ?? 0,
      jainFriendlyCount,
      minPrice: aggregates._min.price ?? null,
      maxPrice: aggregates._max.price ?? null,
      minPrepMinutes,
    },
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  query: MenuQuery,
  user?: SafeUserWithProfile | null,
): Promise<{
  restaurant: RestaurantDto;
  dishes: DishDto[];
  pagination: PaginationMeta;
}> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!restaurant) {
    throw new HttpError(`Restaurant "${restaurantId}" not found.`, 404, {
      code: "RESTAURANT_NOT_FOUND",
    });
  }

  const userProfile = user?.preference
    ? { diet: user.preference.diet, allergens: user.preference.allergens }
    : null;

  const effectiveConstraints = resolveEffectiveDietaryConstraints(userProfile, {
    diet: query.diet,
    allergens: query.allergens,
    jainFriendly: query.jainFriendly,
  });

  const priceFilter: Prisma.IntFilter = {};
  if (query.minPrice !== undefined) priceFilter.gte = query.minPrice;
  if (query.maxPrice !== undefined) priceFilter.lte = query.maxPrice;

  const where: Prisma.DishWhereInput = {
    restaurantId,
    ...buildDishDietaryWhere(effectiveConstraints),
    ...(Object.keys(priceFilter).length > 0 ? { price: priceFilter } : {}),
    ...(query.spiceLevel !== undefined ? { spiceLevel: query.spiceLevel } : {}),
  };

  let orderBy: Prisma.DishOrderByWithRelationInput[];
  switch (query.sortBy) {
    case "price_asc":
      orderBy = [{ price: "asc" }, { id: "asc" }];
      break;
    case "price_desc":
      orderBy = [{ price: "desc" }, { id: "asc" }];
      break;
    case "prep_minutes":
      orderBy = [{ prepMinutes: "asc" }, { id: "asc" }];
      break;
    case "spice_level":
      orderBy = [{ spiceLevel: "asc" }, { id: "asc" }];
      break;
    default:
      orderBy = [{ rating: "desc" }, { price: "asc" }, { id: "asc" }];
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total, prepAgg] = await Promise.all([
    prisma.dish.findMany({
      where,
      orderBy,
      skip,
      take: query.limit,
    }),
    prisma.dish.count({ where }),
    prisma.dish.aggregate({
      where: { restaurantId },
      _min: { prepMinutes: true },
    }),
  ]);

  const safeRows = userProfile ? filterEligibleDishes(rows, userProfile) : rows;

  return {
    restaurant: formatRestaurantDto(
      restaurant,
      prepAgg._min.prepMinutes ?? null,
      user,
    ),
    dishes: safeRows.map(formatDishDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
