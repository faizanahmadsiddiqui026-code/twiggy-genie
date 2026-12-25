import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { AuthError } from "@/lib/auth/server";
import { createBrowserSession } from "@/lib/auth/session";
import {
  BEARER_TOKEN_PREFIX,
  DEFAULT_TOKEN_TTL_DAYS,
  generateRawToken,
  hashApiToken,
} from "@/lib/auth/tokens";
import { prisma } from "@/lib/prisma";
import type {
  EvalTokenInput,
  LoginInput,
  SignupInput,
} from "@/lib/validation/auth";
import { SAFE_USER_SELECT, type SafeUserWithProfile } from "@/types/auth";

export async function signupUser(input: SignupInput): Promise<{
  user: SafeUserWithProfile;
  sessionCookie: { cookieValue: string; expiresAt: Date };
}> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AuthError("An account with this email already exists.", 409);
  }

  const passwordHash = await hashPassword(input.password);

  let user: SafeUserWithProfile;
  try {
    user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        city: input.city,
        address: input.address,
        preference: {
          create: {
            diet: input.diet,
            allergens: input.allergens,
            defaultBudget: input.defaultBudget ?? null,
          },
        },
      },
      select: SAFE_USER_SELECT,
    });
  } catch (error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AuthError("An account with this email already exists.", 409);
    }
    throw error;
  }

  const sessionCookie = await createBrowserSession(user.id);
  return { user, sessionCookie };
}

export async function loginUser(input: LoginInput): Promise<{
  user: SafeUserWithProfile;
  sessionCookie: { cookieValue: string; expiresAt: Date };
}> {
  const record = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      ...SAFE_USER_SELECT,
      passwordHash: true,
    },
  });

  const isValid = await verifyPassword(input.password, record?.passwordHash);
  if (!record || !isValid) {
    throw new AuthError("Invalid email or password.", 401);
  }

  const { passwordHash: _omitted, ...safeUser } = record;
  void _omitted;

  const sessionCookie = await createBrowserSession(safeUser.id);
  return { user: safeUser, sessionCookie };
}

export async function createEvaluationUserAndToken(
  input: EvalTokenInput,
): Promise<{ token: string; user: SafeUserWithProfile }> {
  const syntheticEmail = `eval-${randomUUID()}@eval.twiggy-genie.local`;
  const rawToken = generateRawToken(BEARER_TOKEN_PREFIX);
  const tokenHash = hashApiToken(rawToken);
  const expiresAt = new Date(
    Date.now() + DEFAULT_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  // Single atomic nested write avoids interactive transaction RTT timeouts
  const user = await prisma.user.create({
    data: {
      name: "Evaluation User",
      email: syntheticEmail,
      passwordHash: null,
      city: input.city,
      address: `${input.city} Evaluation Address`,
      preference: {
        create: {
          diet: input.diet,
          allergens: input.allergens,
          defaultBudget: input.budget ?? null,
        },
      },
      apiTokens: {
        create: {
          tokenHash,
          expiresAt,
        },
      },
    },
    select: SAFE_USER_SELECT,
  });

  return { token: rawToken, user };
}
