import request from "supertest";
import { describe, expect, it } from "vitest";
import { bootstrapFirstAdmin } from "../src/employees.js";
import { ADMIN_USERNAME, createTestApp, loginAsAdmin } from "./helpers.js";

const LOGIN_TIME = new Date("2026-03-01T08:00:00.000Z");
const fixedClock = () => new Date(LOGIN_TIME);

describe("POST /auth/login", () => {
  it("returns a token and an expiry of login time plus the lifetime", async () => {
    const { app, db } = createTestApp({
      now: fixedClock,
      sessionTtlMs: 12 * 60 * 60 * 1000,
    });
    await bootstrapFirstAdmin(db, "alice", "correct horse");

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "alice", password: "correct horse" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      // 32 bytes in base64url without padding: 43 characters.
      token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expiresAt: "2026-03-01T20:00:00.000Z",
    });
  });

  it("matches the username trimmed and lower-cased", async () => {
    const { app, db } = createTestApp();
    await bootstrapFirstAdmin(db, "alice", "correct horse");

    const res = await request(app)
      .post("/auth/login")
      .send({ username: "  ALICE ", password: "correct horse" });

    expect(res.status).toBe(200);
  });

  it.each([
    ["a wrong password", "alice", "wrong password"],
    ["an unknown username", "bob", "correct horse"],
  ])(
    "refuses %s with Invalid credentials",
    async (_case, username, password) => {
      const { app, db } = createTestApp();
      await bootstrapFirstAdmin(db, "alice", "correct horse");

      const res = await request(app)
        .post("/auth/login")
        .send({ username, password });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Invalid credentials" });
    },
  );

  it.each([
    ["no body", undefined],
    ["a missing password", { username: "alice" }],
    ["a non-string username", { username: 1, password: "correct horse" }],
    ["an array", ["alice", "correct horse"]],
  ])("answers 400 for %s", async (_case, body) => {
    const { app, db } = createTestApp();
    await bootstrapFirstAdmin(db, "alice", "correct horse");

    const res = await request(app).post("/auth/login").send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("answers 400 for a body that is not valid JSON", async () => {
    const { app } = createTestApp();

    const res = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send("{ not json");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });
});

describe("GET /auth/me", () => {
  it("returns the logged-in Employee", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(Number),
      username: ADMIN_USERNAME,
      role: "admin",
    });
  });
});

describe("protection by default", () => {
  it.each([
    ["no Authorization header", undefined],
    ["an unknown token", "Bearer AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
    ["a scheme other than Bearer", "Basic YWRtaW46cGFzc3dvcmQ="],
    ["Bearer without a token", "Bearer "],
    ["a token without a scheme", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
  ])("answers 401 to GET /auth/me with %s", async (_case, header) => {
    const ctx = createTestApp();
    await loginAsAdmin(ctx);

    const req = request(ctx.app).get("/auth/me");
    if (header !== undefined) req.set("Authorization", header);
    const res = await req;

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("answers 401 to an unknown path without a token", async () => {
    const { app } = createTestApp();

    const res = await request(app).get("/no-such-route");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("answers 404 to an unknown path with a valid token", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .get("/no-such-route")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not Found" });
  });

  it("keeps GET /health public", async () => {
    const { app } = createTestApp();

    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
  });
});
