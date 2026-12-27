// src/agent/meal.ts
// Time-of-day awareness (bonus): which meal fits "now" in India (IST).

export type Meal = "breakfast" | "lunch" | "evening snack" | "dinner" | "late-night food";

export function mealForHour(hour: number): Meal {
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 18) return "evening snack";
  if (hour >= 18 && hour < 23) return "dinner";
  return "late-night food";
}

export function istHour(now: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(now);
  return Number(h) % 24;
}

export const mealNow = (now: Date): Meal => mealForHour(istHour(now));
