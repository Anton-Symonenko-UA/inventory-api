import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("uses defaults when variables are not set", () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      databasePath: "data/inventory.db",
      sessionTtlHours: 12,
    });
  });

  it("reads PORT, DATABASE_URL and SESSION_TTL_HOURS", () => {
    expect(
      loadConfig({
        PORT: "8080",
        DATABASE_URL: "/tmp/x.db",
        SESSION_TTL_HOURS: "8",
      }),
    ).toEqual({
      port: 8080,
      databasePath: "/tmp/x.db",
      sessionTtlHours: 8,
    });
  });

  it.each(["abc", "0", "65536", "3.5", "-1", ""])("rejects PORT=%j", (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(ConfigError);
  });

  it("accepts SESSION_TTL_HOURS=24, the upper limit", () => {
    expect(loadConfig({ SESSION_TTL_HOURS: "24" }).sessionTtlHours).toBe(24);
  });

  it.each(["0", "-1", "1.5", "abc", "", " ", "25", "99999999999999999999"])(
    "rejects SESSION_TTL_HOURS=%j",
    (hours) => {
      expect(() => loadConfig({ SESSION_TTL_HOURS: hours })).toThrow(
        ConfigError,
      );
    },
  );

  it("rejects an empty DATABASE_URL", () => {
    expect(() => loadConfig({ DATABASE_URL: "  " })).toThrow(ConfigError);
  });
});
