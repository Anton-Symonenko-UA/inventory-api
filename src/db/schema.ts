// Drizzle table definitions.
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const ROLES = ["admin", "worker"] as const;
export type Role = (typeof ROLES)[number];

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
