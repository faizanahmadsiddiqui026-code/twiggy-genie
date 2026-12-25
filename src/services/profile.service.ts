import type { Prisma } from "@/generated/prisma/client";
import { AuthError } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import type { ProfileUpdateInput } from "@/lib/validation/auth";
import { SAFE_USER_SELECT, type SafeUserWithProfile } from "@/types/auth";

export async function getUserProfileById(
  userId: string,
): Promise<SafeUserWithProfile> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new AuthError("User not found.", 404);
  }

  return user;
}

export async function updateUserProfile(
  userId: string,
  input: ProfileUpdateInput,
): Promise<SafeUserWithProfile> {
  const userData: Prisma.UserUpdateInput = {};
  if (input.name !== undefined) userData.name = input.name;
  if (input.city !== undefined) userData.city = input.city;
  if (input.address !== undefined) userData.address = input.address;
  if (input.latitude !== undefined) userData.latitude = input.latitude;
  if (input.longitude !== undefined) userData.longitude = input.longitude;

  const hasPreferenceUpdates =
    input.diet !== undefined ||
    input.allergens !== undefined ||
    input.defaultBudget !== undefined;

  return prisma.$transaction(async (tx) => {
    if (Object.keys(userData).length > 0) {
      await tx.user.update({
        where: { id: userId },
        data: userData,
        select: { id: true },
      });
    }

    if (hasPreferenceUpdates) {
      await tx.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          diet: input.diet ?? "veg",
          allergens: input.allergens ?? [],
          defaultBudget: input.defaultBudget ?? null,
        },
        update: {
          ...(input.diet !== undefined ? { diet: input.diet } : {}),
          ...(input.allergens !== undefined
            ? { allergens: input.allergens }
            : {}),
          ...(input.defaultBudget !== undefined
            ? { defaultBudget: input.defaultBudget }
            : {}),
        },
      });
    }

    const updated = await tx.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });

    if (!updated) {
      throw new AuthError("User not found.", 404);
    }

    return updated;
  }, { maxWait: 10000, timeout: 30000 });
}
