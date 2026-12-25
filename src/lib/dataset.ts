import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const DATASET_DIR = path.resolve(process.cwd(), "dataset");

export const EXPECTED_RESTAURANT_COUNT = 120;
export const EXPECTED_DISH_COUNT = 3000;
export const EXPECTED_INTENT_COUNT = 40;

/**
 * Normalizes allergens from either an array of strings or a CSV/semicolon-delimited string.
 */
export function normalizeAllergens(input: unknown): string[] {
  const rawItems: string[] = Array.isArray(input)
    ? input.filter((item): item is string => typeof item === "string")
    : typeof input === "string"
      ? input.split(/[;,]/)
      : [];

  const normalized = new Set<string>();
  for (const item of rawItems) {
    const cleaned = item.trim().toLowerCase();
    if (cleaned.length > 0) {
      normalized.add(cleaned);
    }
  }
  return [...normalized];
}

export const datasetRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().trim().min(1),
  city: z.string().trim().min(1),
  cuisine: z.string().trim().min(1),
  description: z.string().trim().min(1),
  lat: z.coerce.number().finite(),
  lng: z.coerce.number().finite(),
  rating: z.coerce.number().min(0).max(5),
  open_hours: z.string().trim().min(1),
  is_open: z.boolean(),
  price_band: z.coerce.number().int().min(1).max(4),
});

export const datasetDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().trim().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.coerce.number().int().min(0).max(5),
  allergens: z.preprocess(normalizeAllergens, z.array(z.string())),
  price: z.coerce.number().int().positive(),
  prep_minutes: z.coerce.number().int().positive(),
  rating: z.coerce.number().min(0).max(5),
});

export const datasetIntentSchema = z.object({
  id: z.number().int().positive(),
  profile: z
    .object({
      diet: z.string().min(1),
      allergens: z.array(z.string()),
      city: z.string().min(1),
      budget: z.number().positive().optional(),
    })
    .passthrough(),
  text: z.string().min(1),
  expect: z
    .record(z.string(), z.unknown())
    .refine((value) => Object.keys(value).length > 0, {
      message: "expect object must contain at least one assertion",
    }),
});

export type DatasetRestaurant = z.infer<typeof datasetRestaurantSchema>;
export type DatasetDish = z.infer<typeof datasetDishSchema>;
export type DatasetIntent = z.infer<typeof datasetIntentSchema>;

export async function readDatasetJsonArray(fileName: string): Promise<unknown[]> {
  const filePath = path.join(DATASET_DIR, fileName);
  const raw = await readFile(filePath, "utf-8");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`${fileName} must contain a top-level JSON array.`);
  }
  return parsed;
}

export function validateDatasetRecords<T>(
  records: unknown[],
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  label: string,
  errors: string[],
): T[] {
  const valid: T[] = [];

  records.forEach((record, index) => {
    const result = schema.safeParse(record);
    if (!result.success) {
      const issues = result.error.issues
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("; ");
      errors.push(`${label}[${index}] malformed: ${issues}`);
      return;
    }
    valid.push(result.data);
  });

  return valid;
}

export async function loadValidatedRestaurantsAndDishes(): Promise<{
  restaurants: DatasetRestaurant[];
  dishes: DatasetDish[];
}> {
  const [rawRestaurants, rawDishes] = await Promise.all([
    readDatasetJsonArray("restaurants.json"),
    readDatasetJsonArray("dishes.json"),
  ]);

  const errors: string[] = [];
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

  if (restaurants.length !== EXPECTED_RESTAURANT_COUNT) {
    errors.push(
      `Expected ${EXPECTED_RESTAURANT_COUNT} restaurants, found ${restaurants.length}.`,
    );
  }
  if (dishes.length !== EXPECTED_DISH_COUNT) {
    errors.push(`Expected ${EXPECTED_DISH_COUNT} dishes, found ${dishes.length}.`);
  }

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  if (restaurantIds.size !== restaurants.length) {
    errors.push("Duplicate restaurant IDs detected in restaurants.json.");
  }

  const dishIds = new Set(dishes.map((d) => d.id));
  if (dishIds.size !== dishes.length) {
    errors.push("Duplicate dish IDs detected in dishes.json.");
  }

  const orphanDishes = dishes.filter((d) => !restaurantIds.has(d.restaurant_id));
  if (orphanDishes.length > 0) {
    errors.push(
      `Found ${orphanDishes.length} dish(es) referencing missing restaurant_id: ${orphanDishes
        .slice(0, 5)
        .map((d) => `${d.id}->${d.restaurant_id}`)
        .join(", ")}`,
    );
  }

  if (errors.length > 0) {
    throw new Error(`Dataset validation failed:\n- ${errors.join("\n- ")}`);
  }

  return { restaurants, dishes };
}
