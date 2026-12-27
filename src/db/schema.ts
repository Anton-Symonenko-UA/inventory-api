// Drizzle table definitions.
import { isNull } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const ROLES = ["admin", "worker"] as const;
export type Role = (typeof ROLES)[number];

export const UNITS = ["pcs", "kg", "l", "m"] as const;
export type Unit = (typeof UNITS)[number];

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey(),
  // Stored normalised: trimmed and lower-cased.
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  // Set in application code, so that the migration needs no dialect-specific default.
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey(),
  // SHA-256 of the token, base64url. The token itself is never stored.
  tokenHash: text("token_hash").notNull().unique(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    // Stored normalised: trimmed and upper-cased.
    sku: text("sku").notNull(),
    unit: text("unit", { enum: UNITS }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    // Null while the Product is not deleted.
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  // The SKU of a deleted Product can be given to a new one.
  (table) => [
    uniqueIndex("products_sku_unique")
      .on(table.sku)
      .where(isNull(table.deletedAt)),
  ],
);
