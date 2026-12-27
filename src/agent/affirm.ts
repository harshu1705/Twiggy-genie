// src/agent/affirm.ts
// Is this message a clear "yes, place the order"? Deliberately strict and boring:
// "yes", "ok place it", "haan kar do" pass; "yes but make it 3" and "yes add a coke" do NOT.

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

const NEGATIVE = /\b(no|nope|nah|not|dont|don t|do not|cancel|stop|wait|hold on|hold|change|instead|but|actually|except|however|nahi|nahin|mat|ruko)\b/;
const POLITE = /\b(please|pls|plz|thanks|thank you|thx|now|kindly|bhai|ji)\b/g;

const AFFIRM = new Set([
  "yes", "y", "yep", "yeah", "yup", "ya", "yes yes", "ok", "okay", "k", "sure", "confirm", "confirmed",
  "go ahead", "proceed", "do it", "place it", "place order", "place the order", "order it", "confirm order",
  "confirm the order", "yes confirm", "yes place it", "yes place the order", "yes go ahead", "yes proceed",
  "yes order it", "yes do it", "ok place it", "okay place it", "ok go ahead", "okay go ahead",
  "sounds good", "looks good", "perfect", "absolutely", "definitely",
  "haan", "han", "ha", "haan kar do", "kar do", "theek hai", "thik hai", "order kar do", "haan order kar do",
]);

export function isNegative(message: string): boolean {
  return NEGATIVE.test(normalize(message));
}

export function isAffirmative(message: string): boolean {
  const n = normalize(message);
  if (!n || n.length > 40 || NEGATIVE.test(n)) return false;
  const stripped = n.replace(POLITE, " ").replace(/\s+/g, " ").trim();
  return AFFIRM.has(stripped);
}
