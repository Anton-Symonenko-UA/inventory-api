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

function editProduct(
  app: Express,
  token: string,
  productId: number | string,
  body: object | undefined,
) {
  return request(app)
    .patch(`/products/${productId}`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function deleteProduct(
  app: Express,
  token: string,
  productId: number | string,
) {
  return request(app)
    .delete(`/products/${productId}`)
    .set("Authorization", `Bearer ${token}`);
}

async function recordReceipt(
  app: Express,
  token: string,
  productId: number,
  quantity: number,
): Promise<void> {
  const res = await request(app)
    .post(`/products/${productId}/receipts`)
    .set("Authorization", `Bearer ${token}`)
    .send({ quantity });
  if (res.status !== 201) {
    throw new Error(`Recording a Receipt failed with status ${res.status}.`);
  }
}

async function recordIssue(
  app: Express,
  token: string,
  productId: number,
  quantity: number,
): Promise<void> {
  const res = await request(app)
    .post(`/products/${productId}/issues`)
    .set("Authorization", `Bearer ${token}`)
    .send({ quantity });
  if (res.status !== 201) {
    throw new Error(`Recording an Issue failed with status ${res.status}.`);
  }
}

function getProducts(app: Express, token: string, query = "") {
  return request(app)
    .get(`/products${query}`)
    .set("Authorization", `Bearer ${token}`);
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

describe("PATCH /products/:id", () => {
  const flour = { name: "Flour", sku: "FL-1", unit: "kg" };

  /** Creates the Product `flour` and returns the context, a token and its id. */
  async function setUp() {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const created = await createProduct(ctx.app, token, flour);
    expect(created.status).toBe(201);
    return { ...ctx, token, id: created.body.id as number };
  }

  it.each([
    ["the name", { name: " Rye flour " }, { name: "Rye flour" }],
    ["the SKU", { sku: " жито-1 " }, { sku: "ЖИТО-1" }],
    ["the unit", { unit: "pcs" }, { unit: "pcs" }],
    [
      "every field",
      { name: "Milk", sku: "MI-1", unit: "l" },
      { name: "Milk", sku: "MI-1", unit: "l" },
    ],
  ])("changes only %s", async (_case, body, changed) => {
    const { app, token, id } = await setUp();

    const res = await editProduct(app, token, id, body);

    const expected = {
      id,
      ...flour,
      ...changed,
      stock: 0,
      needsReorder: true,
    };
    expect(res.status).toBe(200);
    expect(res.body).toEqual(expected);
    expect((await getProducts(app, token)).body).toEqual([expected]);
  });

  it.each([
    ["no body", undefined],
    ["none of the three fields", { stock: 7 }],
    ["a non-string name", { name: 1 }],
    ["a null name", { name: null, sku: "FL-2" }],
    ["a blank name", { name: "  " }],
    ["a name too long", { name: "n".repeat(201) }],
    ["a non-string SKU", { sku: 1 }],
    ["a null SKU", { name: "Milk", sku: null }],
    ["a blank SKU", { sku: "  " }],
    ["a SKU too long", { sku: "s".repeat(65) }],
    ["a space inside the SKU", { sku: "FL 1" }],
    ["an unknown unit", { unit: "box" }],
    ["a null unit", { name: "Milk", unit: null }],
    ["a valid name with an invalid SKU", { name: "Milk", sku: "" }],
  ])("answers 400 for %s, and changes nothing", async (_case, body) => {
    const { app, token, id } = await setUp();

    const res = await editProduct(app, token, id, body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProducts(app, token)).body).toMatchObject([flour]);
  });

  it("answers 409 when another Product has the SKU, and changes nothing", async () => {
    const { app, token, id } = await setUp();
    const milk = { name: "Milk", sku: "ЖИТО-1", unit: "l" };
    expect((await createProduct(app, token, milk)).status).toBe(201);

    const res = await editProduct(app, token, id, {
      name: "Rye flour",
      sku: " жито-1 ",
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProducts(app, token)).body).toMatchObject([milk, flour]);
  });

  it("accepts the Product's own SKU", async () => {
    const { app, token, id } = await setUp();

    const res = await editProduct(app, token, id, {
      name: "Rye flour",
      sku: " fl-1 ",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Rye flour", sku: "FL-1" });
  });

  it("refuses a different unit after the first Movement, and changes nothing", async () => {
    const { app, token, id } = await setUp();
    await recordReceipt(app, token, id, 7.5);

    const res = await editProduct(app, token, id, {
      name: "Milk",
      sku: "MI-1",
      unit: "l",
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await getProducts(app, token)).body).toMatchObject([flour]);
  });

  it("refuses a different unit when the Movements add up to no Stock", async () => {
    const { app, token, id } = await setUp();
    await recordReceipt(app, token, id, 2);
    const issue = await request(app)
      .post(`/products/${id}/issues`)
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: 2 });
    expect(issue.status).toBe(201);

    const res = await editProduct(app, token, id, { unit: "l" });

    expect(res.status).toBe(409);
  });

  it("changes the name and SKU after a Movement, and accepts the current unit", async () => {
    const { app, token, id } = await setUp();
    await recordReceipt(app, token, id, 7.5);

    const res = await editProduct(app, token, id, {
      name: "Rye flour",
      sku: "RF-1",
      unit: "kg",
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id,
      name: "Rye flour",
      sku: "RF-1",
      unit: "kg",
      stock: 7.5,
      needsReorder: false,
    });
  });

  it("changes the unit when only another Product has Movements", async () => {
    const { app, token, id } = await setUp();
    const milk = { name: "Milk", sku: "MI-1", unit: "l" };
    const other = await createProduct(app, token, milk);
    await recordReceipt(app, token, other.body.id as number, 1);

    const res = await editProduct(app, token, id, { unit: "pcs" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ unit: "pcs", stock: 0 });
  });

  it.each(["2", "0", "abc", "1.0"])(
    "answers 404 for the unknown Product %s",
    async (unknownId) => {
      const { app, token } = await setUp();

      const res = await editProduct(app, token, unknownId, { name: "Milk" });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Product not found." });
    },
  );
});

describe("DELETE /products/:id", () => {
  const flour = { name: "Flour", sku: "FL-1", unit: "kg" };

  /** Creates the Product `flour` and returns the context, a token and its id. */
  async function setUp() {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const created = await createProduct(ctx.app, token, flour);
    expect(created.status).toBe(201);
    return { ...ctx, token, id: created.body.id as number };
  }

  it("deletes only the given Product, which leaves the list", async () => {
    const { app, token, id } = await setUp();
    const milk = { name: "Milk", sku: "MI-1", unit: "l" };
    expect((await createProduct(app, token, milk)).status).toBe(201);

    const res = await deleteProduct(app, token, id);

    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect((await getProducts(app, token)).body).toMatchObject([milk]);
  });

  it("refuses a Product with Stock until all of it is issued", async () => {
    const { app, token, id } = await setUp();
    await recordReceipt(app, token, id, 2.5);
    await recordIssue(app, token, id, 2.49);

    const refused = await deleteProduct(app, token, id);

    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({ error: expect.stringContaining("0.01 kg") });
    expect((await getProducts(app, token)).body).toMatchObject([
      { ...flour, stock: 0.01 },
    ]);

    await recordIssue(app, token, id, 0.01);
    expect((await deleteProduct(app, token, id)).status).toBe(204);
    expect((await getProducts(app, token)).body).toEqual([]);
  });

  it.each(["2", "0", "abc", "1.0"])(
    "answers 404 for the unknown Product %s",
    async (unknownId) => {
      const { app, token } = await setUp();

      const res = await deleteProduct(app, token, unknownId);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Product not found." });
      expect((await getProducts(app, token)).body).toHaveLength(1);
    },
  );
});

describe("a deleted Product", () => {
  const flour = { name: "Flour", sku: "FL-1", unit: "kg" };

  /** Creates `flour`, moves 2 kg in and out, and deletes it. */
  async function setUp() {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);
    const created = await createProduct(ctx.app, token, flour);
    const id = created.body.id as number;
    await recordReceipt(ctx.app, token, id, 2);
    await recordIssue(ctx.app, token, id, 2);
    expect((await deleteProduct(ctx.app, token, id)).status).toBe(204);
    return { ...ctx, token, id };
  }

  function getMovements(app: Express, token: string, productId: number) {
    return request(app)
      .get(`/products/${productId}/movements`)
      .set("Authorization", `Bearer ${token}`);
  }

  const history = [
    { type: "issue", quantity: 2 },
    { type: "receipt", quantity: 2 },
  ];

  it("answers 404 to a change, a deletion and new Movements", async () => {
    const { app, token, id } = await setUp();
    const post = (path: string) =>
      request(app)
        .post(`/products/${id}/${path}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ quantity: 1 });

    for (const res of [
      await editProduct(app, token, id, { name: "Milk" }),
      await deleteProduct(app, token, id),
      await post("receipts"),
      await post("issues"),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Product not found." });
    }

    const deleted = await getProducts(app, token, "?deleted=true");
    expect(deleted.body).toMatchObject([{ ...flour, id, stock: 0 }]);
  });

  it("keeps its full history, for both roles", async () => {
    const { app, token, id } = await setUp();
    const workerToken = await loginAsWorker({ app }, token);

    for (const employeeToken of [token, workerToken]) {
      const res = await getMovements(app, employeeToken, id);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject(history);
    }
  });

  it("gives its SKU to one new Product, which starts empty", async () => {
    const { app, token, id } = await setUp();
    const rye = { name: "Rye flour", sku: "FL-1", unit: "pcs" };

    const created = await createProduct(app, token, rye);

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ ...rye, stock: 0 });
    const newId = created.body.id as number;
    expect(newId).not.toBe(id);
    expect((await getMovements(app, token, newId)).body).toEqual([]);
    expect((await getMovements(app, token, id)).body).toMatchObject(history);
    expect((await createProduct(app, token, rye)).status).toBe(409);
  });

  it("gives its SKU to a Product that is edited", async () => {
    const { app, token } = await setUp();
    const milk = { name: "Milk", sku: "MI-1", unit: "l" };
    const other = await createProduct(app, token, milk);

    const res = await editProduct(app, token, other.body.id as number, {
      sku: "FL-1",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...milk, sku: "FL-1" });
  });
});

describe("GET /products?deleted", () => {
  it("lists only deleted Products or only the others, for both roles", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const ids: number[] = [];
    for (const sku of ["Ґ-1", "B-1", "Г-1"]) {
      const body = { name: "Flour", sku, unit: "kg" };
      const created = await createProduct(ctx.app, adminToken, body);
      ids.push(created.body.id as number);
    }
    const [second, kept, first] = ids as [number, number, number];
    for (const id of [second, first]) {
      expect((await deleteProduct(ctx.app, adminToken, id)).status).toBe(204);
    }

    const flour = { name: "Flour", unit: "kg", stock: 0 };
    for (const token of [adminToken, workerToken]) {
      const deleted = await getProducts(ctx.app, token, "?deleted=true");
      expect(deleted.status).toBe(200);
      expect(deleted.body).toEqual([
        { ...flour, id: first, sku: "Г-1", needsReorder: false },
        { ...flour, id: second, sku: "Ґ-1", needsReorder: false },
      ]);

      for (const query of ["", "?deleted=false"]) {
        const res = await getProducts(ctx.app, token, query);
        expect(res.status).toBe(200);
        expect(res.body).toEqual([
          { ...flour, id: kept, sku: "B-1", needsReorder: true },
        ]);
      }
    }
  });

  it.each([
    "?deleted",
    "?deleted=",
    "?deleted=1",
    "?deleted=TRUE",
    "?deleted=true&deleted=false",
  ])("answers 400 for %s", async (query) => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await getProducts(ctx.app, token, query);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });
});

describe("access to /products", () => {
  const body = { name: "Flour", sku: "FL-1", unit: "kg" };

  it("answers 401 without a token", async () => {
    const { app } = createTestApp();

    for (const res of [
      await request(app).get("/products"),
      await request(app).post("/products").send(body),
      await request(app).patch("/products/1").send(body),
      await request(app).delete("/products/1"),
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

  it("answers 403 to a worker who edits a Product, and changes nothing", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const created = await createProduct(ctx.app, adminToken, body);
    const id = created.body.id as number;

    const res = await editProduct(ctx.app, workerToken, id, { name: "Milk" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden" });
    expect((await getProducts(ctx.app, workerToken)).body).toMatchObject([
      body,
    ]);
  });

  it("answers 403 to a worker who deletes a Product, and deletes nothing", async () => {
    const ctx = createTestApp();
    const adminToken = await loginAsAdmin(ctx);
    const workerToken = await loginAsWorker(ctx, adminToken);
    const created = await createProduct(ctx.app, adminToken, body);
    const id = created.body.id as number;

    const res = await deleteProduct(ctx.app, workerToken, id);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Forbidden" });
    expect((await getProducts(ctx.app, workerToken)).body).toMatchObject([
      body,
    ]);
  });
});
