import type { Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createTestApp, loginAsAdmin, loginAsWorker } from "./helpers.js";

function createProduct(app: Express, token: string, body: object | undefined) {
  return request(app)
    .post("/products")
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function getProducts(app: Express, token: string) {
  return request(app).get("/products").set("Authorization", `Bearer ${token}`);
}

describe("POST /products", () => {
  it.each(["pcs", "kg", "l", "m"])(
    "creates a Product counted in %s, with no Stock and marked for reorder",
    async (unit) => {
      const ctx = createTestApp();
      const token = await loginAsAdmin(ctx);

      const res = await createProduct(ctx.app, token, {
        name: "Flour",
        sku: "FL-1",
        unit,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        sku: "FL-1",
        name: "Flour",
        unit,
        stock: 0,
        needsReorder: true,
      });
    },
  );

  it("trims the name and SKU, and upper-cases the SKU", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await createProduct(ctx.app, token, {
      name: "  Rye flour ",
      sku: " жито-їґ1a ",
      unit: "kg",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Rye flour", sku: "ЖИТО-ЇҐ1A" });
  });

  it.each([
    ["no body", undefined],
    ["a missing name", { sku: "FL-1", unit: "kg" }],
    ["a non-string name", { name: 1, sku: "FL-1", unit: "kg" }],
    ["a blank name", { name: "  ", sku: "FL-1", unit: "kg" }],
    ["a name too long", { name: "n".repeat(201), sku: "FL-1", unit: "kg" }],
    ["a missing SKU", { name: "Flour", unit: "kg" }],
    ["a non-string SKU", { name: "Flour", sku: 1, unit: "kg" }],
    ["a blank SKU", { name: "Flour", sku: "  ", unit: "kg" }],
    ["a SKU too long", { name: "Flour", sku: "s".repeat(65), unit: "kg" }],
    ["a space inside the SKU", { name: "Flour", sku: "FL 1", unit: "kg" }],
    ["a tab inside the SKU", { name: "Flour", sku: "FL\t1", unit: "kg" }],
    ["a missing unit", { name: "Flour", sku: "FL-1" }],
    ["an unknown unit", { name: "Flour", sku: "FL-1", unit: "box" }],
    ["a unit in the wrong case", { name: "Flour", sku: "FL-1", unit: "KG" }],
    ["a non-string unit", { name: "Flour", sku: "FL-1", unit: ["kg"] }],
  ])("answers 400 for %s", async (_case, body) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await createProduct(ctx.app, token, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("accepts a name of 200 characters and a SKU of 64", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    // Each of these characters is two UTF-16 code units.
    const name = "🍞".repeat(200);
    const sku = "🍞".repeat(64);

    const res = await createProduct(ctx.app, token, {
      name: ` ${name} `,
      sku: ` ${sku} `,
      unit: "pcs",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name, sku });
  });

  it("answers 409 when the SKU is taken after normalisation", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const first = await createProduct(ctx.app, token, {
      name: "Flour",
      sku: "ЖИТО-1",
      unit: "kg",
    });
    expect(first.status).toBe(201);

    const res = await createProduct(ctx.app, token, {
      name: "Other flour",
      sku: " жито-1 ",
      unit: "kg",
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("answers 409 when the SKU differs only in its Unicode form", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    // "Й" as one code point, and as "И" with a combining breve.
    const composed = "\u0419-1";
    const decomposed = "\u0418\u0306-1";
    const body = { name: "Yoghurt", unit: "pcs" };

    const first = await createProduct(ctx.app, token, {
      ...body,
      sku: decomposed,
    });
    expect(first.status).toBe(201);
    expect(first.body.sku).toBe(composed);

    const res = await createProduct(ctx.app, token, { ...body, sku: composed });
    expect(res.status).toBe(409);
  });

  it("lets two Products have the same name", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    for (const sku of ["FL-1", "FL-2"]) {
      const res = await createProduct(ctx.app, token, {
        name: "Flour",
        sku,
        unit: "kg",
      });
      expect(res.status).toBe(201);
    }
  });
});

describe("GET /products", () => {
  it("lists every Product, ordered by SKU, for an admin and a worker", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    for (const body of [
      { name: "Milk", sku: "C-3", unit: "l" },
      { name: "Bread", sku: "a-1", unit: "pcs" },
      { name: "Flour", sku: "B-2", unit: "kg" },
    ]) {
      const created = await createProduct(ctx.app, adminToken, body);
      expect(created.status).toBe(201);
    }

    for (const token of [adminToken, workerToken]) {
      const res = await getProducts(ctx.app, token);

      const id = expect.any(Number);
      const empty = { stock: 0, needsReorder: true };
      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        { id, sku: "A-1", name: "Bread", unit: "pcs", ...empty },
        { id, sku: "B-2", name: "Flour", unit: "kg", ...empty },
        { id, sku: "C-3", name: "Milk", unit: "l", ...empty },
      ]);
    }
  });

  it("orders Cyrillic SKUs by the Ukrainian alphabet", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    for (const letter of "ЯЇҐДІЄАИГЙЕ") {
      const created = await createProduct(ctx.app, token, {
        name: "Flour",
        sku: `${letter}-1`,
        unit: "kg",
      });
      expect(created.status).toBe(201);
    }

    const res = await getProducts(ctx.app, token);

    const letters = (res.body as { sku: string }[]).map(({ sku }) => sku[0]);
    expect(letters.join("")).toBe("АГҐДЕЄИІЇЙЯ");
  });

  it("answers an empty array when there are no Products", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await getProducts(ctx.app, token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("access to /products", () => {
  const body = { name: "Flour", sku: "FL-1", unit: "kg" };

  it("answers 401 without a token", async () => {
    const { app } = createTestApp();

    for (const res of [
      await request(app).get("/products"),
      await request(app).post("/products").send(body),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Unauthorized" });
    }
  });

  it("answers 403 to a worker who creates a Product, and creates nothing", async () => {
    const ctx = createTestApp();
    const workerToken = await loginAsWorker(ctx, await loginAsAdmin(ctx));

    const res = await createProduct(ctx.app, workerToken, body);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden" });
    expect((await getProducts(ctx.app, workerToken)).body).toEqual([]);
  });
});
