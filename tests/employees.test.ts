import { describe, expect, it } from "vitest";
import { bootstrapFirstAdmin, hasEmployees } from "../src/employees.js";
import { createTestApp } from "./helpers.js";

describe("bootstrapFirstAdmin", () => {
  it("creates the first Employee as admin", async () => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, "alice", "correct horse");

    expect(result).toEqual({
      ok: true,
      employee: { id: expect.any(Number), username: "alice", role: "admin" },
    });
  });

  it("refuses when an Employee already exists", async () => {
    const { db } = createTestApp();
    await bootstrapFirstAdmin(db, "alice", "correct horse");

    const result = await bootstrapFirstAdmin(db, "bob", "battery staple");

    expect(result).toMatchObject({ ok: false, error: "employees_exist" });
  });

  it("stores the username trimmed and lower-cased", async () => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, "  Alice.Smith ", "12345678");

    expect(result).toMatchObject({
      ok: true,
      employee: { username: "alice.smith" },
    });
  });

  it.each([
    ["too short", "ab"],
    ["too long", "a".repeat(33)],
    ["a space inside", "al ice"],
    ["a disallowed character", "alice!"],
    ["only spaces", "   "],
  ])("rejects a username with %s", async (_case, username) => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, username, "correct horse");

    expect(result).toMatchObject({ ok: false, error: "invalid_input" });
  });

  it.each([
    ["3 characters", "abc"],
    ["32 characters", "a".repeat(32)],
    ["dots, underscores and hyphens", "a.b_c-1"],
  ])("accepts a username of %s", async (_case, username) => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, username, "correct horse");

    expect(result).toMatchObject({ ok: true, employee: { username } });
  });

  it.each([
    ["7 characters", "1234567"],
    ["129 characters", "p".repeat(129)],
  ])("rejects a password of %s", async (_case, password) => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, "alice", password);

    expect(result).toMatchObject({ ok: false, error: "invalid_input" });
  });

  it.each([
    ["8 characters", "12345678"],
    ["128 characters", "p".repeat(128)],
  ])("accepts a password of %s", async (_case, password) => {
    const { db } = createTestApp();

    const result = await bootstrapFirstAdmin(db, "alice", password);

    expect(result).toMatchObject({ ok: true });
  });

  it("still lets the first admin be created after invalid input", async () => {
    const { db } = createTestApp();
    await bootstrapFirstAdmin(db, "ab", "correct horse");

    const result = await bootstrapFirstAdmin(db, "alice", "correct horse");

    expect(result).toMatchObject({ ok: true });
  });
});

describe("hasEmployees", () => {
  it("is false before the first admin and true after", async () => {
    const { db } = createTestApp();
    expect(hasEmployees(db)).toBe(false);

    await bootstrapFirstAdmin(db, "alice", "correct horse");

    expect(hasEmployees(db)).toBe(true);
  });
});
