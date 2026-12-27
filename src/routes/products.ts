import express, { Router } from "express";
import { requireRole } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { UNITS, type Unit } from "../db/schema.js";
import { createProduct, listProducts } from "../products.js";

function isUnit(value: unknown): value is Unit {
  return (UNITS as readonly unknown[]).includes(value);
}

/** Routes for Products: GET /products for any Employee, POST for an admin. */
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

  return router;
}
