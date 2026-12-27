// src/agent/extract.ts
// Pulls hard constraints out of what the user typed: "under 300", "in 30 minutes", "no peanuts".
// These are applied by CODE to every tool call, so the model cannot forget or loosen them.

import { normalizeAllergens } from "@/domain/allergens";

const MONEY_AFTER_KEYWORD =
  /(?:under|below|less than|within|upto|up to|at most|not more than|no more than|max(?:imum)?|budget(?: of| is)?|around|only)\s*(?:rs\.?|₹|inr)?\s*(\d{2,5})(?![\d])(?!\s*(?:min|mins|minutes?|hours?|hrs?|h\b|km|kms|people|persons|pax))/gi;
const MONEY_BEFORE_KEYWORD = /(?:rs\.?|₹|inr)\s*(\d{2,5})\s*(?:or less|or below|max(?:imum)?|budget|limit)/gi;
const MONEY_HINGLISH = /(\d{2,5})(?!\d)(?!\s*(?:min|mins|minute|minutes|minat|ghante|hours?|hrs?))\s*(?:rs\.?|rupees?|rupaye|₹)?\s*(?:se kam|ke andar|ke ander|tak)\b/gi;
const MONEY_NUMBER_FIRST = /(\d{2,5})\s*(?:rs\.?|rupees|₹|inr)?\s*(?:or less|or below|or under|and under|max(?:imum)?)\b/gi;

/** Smallest spending limit mentioned, in rupees, or null. */
export function extractMaxTotal(text: string): number | null {
  const found: number[] = [];
  for (const re of [MONEY_AFTER_KEYWORD, MONEY_BEFORE_KEYWORD, MONEY_NUMBER_FIRST, MONEY_HINGLISH]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) found.push(Number(m[1]));
  }
  return found.length ? Math.min(...found) : null;
}

const ETA_PATTERNS = [
  /(?:in|within|under|less than|before|arrives? in|delivered in|reach(?:es)? in|by)\s*(\d{1,3})\s*(?:min|mins|minutes?)\b/gi,
  /(\d{1,3})\s*(?:min|mins|minutes?)\s*(?:or less|or under|max|maximum)\b/gi,
  /(\d{1,3})\s*(?:min|mins|minutes?|minat)\s*(?:me|mein|ke andar|ke ander|tak)\b/gi,
];

/** Smallest delivery-time limit mentioned, in minutes, or null. */
export function extractMaxEta(text: string): number | null {
  const found: number[] = [];
  for (const re of ETA_PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) found.push(Number(m[1]));
  }
  return found.length ? Math.min(...found) : null;
}

const TRIGGERS: RegExp[] = [
  /\b(?:no|without|avoid(?:ing)?|skip|except|exclude|excluding)\s+([^.;!?\n]+)/gi,
  /\ballerg(?:ic|y|ies)\s+(?:to|of)\s+([^.;!?\n]+)/gi,
  /\b(?:intolerant|intolerance)\s+(?:to|of)\s+([^.;!?\n]+)/gi,
  /\b([a-z_]+?)[ -]?free\b/gi,
  /\b([a-z_]+)\s+allerg(?:y|ies)\b/gi,
  /\b([a-z_]+)\s+intoleran(?:t|ce)\b/gi,
  /\b(?:bina|binaa)\s+([^.;!?\n]+)/gi,
  /\b([a-z_]+)\s+(?:nahi|nahin|mat)\b/gi,
  /\b([a-z_]+)\s+(?:se|ki)\s+allerg(?:y|ic)\b/gi,
];

/** Allergens (from our fixed vocabulary only) the user says to avoid. Unknown words are ignored on purpose. */
export function extractExclusions(text: string): string[] {
  const known = new Set<string>();
  for (const re of TRIGGERS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const phrase = m[1].split(/\b(?:but|that|which|because|and i|i am|i'm)\b/i)[0];
      for (const piece of phrase.split(/,|&|\band\b|\bor\b|\/|\bplus\b/i)) {
        // keep only the part before "with/for/in..." so chatter after the allergen is not misread
        const core = piece.split(/\b(?:with|for|in|on|at|from|of|to|ke|ki|ka)\b/i)[0].trim().replace(/\s+/g, " ");
        const words = core.split(" ").filter(Boolean).slice(0, 3);
        for (let i = 0; i < words.length; i++) {
          const pair = i + 1 < words.length ? normalizeAllergens([`${words[i]} ${words[i + 1]}`]).known : [];
          if (pair.length) { pair.forEach((a) => known.add(a)); i++; continue; }
          normalizeAllergens([words[i]]).known.forEach((a) => known.add(a));
        }
      }
    }
  }
  return [...known];
}
