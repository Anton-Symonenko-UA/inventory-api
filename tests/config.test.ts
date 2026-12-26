import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("uses defaults when variables are not set", () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      databasePath: "data/inventory.db",
    });
  });

  it("reads PORT and DATABASE_URL", () => {
    expect(loadConfig({ PORT: "8080", DATABASE_URL: "/tmp/x.db" })).toEqual({
      port: 8080,
      databasePath: "/tmp/x.db",
    });
  });

  it.each(["abc", "0", "65536", "3.5", "-1", ""])("rejects PORT=%j", (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(ConfigError);
  });

  it("rejects an empty DATABASE_URL", () => {
    expect(() => loadConfig({ DATABASE_URL: "  " })).toThrow(ConfigError);
  });
});
