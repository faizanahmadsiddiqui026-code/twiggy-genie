import type { SafeUserWithProfile } from "@/types/auth";

export interface McpUserContext {
  user: SafeUserWithProfile;
  userId: string;
  city: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  defaultBudget: number | null;
}

export function createMcpUserContext(
  user: SafeUserWithProfile,
): McpUserContext {
  return {
    user,
    userId: user.id,
    city: user.city,
    diet: user.preference?.diet ?? "veg",
    allergens: user.preference?.allergens ?? [],
    defaultBudget: user.preference?.defaultBudget ?? null,
  };
}
