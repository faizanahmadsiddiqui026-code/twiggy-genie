import { config as loadEnv } from "dotenv";
import type { Prisma } from "../src/generated/prisma/client";
import {
  loadValidatedRestaurantsAndDishes,
  type DatasetDish,
  type DatasetRestaurant,
} from "../src/lib/dataset";

// Load Next.js local environment variables before instantiating Prisma
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const DISH_BATCH_SIZE = 1000;

function toRestaurantCreateInput(
  r: DatasetRestaurant,
): Prisma.RestaurantCreateManyInput {
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    latitude: r.lat,
    longitude: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: r.is_open,
    priceBand: r.price_band,
  };
}

function toDishCreateInput(d: DatasetDish): Prisma.DishCreateManyInput {
  return {
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  };
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

function hasRestaurantChanged(
  existing: {
    name: string;
    city: string;
    cuisine: string;
    description: string;
    latitude: number;
    longitude: number;
    rating: number;
    openHours: string;
    isOpen: boolean;
    priceBand: number;
  },
  incoming: Prisma.RestaurantCreateManyInput,
): boolean {
  return (
    existing.name !== incoming.name ||
    existing.city !== incoming.city ||
    existing.cuisine !== incoming.cuisine ||
    existing.description !== incoming.description ||
    existing.latitude !== incoming.latitude ||
    existing.longitude !== incoming.longitude ||
    existing.rating !== incoming.rating ||
    existing.openHours !== incoming.openHours ||
    existing.isOpen !== (incoming.isOpen ?? true) ||
    existing.priceBand !== incoming.priceBand
  );
}

function hasDishChanged(
  existing: {
    restaurantId: string;
    name: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    price: number;
    prepMinutes: number;
    rating: number;
  },
  incoming: Prisma.DishCreateManyInput,
): boolean {
  return (
    existing.restaurantId !== incoming.restaurantId ||
    existing.name !== incoming.name ||
    existing.vegType !== incoming.vegType ||
    existing.jainFriendly !== (incoming.jainFriendly ?? false) ||
    existing.spiceLevel !== incoming.spiceLevel ||
    !arraysEqual(existing.allergens, incoming.allergens as string[]) ||
    existing.price !== incoming.price ||
    existing.prepMinutes !== incoming.prepMinutes ||
    existing.rating !== incoming.rating
  );
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Populate .env.local or .env before seeding.",
    );
  }

  console.log("Loading and validating competition dataset...");
  const { restaurants, dishes } = await loadValidatedRestaurantsAndDishes();

  const restaurantRows = restaurants.map(toRestaurantCreateInput);
  const dishRows = dishes.map(toDishCreateInput);

  const { prisma } = await import("../src/lib/prisma");

  try {
    // Wake Neon compute before opening the interactive transaction timer
    await prisma.$queryRaw`SELECT 1`;

    console.log(
      `Starting transactional seed (${restaurantRows.length} restaurants, ${dishRows.length} dishes)...`,
    );

    const summary = await prisma.$transaction(
      async (tx) => {
        // 1. Import restaurants first (dishes reference Restaurant.id)
        const createdRestaurants = await tx.restaurant.createMany({
          data: restaurantRows,
          skipDuplicates: true,
        });

        const existingRestaurants = await tx.restaurant.findMany();
        const existingRestaurantMap = new Map(
          existingRestaurants.map((r) => [r.id, r]),
        );

        let updatedRestaurants = 0;
        for (const row of restaurantRows) {
          const existing = existingRestaurantMap.get(row.id);
          if (existing && hasRestaurantChanged(existing, row)) {
            await tx.restaurant.update({
              where: { id: row.id },
              data: {
                name: row.name,
                city: row.city,
                cuisine: row.cuisine,
                description: row.description,
                latitude: row.latitude,
                longitude: row.longitude,
                rating: row.rating,
                openHours: row.openHours,
                isOpen: row.isOpen,
                priceBand: row.priceBand,
              },
            });
            updatedRestaurants += 1;
          }
        }

        // 2. Import dishes in batches
        let createdDishesCount = 0;
        for (let i = 0; i < dishRows.length; i += DISH_BATCH_SIZE) {
          const batch = dishRows.slice(i, i + DISH_BATCH_SIZE);
          const result = await tx.dish.createMany({
            data: batch,
            skipDuplicates: true,
          });
          createdDishesCount += result.count;
        }

        const existingDishes = await tx.dish.findMany();
        const existingDishMap = new Map(existingDishes.map((d) => [d.id, d]));

        let updatedDishes = 0;
        for (const row of dishRows) {
          const existing = existingDishMap.get(row.id);
          if (existing && hasDishChanged(existing, row)) {
            await tx.dish.update({
              where: { id: row.id },
              data: {
                restaurantId: row.restaurantId,
                name: row.name,
                vegType: row.vegType,
                jainFriendly: row.jainFriendly,
                spiceLevel: row.spiceLevel,
                allergens: row.allergens,
                price: row.price,
                prepMinutes: row.prepMinutes,
                rating: row.rating,
              },
            });
            updatedDishes += 1;
          }
        }

        return {
          createdRestaurants: createdRestaurants.count,
          updatedRestaurants,
          createdDishes: createdDishesCount,
          updatedDishes,
        };
      },
      {
        maxWait: 30000,
        timeout: 180000,
      },
    );

    console.log("Database seed completed successfully:");
    console.log(
      `- Restaurants: ${summary.createdRestaurants} inserted, ${summary.updatedRestaurants} updated`,
    );
    console.log(
      `- Dishes: ${summary.createdDishes} inserted, ${summary.updatedDishes} updated`,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `Seed transaction rolled back — no partial restaurant/dish data was committed. Error: ${message}`,
    );
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Database seeding failed:", error);
  process.exitCode = 1;
});
