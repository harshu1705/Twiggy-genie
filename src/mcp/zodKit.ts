// src/mcp/zodKit.ts
// Lenient argument parsing: language models often send "300" for 300 or "true" for true.
import { z } from "zod";

const blank = (v: unknown) => v === undefined || v === null || v === "";

export const numish = z.preprocess((v) => (blank(v) ? undefined : typeof v === "string" ? Number(v) : v), z.number().finite().optional());
export const intish = (min: number, max: number) =>
  z.preprocess((v) => (blank(v) ? undefined : typeof v === "string" ? Number(v) : v), z.number().int().min(min).max(max).optional());
export const boolish = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : blank(v) ? undefined : v), z.boolean().optional());
export const stringList = z.preprocess(
  (v) => (blank(v) ? undefined : typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
  z.array(z.string().trim().min(1).max(40)).max(20).optional(),
);
export const optStr = z.preprocess((v) => (blank(v) ? undefined : v), z.string().trim().min(1).max(200).optional());
