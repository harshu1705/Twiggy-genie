// scripts/seed.ts   Run with:  npm run seed
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "node:fs";
import path from "node:path";
import { getDb } from "@/db/client";
import { seedDatabase } from "@/seed/seed";
import { buildSeed, EXPECTED_DATASET } from "@/seed/transform";

async function main() {
  const read = (f: string) => JSON.parse(readFileSync(path.resolve(process.cwd(), "data", f), "utf8"));
  const bundle = buildSeed(read("restaurants.json"), read("dishes.json"), EXPECTED_DATASET);
  console.log("Dataset OK:", JSON.stringify(bundle.report));
  await seedDatabase(getDb(), bundle);
  console.log("Seeded. Re-running is safe (upserts by id).");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  },
);
