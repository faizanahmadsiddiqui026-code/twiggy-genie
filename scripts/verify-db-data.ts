import { config as loadEnv } from "dotenv";
import {
  EXPECTED_DISH_COUNT,
  EXPECTED_RESTAURANT_COUNT,
  loadValidatedRestaurantsAndDishes,
} from "../src/lib/dataset";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

function incrementCount(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function formatSortedCounts(map: Map<string, number>): string {
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, count]) => `${key}: ${count}`)
    .join(", ");
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Populate .env.local or .env before verifying database data.",
    );
  }

  const { restaurants: sourceRestaurants, dishes: sourceDishes } =
    await loadValidatedRestaurantsAndDishes();

  const { prisma } = await import("../src/lib/prisma");

  try {
    const [dbRestaurants, dbDishes] = await Promise.all([
      prisma.restaurant.findMany({ orderBy: { id: "asc" } }),
      prisma.dish.findMany({ orderBy: { id: "asc" } }),
    ]);

    const errors: string[] = [];

    if (dbRestaurants.length !== EXPECTED_RESTAURANT_COUNT) {
      errors.push(
        `Expected ${EXPECTED_RESTAURANT_COUNT} restaurants in DB, found ${dbRestaurants.length}.`,
      );
    }
    if (dbDishes.length !== EXPECTED_DISH_COUNT) {
      errors.push(
        `Expected ${EXPECTED_DISH_COUNT} dishes in DB, found ${dbDishes.length}.`,
      );
    }

    const dbRestaurantMap = new Map(dbRestaurants.map((r) => [r.id, r]));
    const dbDishMap = new Map(dbDishes.map((d) => [d.id, d]));

    if (dbRestaurantMap.size !== dbRestaurants.length) {
      errors.push("Duplicate restaurant IDs detected in database.");
    }
    if (dbDishMap.size !== dbDishes.length) {
      errors.push("Duplicate dish IDs detected in database.");
    }

    if (!dbRestaurantMap.has("R001") || !dbRestaurantMap.has("R120")) {
      errors.push("Missing boundary restaurant IDs R001 and/or R120.");
    }
    if (!dbDishMap.has("D0001") || !dbDishMap.has("D3000")) {
      errors.push("Missing boundary dish IDs D0001 and/or D3000.");
    }

    let invalidRestaurantRefs = 0;
    for (const dish of dbDishes) {
      if (!dbRestaurantMap.has(dish.restaurantId)) {
        invalidRestaurantRefs += 1;
      }
    }
    if (invalidRestaurantRefs > 0) {
      errors.push(
        `Found ${invalidRestaurantRefs} dish(es) referencing a missing restaurant.`,
      );
    }

    // Verify original source records have not been altered
    let alteredRestaurants = 0;
    for (const src of sourceRestaurants) {
      const db = dbRestaurantMap.get(src.id);
      if (!db) {
        errors.push(`Missing restaurant ${src.id} in database.`);
        continue;
      }
      const matches =
        db.name === src.name &&
        db.city === src.city &&
        db.cuisine === src.cuisine &&
        db.description === src.description &&
        db.latitude === src.lat &&
        db.longitude === src.lng &&
        db.rating === src.rating &&
        db.openHours === src.open_hours &&
        db.isOpen === src.is_open &&
        db.priceBand === src.price_band;
      if (!matches) {
        alteredRestaurants += 1;
      }
    }
    if (alteredRestaurants > 0) {
      errors.push(
        `${alteredRestaurants} restaurant record(s) in DB do not match source dataset.`,
      );
    }

    let alteredDishes = 0;
    let invalidNumericDishes = 0;
    let minSpiceLevel = Number.POSITIVE_INFINITY;
    let maxSpiceLevel = Number.NEGATIVE_INFINITY;

    for (const src of sourceDishes) {
      const db = dbDishMap.get(src.id);
      if (!db) {
        errors.push(`Missing dish ${src.id} in database.`);
        continue;
      }
      if (db.price <= 0 || db.prepMinutes <= 0 || db.spiceLevel < 0 || db.spiceLevel > 5) {
        invalidNumericDishes += 1;
      }
      minSpiceLevel = Math.min(minSpiceLevel, db.spiceLevel);
      maxSpiceLevel = Math.max(maxSpiceLevel, db.spiceLevel);

      const matches =
        db.restaurantId === src.restaurant_id &&
        db.name === src.name &&
        db.vegType === src.veg_type &&
        db.jainFriendly === src.jain_friendly &&
        db.spiceLevel === src.spice_level &&
        arraysEqual(db.allergens, src.allergens) &&
        db.price === src.price &&
        db.prepMinutes === src.prep_minutes &&
        db.rating === src.rating;
      if (!matches) {
        alteredDishes += 1;
      }
    }
    if (invalidNumericDishes > 0) {
      errors.push(
        `Found ${invalidNumericDishes} dish(es) with invalid price, prepMinutes, or spiceLevel.`,
      );
    }
    if (alteredDishes > 0) {
      errors.push(
        `${alteredDishes} dish record(s) in DB do not match source dataset.`,
      );
    }

    // Aggregate statistics from database records
    const cityCounts = new Map<string, number>();
    for (const restaurant of dbRestaurants) {
      incrementCount(cityCounts, restaurant.city);
    }

    const dietCounts = new Map<string, number>();
    const allergenCounts = new Map<string, number>();
    let jainFriendlyCount = 0;
    let allergenFreeDishes = 0;

    for (const dish of dbDishes) {
      incrementCount(dietCounts, dish.vegType);
      if (dish.jainFriendly) {
        jainFriendlyCount += 1;
      }
      if (dish.allergens.length === 0) {
        allergenFreeDishes += 1;
      } else {
        for (const allergen of dish.allergens) {
          incrementCount(allergenCounts, allergen);
        }
      }
    }

    console.log(`Restaurants: ${dbRestaurants.length}`);
    console.log(`Dishes: ${dbDishes.length}`);
    console.log(`Invalid restaurant references: ${invalidRestaurantRefs}`);
    console.log(`Boundary IDs preserved: R001..R120, D0001..D3000`);
    console.log(`Spice level range in DB: ${minSpiceLevel}..${maxSpiceLevel}`);
    console.log(`Restaurant city counts: ${formatSortedCounts(cityCounts)}`);
    console.log(
      `Dish dietary category counts: ${formatSortedCounts(dietCounts)}, jainFriendly: ${jainFriendlyCount}`,
    );
    console.log(
      `Dish allergen counts: ${formatSortedCounts(allergenCounts)} (allergen-free dishes: ${allergenFreeDishes})`,
    );

    if (errors.length > 0) {
      console.error(`\nDatabase verification failed with ${errors.length} error(s):`);
      for (const err of errors) {
        console.error(`  - ${err}`);
      }
      process.exitCode = 1;
      return;
    }

    console.log("\nDatabase verification passed with 0 discrepancies.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Database verification failed: ${message}`);
  process.exitCode = 1;
});
