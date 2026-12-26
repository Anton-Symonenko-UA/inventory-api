import { createApp } from "../src/app.js";
import { applyMigrations, openDatabase } from "../src/db/client.js";

/** Builds the app on a fresh, migrated in-memory database. */
export function createTestApp() {
  const db = openDatabase(":memory:");
  applyMigrations(db);
  return { app: createApp({ db }), db };
}
