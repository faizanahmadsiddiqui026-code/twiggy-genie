import { access, stat } from "node:fs/promises";
import path from "node:path";
import {
  DATASET_DIR,
  datasetDishSchema,
  datasetIntentSchema,
  datasetRestaurantSchema,
  EXPECTED_DISH_COUNT,
  EXPECTED_INTENT_COUNT,
  EXPECTED_RESTAURANT_COUNT,
  readDatasetJsonArray,
  validateDatasetRecords,
} from "../src/lib/dataset";

const REQUIRED_FILES = [
  "restaurants.json",
  "restaurants.csv",
  "dishes.json",
  "dishes.csv",
  "intents.json",
  "README.md",
] as const;

function verifyIdRange(
  actualIds: string[],
  expectedCount: number,
  prefix: string,
  padWidth: number,
  label: string,
  errors: string[],
): Set<string> {
  const expectedIds = new Set(
    Array.from(
      { length: expectedCount },
      (_, idx) => `${prefix}${String(idx + 1).padStart(padWidth, "0")}`,
    ),
  );

  const seen = new Set<string>();
  const duplicates: string[] = [];
  const unexpected: string[] = [];

  for (const id of actualIds) {
    if (seen.has(id)) {
      duplicates.push(id);
    }
    seen.add(id);
    if (!expectedIds.has(id)) {
      unexpected.push(id);
    }
  }

  const missing = [...expectedIds].filter((id) => !seen.has(id));

  if (duplicates.length > 0) {
    errors.push(`${label} duplicate IDs: ${duplicates.slice(0, 10).join(", ")}`);
  }
  if (unexpected.length > 0) {
    errors.push(`${label} unexpected IDs: ${unexpected.slice(0, 10).join(", ")}`);
  }
  if (missing.length > 0) {
    errors.push(`${label} missing IDs (${missing.length}): ${missing.slice(0, 10).join(", ")}`);
  }

  return seen;
}

async function verifyFilesExist(errors: string[]): Promise<boolean> {
  let allExist = true;
  for (const fileName of REQUIRED_FILES) {
    const filePath = path.join(DATASET_DIR, fileName);
    try {
      await access(filePath);
      const info = await stat(filePath);
      if (!info.isFile() || info.size === 0) {
        errors.push(`Dataset file is empty or not a regular file: ${fileName}`);
        allExist = false;
      }
    } catch {
      errors.push(`Missing required dataset file: ${fileName}`);
      allExist = false;
    }
  }
  return allExist;
}

async function main(): Promise<void> {
  const errors: string[] = [];

  console.log(`Verifying dataset in: ${DATASET_DIR}`);
  const filesOk = await verifyFilesExist(errors);
  if (!filesOk) {
    reportAndExit(errors);
    return;
  }

  const [rawRestaurants, rawDishes, rawIntents] = await Promise.all([
    readDatasetJsonArray("restaurants.json"),
    readDatasetJsonArray("dishes.json"),
    readDatasetJsonArray("intents.json"),
  ]);

  if (rawRestaurants.length !== EXPECTED_RESTAURANT_COUNT) {
    errors.push(
      `Expected ${EXPECTED_RESTAURANT_COUNT} restaurants, found ${rawRestaurants.length}.`,
    );
  }
  if (rawDishes.length !== EXPECTED_DISH_COUNT) {
    errors.push(`Expected ${EXPECTED_DISH_COUNT} dishes, found ${rawDishes.length}.`);
  }
  if (rawIntents.length !== EXPECTED_INTENT_COUNT) {
    errors.push(`Expected ${EXPECTED_INTENT_COUNT} intents, found ${rawIntents.length}.`);
  }

  const restaurants = validateDatasetRecords(
    rawRestaurants,
    datasetRestaurantSchema,
    "restaurants.json",
    errors,
  );
  const dishes = validateDatasetRecords(
    rawDishes,
    datasetDishSchema,
    "dishes.json",
    errors,
  );
  const intents = validateDatasetRecords(
    rawIntents,
    datasetIntentSchema,
    "intents.json",
    errors,
  );

  const restaurantIdSet = verifyIdRange(
    restaurants.map((r) => r.id),
    EXPECTED_RESTAURANT_COUNT,
    "R",
    3,
    "restaurants.json",
    errors,
  );

  verifyIdRange(
    dishes.map((d) => d.id),
    EXPECTED_DISH_COUNT,
    "D",
    4,
    "dishes.json",
    errors,
  );

  const orphanDishes = dishes.filter((d) => !restaurantIdSet.has(d.restaurant_id));
  if (orphanDishes.length > 0) {
    const sample = orphanDishes
      .slice(0, 10)
      .map((d) => `${d.id}->${d.restaurant_id}`)
      .join(", ");
    errors.push(
      `Found ${orphanDishes.length} dish(es) referencing unknown restaurant_id: ${sample}`,
    );
  }

  if (errors.length > 0) {
    reportAndExit(errors);
    return;
  }

  const cities = [...new Set(restaurants.map((r) => r.city))].sort();
  console.log("Dataset verification passed:");
  console.log(`- Files verified: ${REQUIRED_FILES.join(", ")}`);
  console.log(`- Restaurants: ${restaurants.length} (IDs R001..R120 preserved)`);
  console.log(`- Dishes: ${dishes.length} (IDs D0001..D3000 preserved, all restaurant_id valid)`);
  console.log(`- Intents: ${intents.length}`);
  console.log(`- Cities (${cities.length}): ${cities.join(", ")}`);
}

function reportAndExit(errors: string[]): void {
  console.error(`Dataset verification failed with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error("Unexpected error during dataset verification:", err);
  process.exitCode = 1;
});
