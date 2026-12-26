export interface Config {
  port: number;
  databasePath: string;
}

const DEFAULT_PORT = "3000";
const DEFAULT_DATABASE_URL = "data/inventory.db";

export class ConfigError extends Error {
  override name = "ConfigError";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const rawPort = env.PORT ?? DEFAULT_PORT;
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
    throw new ConfigError(
      `PORT must be an integer from 1 to 65535, got "${rawPort}".`,
    );
  }

  const databasePath = (env.DATABASE_URL ?? DEFAULT_DATABASE_URL).trim();
  if (databasePath === "") {
    throw new ConfigError(
      "DATABASE_URL must be a path to the SQLite database file, got an empty value.",
    );
  }

  return { port, databasePath };
}
