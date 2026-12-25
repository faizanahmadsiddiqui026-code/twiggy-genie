import type { DietType, Prisma } from "@/generated/prisma/client";

export const SUPPORTED_DIETS: readonly DietType[] = [
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
] as const;

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  city: true,
  address: true,
  latitude: true,
  longitude: true,
  createdAt: true,
  updatedAt: true,
  preference: {
    select: {
      id: true,
      userId: true,
      diet: true,
      allergens: true,
      defaultBudget: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.UserSelect;

export type SafeUserWithProfile = Prisma.UserGetPayload<{
  select: typeof SAFE_USER_SELECT;
}>;
