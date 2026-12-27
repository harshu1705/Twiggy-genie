// src/lib/env.ts
// Validates environment variables once, lazily, and fails loudly with a readable message.
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  GEMINI_API_KEY: z.string().min(1).optional(), // required later, by the agent
  GROQ_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(), // default gemini-2.5-flash; check Google AI Studio for current free-tier model names
  GROQ_MODEL: z.string().optional(), // default llama-3.3-70b-versatile
  TOKEN_PEPPER: z.string().min(16, "TOKEN_PEPPER must be at least 16 chars"),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  SIM_STAGE_SECONDS: z.coerce.number().int().min(1).max(3600).default(20),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  cached = parsed.data;
  return cached;
}
