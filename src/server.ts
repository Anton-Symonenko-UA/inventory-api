import { createApp } from "./app.js";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { openDatabase } from "./db/client.js";

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`Invalid configuration: ${error.message}`);
    process.exit(1);
  }
  throw error;
}

const db = openDatabase(config.databasePath);
const app = createApp({
  db,
  sessionTtlMs: config.sessionTtlHours * 60 * 60 * 1000,
  now: () => new Date(),
});

app.listen(config.port, (error) => {
  if (error) {
    console.error(error);
    process.exit(1);
  }
  console.log(`Server listening on port ${config.port}.`);
});
