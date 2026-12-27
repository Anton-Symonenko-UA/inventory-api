import type { Express } from "express";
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

/** Returns the id of the Employee a token belongs to. */
async function idOf(app: Express, token: string): Promise<number> {
  const res = await request(app)
    .get("/auth/me")
    .set("Authorization", `Bearer ${token}`);
  if (res.status !== 200) {
    throw new Error(`GET /auth/me failed with status ${res.status}.`);
  }
  return res.body.id as number;
}

function changeRole(
  app: Express,
  token: string,
  id: number | string,
  body: object | undefined,
) {
  return request(app)
    .patch(`/employees/${id}/role`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function getEmployees(app: Express, token: string) {
  return request(app).get("/employees").set("Authorization", `Bearer ${token}`);
}

describe("PATCH /employees/:id/role", () => {
  it("promotes a worker, whose existing token becomes an admin's", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await idOf(ctx.app, workerToken);

    const res = await changeRole(ctx.app, adminToken, id, { role: "admin" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, username: WORKER_USERNAME, role: "admin" });
    expect((await getEmployees(ctx.app, workerToken)).status).toBe(200);
  });

  it.each([
    ["no body", undefined],
    ["a missing role", {}],
    ["an unknown role", { role: "owner" }],
    ["a role in the wrong case", { role: "Admin" }],
    ["a non-string role", { role: ["admin"] }],
  ])("answers 400 for %s, and changes nothing", async (_case, body) => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await idOf(ctx.app, workerToken);

    const res = await changeRole(ctx.app, adminToken, id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getEmployees(ctx.app, workerToken)).status).toBe(403);
  });

  it("answers 400 for invalid JSON", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .patch("/employees/1/role")
      .set("Authorization", `Bearer ${adminToken}`)
      .set("Content-Type", "application/json")
      .send("{");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  // "1.0" and "0x1" are 1 for Number(), and 1 is the admin's id.
  it.each(["999999", "abc", "0", "-1", "1.0", "0x1", "9".repeat(30)])(
    "answers 404 for the unknown id %s",
    async (id) => {
      const ctx = createTestApp();
      const adminToken = await loginAsAdmin(ctx);

      const res = await changeRole(ctx.app, adminToken, id, { role: "admin" });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: expect.any(String) });
    },
  );

  it("answers 400 for an id with broken percent-encoding", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);

    const res = await changeRole(ctx.app, adminToken, "%zz", { role: "admin" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("answers 409 to the last admin's self-demotion, and changes nothing", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    await loginAsWorker(ctx, adminToken);
    const id = await idOf(ctx.app, adminToken);

    const res = await changeRole(ctx.app, adminToken, id, { role: "worker" });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getEmployees(ctx.app, adminToken)).status).toBe(200);
  });

  it("lets the last admin be set to admin again", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const id = await idOf(ctx.app, adminToken);

    const res = await changeRole(ctx.app, adminToken, id, { role: "admin" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, username: ADMIN_USERNAME, role: "admin" });
  });

  it("answers 200 when a worker is set to worker while there is one admin", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await idOf(ctx.app, workerToken);

    const res = await changeRole(ctx.app, adminToken, id, { role: "worker" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, username: WORKER_USERNAME, role: "worker" });
  });

  it("lets an admin demote themselves when another admin exists", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const otherToken = await loginAsWorker(ctx, adminToken);
    const adminId = await idOf(ctx.app, adminToken);
    const otherId = await idOf(ctx.app, otherToken);
    await changeRole(ctx.app, adminToken, otherId, { role: "admin" });

    const res = await changeRole(ctx.app, adminToken, adminId, {
      role: "worker",
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: adminId,
      username: ADMIN_USERNAME,
      role: "worker",
    });
    // The existing token loses admin access at once.
    expect((await getEmployees(ctx.app, adminToken)).status).toBe(403);

    // The other Employee is now the last admin.
    const last = await changeRole(ctx.app, otherToken, otherId, {
      role: "worker",
    });
    expect(last.status).toBe(409);
  });

  it("lets an admin demote another admin, whose existing token gets 403", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const otherToken = await loginAsWorker(ctx, adminToken);
    const otherId = await idOf(ctx.app, otherToken);
    await changeRole(ctx.app, adminToken, otherId, { role: "admin" });
    expect((await getEmployees(ctx.app, otherToken)).status).toBe(200);

    const res = await changeRole(ctx.app, adminToken, otherId, {
      role: "worker",
    });

    expect(res.status).toBe(200);
    expect((await getEmployees(ctx.app, otherToken)).status).toBe(403);
  });

  it("answers 401 without a token", async () => {
    const { app } = createTestApp();

    const res = await request(app)
      .patch("/employees/1/role")
      .send({ role: "admin" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("answers 403 to a worker who tries to promote themselves", async () => {
    const ctx = createTestApp();
    const workerToken = await loginAsWorker(ctx, await loginAsAdmin(ctx));
    const id = await idOf(ctx.app, workerToken);

    const res = await changeRole(ctx.app, workerToken, id, { role: "admin" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden" });
    expect((await getEmployees(ctx.app, workerToken)).status).toBe(403);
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
