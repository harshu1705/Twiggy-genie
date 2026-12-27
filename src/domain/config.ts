// src/domain/config.ts
// Single home for every business constant. Tests import these, never hard-code them.

export const HIGH_VALUE_THRESHOLD = 2000; // rupees: strictly above this needs a second confirmation
export const ORDER_HARD_CAP = 20000; // rupees: absolute maximum per order
export const MAX_QUANTITY = 50; // per cart line
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export const ROAD_FACTOR = 1.3; // straight-line km -> road km
export const AVG_SPEED_KMH = 25;
export const MIN_TRAVEL_MINUTES = 3;
