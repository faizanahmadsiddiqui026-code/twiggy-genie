import { z } from "zod";
import { normalizeAllergens } from "@/lib/dataset";

export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

const optionalBudgetSchema = z
  .union([
    z.number().int().positive().max(100000),
    z.null(),
  ])
  .optional();

const optionalCoordinateSchema = (min: number, max: number) =>
  z.number().finite().min(min).max(max).nullable().optional();

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(255)
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128),
  city: z.string().trim().min(1, "City is required.").max(80),
  address: z.string().trim().min(1, "Address is required.").max(300),
  diet: dietSchema.default("veg"),
  allergens: z
    .preprocess(normalizeAllergens, z.array(z.string().max(50)))
    .default([]),
  defaultBudget: optionalBudgetSchema.default(null),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(255)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Password is required.").max(128),
});

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    address: z.string().trim().min(1).max(300).optional(),
    latitude: optionalCoordinateSchema(-90, 90),
    longitude: optionalCoordinateSchema(-180, 180),
    diet: dietSchema.optional(),
    allergens: z
      .preprocess(
        (value) => (value === undefined ? undefined : normalizeAllergens(value)),
        z.array(z.string().max(50)).optional(),
      )
      .optional(),
    defaultBudget: optionalBudgetSchema,
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one profile or preference field must be provided.",
  });

export const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: z
    .array(z.string().trim().min(1).max(50))
    .transform((items) => normalizeAllergens(items)),
  city: z.string().trim().min(1, "City is required.").max(80),
  budget: z.number().int().positive().max(100000).nullable().optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type EvalTokenInput = z.infer<typeof evalTokenSchema>;
