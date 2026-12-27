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

/** Creates a Product through POST /products and returns its id. */
async function createProduct(
  app: Express,
  adminToken: string,
  { sku = "FL-1", unit = "kg" } = {},
): Promise<number> {
  const res = await request(app)
    .post("/products")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ name: "Flour", sku, unit });
  if (res.status !== 201) {
    throw new Error(`Creating a Product failed with status ${res.status}.`);
  }
  return res.body.id as number;
}

function recordReceipt(
  app: Express,
  token: string,
  productId: number | string,
  body: object | undefined,
) {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function recordIssue(
  app: Express,
  token: string,
  productId: number | string,
  body: object | undefined,
) {
  return request(app)
    .post(`/products/${productId}/issues`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function getMovements(app: Express, token: string, productId: number | string) {
  return request(app)
    .get(`/products/${productId}/movements`)
    .set("Authorization", `Bearer ${token}`);
}

function getProducts(app: Express, token: string) {
  return request(app).get("/products").set("Authorization", `Bearer ${token}`);
}

describe("POST /products/:id/receipts", () => {
  it("records a Receipt for an admin and for a worker", async () => {
    const now = new Date("2026-03-01T08:00:00.000Z");
    const ctx = createTestApp({ now: () => now });
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await createProduct(ctx.app, adminToken);

    for (const [token, username] of [
      [adminToken, ADMIN_USERNAME],
      [workerToken, WORKER_USERNAME],
    ] as const) {
      const res = await recordReceipt(ctx.app, token, id, {
        quantity: 0.07,
        note: "Initial quantity",
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        type: "receipt",
        quantity: 0.07,
        note: "Initial quantity",
        createdAt: "2026-03-01T08:00:00.000Z",
        employee: { id: expect.any(Number), username },
      });
    }
  });

  it("ignores an author, a time and a type in the body", async () => {
    const ctx = createTestApp({
      now: () => new Date("2026-03-01T08:00:00.000Z"),
    });
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await createProduct(ctx.app, adminToken);

    const res = await recordReceipt(ctx.app, workerToken, id, {
      quantity: 1,
      type: "issue",
      createdAt: "2020-01-01T00:00:00.000Z",
      employeeId: 1,
      employee: { id: 1, username: ADMIN_USERNAME },
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: "receipt",
      createdAt: "2026-03-01T08:00:00.000Z",
      employee: { username: WORKER_USERNAME },
    });
  });

  it.each([
    ["no body", "kg", undefined],
    ["a missing quantity", "kg", {}],
    ["a string quantity", "kg", { quantity: "1" }],
    ["a zero quantity", "kg", { quantity: 0 }],
    ["a negative quantity", "kg", { quantity: -1 }],
    ["a quantity too large", "kg", { quantity: 1_000_000.01 }],
    ["too many decimal places", "kg", { quantity: 2.555 }],
    ["a fraction of a piece", "pcs", { quantity: 0.5 }],
    ["a non-string note", "kg", { quantity: 1, note: 1 }],
    ["a note too long", "kg", { quantity: 1, note: "n".repeat(501) }],
  ])("answers 400 for %s", async (_case, unit, body) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token, { unit });

    const res = await recordReceipt(ctx.app, token, id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  // Each of these characters is two UTF-16 code units.
  const longestNote = "🍞".repeat(500);

  it.each([
    ["trims a note", { note: "  From Kyiv " }, "From Kyiv"],
    ["accepts 500 characters", { note: ` ${longestNote} ` }, longestNote],
    ["returns a missing note as null", {}, null],
    ["returns an empty note as null", { note: "" }, null],
    ["returns a blank note as null", { note: "  " }, null],
    ["accepts null as no note", { note: null }, null],
  ])("%s", async (_case, body, note) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);

    const res = await recordReceipt(ctx.app, token, id, {
      quantity: 1,
      ...body,
    });

    expect(res.status).toBe(201);
    expect(res.body.note).toBe(note);
  });
});

describe("POST /products/:id/issues", () => {
  it("records an Issue for an admin and for a worker", async () => {
    const ctx = createTestApp({
      now: () => new Date("2026-03-01T08:00:00.000Z"),
    });
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await createProduct(ctx.app, adminToken);
    await recordReceipt(ctx.app, adminToken, id, { quantity: 10 });

    for (const [token, username] of [
      [adminToken, ADMIN_USERNAME],
      [workerToken, WORKER_USERNAME],
    ] as const) {
      const res = await recordIssue(ctx.app, token, id, {
        quantity: 2.5,
        note: " Damaged ",
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        type: "issue",
        quantity: 2.5,
        note: "Damaged",
        createdAt: "2026-03-01T08:00:00.000Z",
        employee: { id: expect.any(Number), username },
      });
    }
    // 10 - 2.5 - 2.5 is 5, which is Low Stock.
    expect((await getProducts(ctx.app, adminToken)).body).toMatchObject([
      { stock: 5, needsReorder: true },
    ]);
  });

  it("accepts an Issue of the whole Stock, and leaves Stock 0", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);
    await recordReceipt(ctx.app, token, id, { quantity: 0.1 });
    await recordReceipt(ctx.app, token, id, { quantity: 0.2 });

    const res = await recordIssue(ctx.app, token, id, { quantity: 0.3 });

    expect(res.status).toBe(201);
    expect((await getProducts(ctx.app, token)).body).toMatchObject([
      { stock: 0, needsReorder: true },
    ]);
  });

  it("answers 409 for an Issue 0.01 larger than the Stock, and records nothing", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);
    // The Stock of another Product does not count.
    const otherId = await createProduct(ctx.app, token, { sku: "X-1" });
    await recordReceipt(ctx.app, token, otherId, { quantity: 100 });
    await recordReceipt(ctx.app, token, id, { quantity: 10 });
    await recordIssue(ctx.app, token, id, { quantity: 2.5 });
    const before = await getMovements(ctx.app, token, id);

    const res = await recordIssue(ctx.app, token, id, { quantity: 7.51 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.stringMatching(/\b7\.5\b/) });
    const after = await getMovements(ctx.app, token, id);
    expect(after.body).toHaveLength(2);
    expect(after.body).toEqual(before.body);
  });

  it.each([
    ["no body", undefined],
    ["a string quantity", { quantity: "1" }],
    ["a zero quantity", { quantity: 0 }],
    ["a negative quantity", { quantity: -1 }],
    ["a fraction of a piece", { quantity: 0.5 }],
    ["a note too long", { quantity: 1, note: "n".repeat(501) }],
  ])("answers 400 for %s", async (_case, body) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token, { unit: "pcs" });
    await recordReceipt(ctx.app, token, id, { quantity: 10 });

    const res = await recordIssue(ctx.app, token, id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("answers 409 for a Product without Movements", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token, { unit: "pcs" });

    const res = await recordIssue(ctx.app, token, id, { quantity: 1 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.stringMatching(/\b0\b/) });
    expect((await getMovements(ctx.app, token, id)).body).toEqual([]);
  });
});

