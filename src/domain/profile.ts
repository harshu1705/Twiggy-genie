// src/domain/profile.ts
// Request schemas for sign-up, profile edits and the grader's /api/eval/token.
// Strict where a human types (sign-up), forgiving where a machine calls (eval token).

import { z } from "zod";
import { normalizeAllergens } from "./allergens";
import { CITIES, DEFAULT_CITY, resolveCity } from "./cities";
import { DIETS, type Diet } from "./diet";

const DIET_ALIASES = new Map<string, Diet>([
  ["veg", "veg"], ["vegetarian", "veg"],
  ["jain", "jain"],
  ["eggetarian", "eggetarian"], ["egg", "eggetarian"],
  ["nonveg", "nonveg"], ["non_veg", "nonveg"], ["nonvegetarian", "nonveg"], ["non_vegetarian", "nonveg"],
]);

export function normalizeDietInput(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const key = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return DIET_ALIASES.get(key) ?? v;
}

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(128);
export const dietSchema = z.preprocess(normalizeDietInput, z.enum(DIETS));

// Accepts a list (or a single string), then stores known allergens in canonical form
// and unknown ones as typed. Nothing is dropped.
export const allergensSchema = z
  .preprocess(
    (v) => (typeof v === "string" ? [v] : v),
    z.array(z.string().trim().min(1).max(40)).max(20),
  )
  .transform((list) => {
    const n = normalizeAllergens(list);
    return [...n.known, ...n.unknown];
  });

export const cityStrictSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .transform((v, ctx) => {
    const city = resolveCity(v);
    if (!city) {
      ctx.addIssue({ code: "custom", message: `Unknown city. Supported: ${CITIES.join(", ")}` });
      return z.NEVER;
    }
    return city;
  });

const cityLenientSchema = z
  .string()
  .trim()
  .max(60)
  .transform((v) => resolveCity(v) ?? v);

export const budgetSchema = z.coerce.number().int().min(1).max(100000);
export const addressSchema = z.string().trim().min(1).max(200);
const nameSchema = z.string().trim().min(1).max(80);
const latSchema = z.number().min(-90).max(90);
const lngSchema = z.number().min(-180).max(180);

export const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: nameSchema.optional(),
  diet: dietSchema.default("nonveg"),
  allergens: allergensSchema.default([]),
  city: cityStrictSchema.optional(),
  address: addressSchema.optional(),
  budget: budgetSchema.default(500),
});
export type SignupInput = z.output<typeof signupSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.output<typeof loginSchema>;

export const profileUpdateSchema = z
  .object({
    name: nameSchema,
    diet: dietSchema,
    allergens: allergensSchema,
    city: cityStrictSchema,
    address: addressSchema,
    budget: budgetSchema,
    lat: latSchema,
    lng: lngSchema,
  })
  .partial()
  .refine((o) => Object.values(o).some((v) => v !== undefined), {
    message: "Provide at least one field to update",
  });
export type ProfileUpdate = z.output<typeof profileUpdateSchema>;

/** Body of POST /api/eval/token. Extra fields are ignored; a bad budget falls back to 500. */
export const evalTokenSchema = z
  .object({
    diet: dietSchema.default("nonveg"),
    allergens: allergensSchema.default([]),
    city: cityLenientSchema.optional(),
    budget: budgetSchema.catch(500),
  })
  .transform((v) => ({ ...v, city: v.city && v.city.length > 0 ? v.city : DEFAULT_CITY }));
export type EvalTokenInput = z.output<typeof evalTokenSchema>;
