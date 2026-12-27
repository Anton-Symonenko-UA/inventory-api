import express, { Router } from "express";
import { currentEmployee, requireRole } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { UNITS, type Unit } from "../db/schema.js";
import { listMovements, recordReceipt } from "../movements.js";
import { createProduct, listProducts } from "../products.js";
import { parseId } from "./params.js";

function isUnit(value: unknown): value is Unit {
  return (UNITS as readonly unknown[]).includes(value);
}

/**
 * Routes for Products and their Movements. Any Employee may use them, except
 * POST /products, which is for an admin.
 */
export function productsRouter(db: Database, now: () => Date): Router {
  const router = Router();

  router.get("/products", (_req, res) => {
    res.status(200).json(listProducts(db));
  });

  // The role guard runs first, so a worker's body is not even parsed.
  router.post("/products", requireRole("admin"), express.json(), (req, res) => {
    const { name, sku, unit } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || typeof sku !== "string" || !isUnit(unit)) {
      res.status(400).json({
        error:
          'Body must be { name: string, sku: string, unit: "pcs" | "kg" | "l" | "m" }.',
      });
      return;
    }

    const result = createProduct(db, { name, sku, unit }, now());
    if (!result.ok) {
      const status = result.error === "sku_taken" ? 409 : 400;
      res.status(status).json({ error: result.message });
      return;
    }
    res.status(201).json(result.product);
  });

  router.post("/products/:id/receipts", express.json(), (req, res) => {
    // An author or a time in the body is ignored: the server sets both.
    const { quantity, note = null } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    if (
      typeof quantity !== "number" ||
      (note !== null && typeof note !== "string")
    ) {
      res
        .status(400)
        .json({ error: "Body must be { quantity: number, note?: string }." });
      return;
    }

    const result = recordReceipt(
      db,
      parseId(req.params.id),
      { quantity, note },
      currentEmployee(res),
      now(),
    );
    if (!result.ok) {
      const status = result.error === "not_found" ? 404 : 400;
      res.status(status).json({ error: result.message });
      return;
    }
    res.status(201).json(result.movement);
  });

  router.get("/products/:id/movements", (req, res) => {
    const result = listMovements(db, parseId(req.params.id));
    if (!result.ok) {
      res.status(404).json({ error: result.message });
      return;
    }
    res.status(200).json(result.movements);
  });

  return router;
}
