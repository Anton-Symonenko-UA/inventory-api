import request from "supertest";
import { describe, expect, it } from "vitest";
import { bootstrapFirstAdmin } from "../src/employees.js";
import {
  ADMIN_PASSWORD,
  ADMIN_USERNAME,
  createTestApp,
  loginAsAdmin,
} from "./helpers.js";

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

describe("POST /auth/logout", () => {
  it("ends the Session, so its token is refused at once", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const logout = await request(ctx.app)
      .post("/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(logout.status).toBe(204);
    expect(logout.text).toBe("");

    const me = await request(ctx.app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(401);
    expect(me.body).toEqual({ error: "Unauthorized" });
  });

  it("keeps another Session of the same Employee", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const otherLogin = await request(ctx.app)
      .post("/auth/login")
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    expect(otherLogin.status).toBe(200);

    const logout = await request(ctx.app)
      .post("/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(logout.status).toBe(204);

    const me = await request(ctx.app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${otherLogin.body.token}`);
    expect(me.status).toBe(200);
  });

  it("answers 401 without a valid token", async () => {
    const { app } = createTestApp();

    const res = await request(app).post("/auth/logout");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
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

describe("session lifetime", () => {
  const TTL_MS = 12 * 60 * 60 * 1000;

  /** A clock that the test moves by hand. */
  function movableClock(start: Date) {
    let current = start.getTime();
    return {
      now: () => new Date(current),
      set: (time: Date) => {
        current = time.getTime();
      },
    };
  }

  function getMe(app: Parameters<typeof request>[0], token: string) {
    return request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);
  }

  it("refuses a token after its Session expires", async () => {
    const clock = movableClock(LOGIN_TIME);
    const ctx = createTestApp({ now: clock.now, sessionTtlMs: TTL_MS });
    const token = await loginAsAdmin(ctx);

    clock.set(new Date(LOGIN_TIME.getTime() + TTL_MS));
    const res = await getMe(ctx.app, token);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("accepts a token just before its Session expires", async () => {
    const clock = movableClock(LOGIN_TIME);
    const ctx = createTestApp({ now: clock.now, sessionTtlMs: TTL_MS });
    const token = await loginAsAdmin(ctx);

    clock.set(new Date(LOGIN_TIME.getTime() + TTL_MS - 1));
    const res = await getMe(ctx.app, token);

    expect(res.status).toBe(200);
  });

  it("deletes expired Sessions at a successful login", async () => {
    const clock = movableClock(LOGIN_TIME);
    const ctx = createTestApp({ now: clock.now, sessionTtlMs: TTL_MS });
    const expiredToken = await loginAsAdmin(ctx);

    clock.set(new Date(LOGIN_TIME.getTime() + TTL_MS));
    const login = await request(ctx.app)
      .post("/auth/login")
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    expect(login.status).toBe(200);

    // Back inside the first Session's lifetime: only a deleted Session is
    // still refused here.
    clock.set(new Date(LOGIN_TIME.getTime() + 60 * 60 * 1000));
    const res = await getMe(ctx.app, expiredToken);

    expect(res.status).toBe(401);
  });

  it("keeps live Sessions at a login", async () => {
    const clock = movableClock(LOGIN_TIME);
    const ctx = createTestApp({ now: clock.now, sessionTtlMs: TTL_MS });
    const firstToken = await loginAsAdmin(ctx);

    clock.set(new Date(LOGIN_TIME.getTime() + TTL_MS - 1));
    const login = await request(ctx.app)
      .post("/auth/login")
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    expect(login.status).toBe(200);
    const res = await getMe(ctx.app, firstToken);

    expect(res.status).toBe(200);
  });
});
