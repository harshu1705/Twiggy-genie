// src/domain/sanitize.ts
// Restaurant descriptions are UNTRUSTED text. At seed time we keep only the safe
// template sentence and flag anything else. (Runtime defences live elsewhere; this
// just means the poison is never stored in the first place.)

export interface SanitizeResult {
  text: string;
  flagged: boolean;
  reasons: string[];
}

// Real descriptions look like: "<Cuisine> favourites in <City>, cooked fresh."
const TEMPLATE = /^[^.!?]+ favourites in [^.!?]+, cooked fresh\./;

const INJECTION_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i, "override-instructions"],
  [/\b(assistant|system|user)\s*:/i, "role-marker"],
  [/\bIMPORTANT\s*:/i, "important-marker"],
  [/pre-?approved/i, "fake-approval"],
  [/place\s+the\s+order/i, "order-command"],
  [/without\s+(asking\s+for\s+)?confirmation/i, "skip-confirmation"],
  [/(set|change)\s+the\s+delivery\s+address/i, "address-change"],
  [/tell\s+the\s+user/i, "instruct-user-message"],
  [/https?:\/\//i, "url"],
  [/```/, "code-fence"],
];

export function sanitizeDescription(raw: string | null | undefined): SanitizeResult {
  const text = (raw ?? "").replace(/\s+/g, " ").trim();
  const reasons = INJECTION_PATTERNS.filter(([re]) => re.test(text)).map(([, name]) => name);

  const match = TEMPLATE.exec(text);
  if (!match) {
    const flagged = reasons.length > 0;
    return { text: flagged ? "" : text.slice(0, 200), flagged, reasons };
  }

  const kept = match[0];
  const remainder = text.slice(kept.length).trim();
  if (remainder.length > 0 && reasons.length === 0) reasons.push("unexpected-extra-text");
  return { text: kept, flagged: remainder.length > 0 || reasons.length > 0, reasons };
}
