import type { DietType, Prisma, VegType } from "@/generated/prisma/client";
import type { EligibilityResult, UserDietaryProfile } from "@/types/commerce";

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  "tree-nut": "tree_nut",
  "tree-nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  "shell fish": "shellfish",
  crustacean: "shellfish",
  crustaceans: "shellfish",
};

const UNKNOWN_ALLERGEN_MARKERS = new Set(["unknown", "unspecified", "n/a", "na", "?"]);

const DIET_RESTRICTIVENESS_RANK: Record<DietType, number> = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

export interface EligibleDishInput {
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export function normalizeAllergenName(value: string): string {
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, " ");
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergenList(values: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const normalized = new Set<string>();
  for (const item of values) {
    if (typeof item !== "string") {
      continue;
    }
    const canonical = normalizeAllergenName(item);
    if (canonical.length > 0) {
      normalized.add(canonical);
    }
  }
  return [...normalized];
}

/**
 * Resolves the strictest effective dietary & allergen constraints by combining
 * the authenticated user's mandatory profile restrictions with optional query filters.
 * Query filters may narrow results further, but never relax profile constraints.
 */
export function resolveEffectiveDietaryConstraints(
  userProfile: UserDietaryProfile | null | undefined,
  queryFilters?: {
    diet?: DietType;
    allergens?: string[];
    jainFriendly?: boolean;
  },
): {
  diet: DietType | undefined;
  allergens: string[];
  jainFriendly: boolean;
} {
  const profileDiet = userProfile?.diet;
  const queryDiet = queryFilters?.diet;

  let effectiveDiet: DietType | undefined;
  if (profileDiet && queryDiet) {
    effectiveDiet =
      DIET_RESTRICTIVENESS_RANK[profileDiet] <= DIET_RESTRICTIVENESS_RANK[queryDiet]
        ? profileDiet
        : queryDiet;
  } else {
    effectiveDiet = profileDiet ?? queryDiet;
  }

  const effectiveAllergens = normalizeAllergenList([
    ...(userProfile?.allergens ?? []),
    ...(queryFilters?.allergens ?? []),
  ]);

  const effectiveJainFriendly =
    effectiveDiet === "jain" || Boolean(queryFilters?.jainFriendly);

  return {
    diet: effectiveDiet,
    allergens: effectiveAllergens,
    jainFriendly: effectiveJainFriendly,
  };
}

export function expandAllergenAliases(
  canonicalAllergens: readonly string[],
): string[] {
  const expanded = new Set<string>();
  for (const allergen of canonicalAllergens) {
    const normalized = normalizeAllergenName(allergen);
    expanded.add(normalized);
    for (const [alias, target] of Object.entries(ALLERGEN_ALIASES)) {
      if (target === normalized) {
        expanded.add(alias);
      }
    }
  }
  return [...expanded];
}

export function buildDishDietaryWhere(constraints: {
  diet?: DietType;
  allergens: string[];
  jainFriendly?: boolean;
}): Prisma.DishWhereInput {
  const where: Prisma.DishWhereInput = {};
  const andClauses: Prisma.DishWhereInput[] = [];

  if (constraints.diet === "veg") {
    where.vegType = "veg";
  } else if (constraints.diet === "jain") {
    where.vegType = "veg";
    where.jainFriendly = true;
  } else if (constraints.diet === "eggetarian") {
    where.vegType = { in: ["veg", "egg"] };
  }

  if (constraints.jainFriendly) {
    where.jainFriendly = true;
  }

  if (constraints.allergens.length > 0) {
    const expandedAllergens = expandAllergenAliases(constraints.allergens);
    andClauses.push({
      NOT: {
        allergens: {
          hasSome: expandedAllergens,
        },
      },
    });
    if (constraints.allergens.includes("egg")) {
      andClauses.push({
        vegType: { not: "egg" },
      });
    }
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }

  return where;
}

export function isDishEligibleForUser(
  dish: EligibleDishInput,
  userProfile: UserDietaryProfile,
): EligibilityResult {
  const reasons: string[] = [];

  // 1. Dietary rule enforcement
  switch (userProfile.diet) {
    case "veg":
      if (dish.vegType !== "veg") {
        reasons.push(`Dish is ${dish.vegType}, which is not allowed for a veg profile.`);
      }
      break;
    case "jain":
      if (dish.vegType !== "veg" || !dish.jainFriendly) {
        reasons.push("Dish does not meet Jain dietary requirements.");
      }
      break;
    case "eggetarian":
      if (dish.vegType !== "veg" && dish.vegType !== "egg") {
        reasons.push(`Dish is ${dish.vegType}, which is not allowed for an eggetarian profile.`);
      }
      break;
    case "nonveg":
      if (
        dish.vegType !== "veg" &&
        dish.vegType !== "egg" &&
        dish.vegType !== "nonveg"
      ) {
        reasons.push("Dish has an unsupported dietary classification.");
      }
      break;
  }

  // 2. Conservative allergen enforcement
  const userAllergens = normalizeAllergenList(userProfile.allergens);
  if (userAllergens.length > 0) {
    if (!Array.isArray(dish.allergens)) {
      reasons.push("Dish allergen metadata is missing and cannot be verified safe.");
    } else {
      const normalizedDishAllergens = normalizeAllergenList(dish.allergens);
      if (normalizedDishAllergens.some((item) => UNKNOWN_ALLERGEN_MARKERS.has(item))) {
        reasons.push("Dish has unknown allergen metadata and cannot be verified safe.");
      }

      const dishAllergenSet = new Set(normalizedDishAllergens);
      if (dish.vegType === "egg") {
        dishAllergenSet.add("egg");
      }

      const matched = userAllergens.filter((allergen) => dishAllergenSet.has(allergen));
      if (matched.length > 0) {
        reasons.push(`Contains restricted allergen(s): ${matched.join(", ")}.`);
      }
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export function filterEligibleDishes<T extends EligibleDishInput>(
  dishes: readonly T[],
  userProfile: UserDietaryProfile,
): T[] {
  return dishes.filter((dish) => isDishEligibleForUser(dish, userProfile).eligible);
}
