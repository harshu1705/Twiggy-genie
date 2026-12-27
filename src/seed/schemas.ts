// src/seed/schemas.ts
// Shape of the supplied dataset files. Strict on purpose: if the data is not what we
// think it is, the seed must fail loudly rather than load something wrong.

import { z } from "zod";
import { ALLERGENS } from "../domain/allergens";
import { VEG_TYPES } from "../domain/diet";

export const rawRestaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const rawDishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int().min(1),
  prep_minutes: z.number().int().min(1).max(120),
  rating: z.number().min(0).max(5),
});

export type RawRestaurant = z.infer<typeof rawRestaurantSchema>;
export type RawDish = z.infer<typeof rawDishSchema>;
