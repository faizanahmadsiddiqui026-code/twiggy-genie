import { z } from "zod";
import { normalizeAllergenList } from "@/services/eligibility.service";

const optionalBooleanParam = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional();

const optionalNumberParam = (schema: z.ZodNumber) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? undefined : value),
    schema.optional(),
  );

const allergensQueryParam = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (Array.isArray(value)) {
    return normalizeAllergenList(
      value.flatMap((entry) => String(entry).split(/[;,]/)),
    );
  }
  return normalizeAllergenList(String(value).split(/[;,]/));
}, z.array(z.string().max(50)).optional());

export const restaurantIdParamSchema = z
  .string()
  .trim()
  .min(1, "Restaurant ID is required.")
  .max(32);

export const dishIdParamSchema = z
  .string()
  .trim()
  .min(1, "Dish ID is required.")
  .max(32);

export const cartItemIdParamSchema = z
  .string()
  .trim()
  .min(1, "Cart item ID is required.")
  .max(64);

export const restaurantSearchQuerySchema = z.object({
  city: z.string().trim().min(1).max(80).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  query: z.string().trim().min(1).max(100).optional(),
  minRating: optionalNumberParam(z.coerce.number().min(0).max(5)),
  maxPriceBand: optionalNumberParam(z.coerce.number().int().min(1).max(4)),
  isOpen: optionalBooleanParam,
  maxDeliveryMinutes: optionalNumberParam(z.coerce.number().int().positive().max(300)),
  sortBy: z.enum(["rating", "deliveryEta", "price"]).default("rating"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const menuQuerySchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: allergensQueryParam,
  minPrice: optionalNumberParam(z.coerce.number().int().nonnegative().max(100000)),
  maxPrice: optionalNumberParam(z.coerce.number().int().positive().max(100000)),
  spiceLevel: optionalNumberParam(z.coerce.number().int().min(0).max(5)),
  jainFriendly: optionalBooleanParam,
  sortBy: z
    .enum(["rating", "price_asc", "price_desc", "prep_minutes", "spice_level"])
    .default("rating"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const dishSearchQuerySchema = z.object({
  city: z.string().trim().min(1).max(80).optional(),
  restaurantId: z.string().trim().min(1).max(32).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  allergens: allergensQueryParam,
  maxPrice: optionalNumberParam(z.coerce.number().int().positive().max(100000)),
  minRating: optionalNumberParam(z.coerce.number().min(0).max(5)),
  spiceLevel: optionalNumberParam(z.coerce.number().int().min(0).max(5)),
  maxPrepMinutes: optionalNumberParam(z.coerce.number().int().positive().max(300)),
  jainFriendly: optionalBooleanParam,
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const addCartItemSchema = z.object({
  dishId: z.string().trim().min(1, "dishId is required.").max(32),
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(50, "Quantity cannot exceed 50 per item."),
});

export const updateCartItemSchema = z.object({
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(50, "Quantity cannot exceed 50 per item."),
});

export type RestaurantSearchQuery = z.infer<typeof restaurantSearchQuerySchema>;
export type MenuQuery = z.infer<typeof menuQuerySchema>;
export type DishSearchQuery = z.infer<typeof dishSearchQuerySchema>;
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;

export function searchParamsToObject(
  searchParams: URLSearchParams,
): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {};
  for (const key of searchParams.keys()) {
    const values = searchParams.getAll(key);
    result[key] = values.length > 1 ? values : (values[0] ?? "");
  }
  return result;
}
