// src/db/schema.ts  (Milestone 2 revision, aligned with the real dataset)
// Money = whole rupees (integers). Times = UTC.

import { sql } from "drizzle-orm";
import {
  boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const emptyTextArray = sql`'{}'::text[]`;

// ---------- enums ----------
export const dietEnum = pgEnum("diet", ["veg", "jain", "eggetarian", "nonveg"]); // what a USER eats
export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]); // what a DISH is
export const orderStatusEnum = pgEnum("order_status", [
  "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED",
]);

// ---------- reference ----------
export const cities = pgTable("cities", {
  name: text("name").primaryKey(),
  lat: real("lat").notNull(), // centroid of that city's restaurants [ASM-01]
  lng: real("lng").notNull(),
});

// ---------- users & auth ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique(), // null for eval users (Postgres allows many NULLs)
  passwordHash: text("password_hash"),
  name: text("name"),
  diet: dietEnum("diet").notNull().default("nonveg"),
  allergens: text("allergens").array().notNull().default(emptyTextArray),
  defaultBudget: integer("default_budget").notNull().default(500),
  city: text("city"),
  address: text("address"),
  lat: real("lat"),
  lng: real("lng"),
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    label: text("label"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at"),
  },
  (t) => [uniqueIndex("api_tokens_hash_idx").on(t.tokenHash), index("api_tokens_user_idx").on(t.userId)],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

// ---------- catalogue ----------
export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    description: text("description").notNull().default(""), // SANITIZED text only
    descriptionFlagged: boolean("description_flagged").notNull().default(false),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    rating: real("rating").notNull().default(0),
    openHours: text("open_hours").notNull(), // informational [ASM-04]
    isOpen: boolean("is_open").notNull().default(true), // source of truth for ordering
    priceBand: integer("price_band").notNull().default(2),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // NOT unique within a restaurant. Always use id.
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull().default(false),
    spiceLevel: integer("spice_level").notNull().default(0), // 0..5
    allergens: text("allergens").array().notNull().default(emptyTextArray),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull().default(0),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

// ---------- cart ----------
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  excludeAllergens: text("exclude_allergens").array().notNull().default(emptyTextArray), // conversation-scoped
  maxTotal: integer("max_total"), // conversation-scoped "under Rs 300"
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(), // price snapshot
  },
  (t) => [uniqueIndex("cart_items_cart_dish_idx").on(t.cartId, t.dishId)],
);

// ---------- confirmation gate ----------
export const orderConfirmations = pgTable("order_confirmations", {
  id: text("id").primaryKey(), // cnf_...
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  total: integer("total").notNull(),
  requiresExtraConfirmation: boolean("requires_extra_confirmation").notNull().default(false),
  overBudget: boolean("over_budget").notNull().default(false),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------- orders ----------
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    confirmationId: text("confirmation_id").notNull().unique().references(() => orderConfirmations.id),
    status: orderStatusEnum("status").notNull().default("PLACED"),
    total: integer("total").notNull(),
    address: text("address").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    travelMinutes: integer("travel_minutes").notNull(),
    highValueConfirmed: boolean("high_value_confirmed").notNull().default(false),
    placedAt: timestamp("placed_at").notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at"),
  },
  (t) => [index("orders_user_idx").on(t.userId)],
);

export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull(),
  name: text("name").notNull(), // snapshot
  quantity: integer("quantity").notNull(),
  unitPrice: integer("unit_price").notNull(),
});

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull(),
    at: timestamp("at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("order_events_order_status_idx").on(t.orderId, t.status)],
);