describe("Stock in GET /products", () => {
  it("is the exact sum of each Product's own Receipts", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const flour = await createProduct(ctx.app, token, { sku: "A-1" });
    const milk = await createProduct(ctx.app, token, { sku: "B-1", unit: "l" });
    await createProduct(ctx.app, token, { sku: "C-1" });
    for (const [id, quantity] of [
      [flour, 0.1],
      [milk, 7.5],
      [flour, 0.2],
    ] as const) {
      const recorded = await recordReceipt(ctx.app, token, id, { quantity });
      expect(recorded.status).toBe(201);
    }

    const res = await getProducts(ctx.app, token);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject([
      { sku: "A-1", stock: 0.3 },
      { sku: "B-1", stock: 7.5 },
      { sku: "C-1", stock: 0 },
    ]);
  });

  it.each([
    [4.99, true],
    [5, true],
    [5.01, false],
  ])("of %d gives needsReorder %s", async (quantity, needsReorder) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);
    await recordReceipt(ctx.app, token, id, { quantity });

    const res = await getProducts(ctx.app, token);

    expect(res.body).toMatchObject([{ stock: quantity, needsReorder }]);
  });
});

describe("GET /products/:id/movements", () => {
  it("lists a Product's own Movements, newest first, for both roles", async () => {
    let now = new Date("2026-03-01T08:00:00.000Z");
    const ctx = createTestApp({ now: () => now });
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const id = await createProduct(ctx.app, adminToken);
    const otherId = await createProduct(ctx.app, adminToken, { sku: "X-1" });

    const recorded: unknown[] = [];
    for (const [time, token, productId, body] of [
      ["2026-03-01T09:00:00.000Z", adminToken, id, { quantity: 0.07 }],
      ["2026-03-01T09:30:00.000Z", adminToken, otherId, { quantity: 9 }],
      // Two Movements with the same time.
      ["2026-03-01T10:00:00.000Z", workerToken, id, { quantity: 2, note: "a" }],
      ["2026-03-01T10:00:00.000Z", adminToken, id, { quantity: 3, note: "b" }],
    ] as const) {
      now = new Date(time);
      const res = await recordReceipt(ctx.app, token, productId, body);
      expect(res.status).toBe(201);
      if (productId === id) recorded.unshift(res.body);
    }

    for (const token of [adminToken, workerToken]) {
      const res = await getMovements(ctx.app, token, id);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(recorded);
      expect(res.body).toMatchObject([
        { quantity: 3, note: "b", employee: { username: ADMIN_USERNAME } },
        { quantity: 2, note: "a", employee: { username: WORKER_USERNAME } },
        {
          type: "receipt",
          quantity: 0.07,
          note: null,
          createdAt: "2026-03-01T09:00:00.000Z",
        },
      ]);
    }
  });

  it("lists Receipts and Issues together, newest first", async () => {
    let now = new Date("2026-03-01T08:00:00.000Z");
    const ctx = createTestApp({ now: () => now });
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);
    await recordReceipt(ctx.app, token, id, { quantity: 3 });
    now = new Date("2026-03-01T09:00:00.000Z");
    await recordIssue(ctx.app, token, id, { quantity: 1, note: "Sold" });
    now = new Date("2026-03-01T10:00:00.000Z");
    await recordReceipt(ctx.app, token, id, { quantity: 2 });

    const res = await getMovements(ctx.app, token, id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject([
      { type: "receipt", quantity: 2 },
      { type: "issue", quantity: 1, note: "Sold" },
      { type: "receipt", quantity: 3 },
    ]);
  });

  it("answers an empty array for a Product without Movements", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const id = await createProduct(ctx.app, token);

    const res = await getMovements(ctx.app, token, id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("access to a Product's Movements", () => {
  // "1.0" and "0x1" are 1 for Number(), and 1 is the Product's id.
  it.each(["999999", "abc", "0", "-1", "1.0", "0x1", "9".repeat(30)])(
    "answers 404 for the unknown id %s, and records nothing",
    async (id) => {
      const ctx = createTestApp();
      const token = await loginAsAdmin(ctx);
      const productId = await createProduct(ctx.app, token);
      expect(productId).toBe(1);

      for (const res of [
        await recordReceipt(ctx.app, token, id, { quantity: 1 }),
        await recordIssue(ctx.app, token, id, { quantity: 1 }),
        await getMovements(ctx.app, token, id),
      ]) {
        expect(res.status).toBe(404);
        // The message tells an unknown Product from an unknown path.
        expect(res.body).toEqual({ error: "Product not found." });
      }
      expect((await getMovements(ctx.app, token, productId)).body).toEqual([]);
    },
  );

  it("answers 401 without a token", async () => {
    const { app } = createTestApp();

    for (const res of [
      await request(app).post("/products/1/receipts").send({ quantity: 1 }),
      await request(app).post("/products/1/issues").send({ quantity: 1 }),
      await request(app).get("/products/1/movements"),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Unauthorized" });
    }
  });
});
