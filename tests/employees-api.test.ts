import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  ADMIN_USERNAME,
  createTestApp,
  loginAsAdmin,
  loginAsWorker,
  WORKER_USERNAME,
} from "./helpers.js";

describe("POST /employees", () => {
  it("creates a worker who can log in", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const created = await request(ctx.app)
      .post("/employees")
      .set("Authorization", `Bearer ${token}`)
      .send({ username: " Bob ", password: "battery staple" });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      id: expect.any(Number),
      username: "bob",
      role: "worker",
    });

    const login = await request(ctx.app)
      .post("/auth/login")
      .send({ username: "bob", password: "battery staple" });
    expect(login.status).toBe(200);
  });

  it("creates a worker even when the body asks for the role admin", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .post("/employees")
      .set("Authorization", `Bearer ${token}`)
      .send({ username: "bob", password: "battery staple", role: "admin" });

    expect(res.status).toBe(201);
    expect(res.body.role).toBe("worker");
  });

  it.each([
    ["no body", undefined],
    ["a missing password", { username: "bob" }],
    ["a non-string username", { username: 1, password: "battery staple" }],
    ["a username too short", { username: "ab", password: "battery staple" }],
    [
      "a disallowed character in the username",
      { username: "bob!", password: "battery staple" },
    ],
    ["a password too short", { username: "bob", password: "1234567" }],
    ["a password too long", { username: "bob", password: "p".repeat(129) }],
  ])("answers 400 for %s", async (_case, body) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .post("/employees")
      .set("Authorization", `Bearer ${token}`)
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("answers 409 when the username is taken after normalisation", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const create = (username: string) =>
      request(ctx.app)
        .post("/employees")
        .set("Authorization", `Bearer ${token}`)
        .send({ username, password: "battery staple" });
    expect((await create("bob")).status).toBe(201);

    const res = await create("  BOB ");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String) });
  });
});

describe("GET /employees", () => {
  it("lists every Employee with only id, username and role", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    await loginAsWorker(ctx, token);

    const res = await request(ctx.app)
      .get("/employees")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: expect.any(Number), username: ADMIN_USERNAME, role: "admin" },
      { id: expect.any(Number), username: WORKER_USERNAME, role: "worker" },
    ]);
  });
});

describe("access to /employees", () => {
  const body = { username: "bob", password: "battery staple" };

  it("answers 401 without a token", async () => {
    const { app } = createTestApp();

    for (const res of [
      await request(app).get("/employees"),
      await request(app).post("/employees").send(body),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Unauthorized" });
    }
  });

  it("answers 403 to a worker, and creates nothing", async () => {
    const ctx = createTestApp();
    const workerToken = await loginAsWorker(ctx, await loginAsAdmin(ctx));
    const auth = `Bearer ${workerToken}`;

    for (const res of [
      await request(ctx.app).get("/employees").set("Authorization", auth),
      await request(ctx.app)
        .post("/employees")
        .set("Authorization", auth)
        .send(body),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Forbidden" });
    }

    const login = await request(ctx.app).post("/auth/login").send(body);
    expect(login.status).toBe(401);
  });
});
