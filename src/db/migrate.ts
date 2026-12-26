import { loadConfig } from "../config.js";
import { applyMigrations, openDatabase } from "./client.js";

const config = loadConfig();
const db = openDatabase(config.databasePath);
try {
  applyMigrations(db);
  console.log(`Migrations applied to ${config.databasePath}.`);
} finally {
  db.$client.close();
}
