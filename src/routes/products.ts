import express, { Router, type RequestHandler } from "express";
import { currentEmployee, requireRole } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { UNITS, type MovementType, type Unit } from "../db/schema.js";
import { listMovements, recordMovement } from "../movements.js";
import {
  createProduct,
  deleteProduct,
  listProducts,
  updateProduct,
} from "../products.js";
import { parseId } from "./params.js";

function isUnit(value: unknown): value is Unit {
  return (UNITS as readonly unknown[]).includes(value);
}

const RECORD_ERROR_STATUS = {
  invalid_input: 400,
  not_found: 404,
  exceeds_stock: 409,
} as const;

const UPDATE_ERROR_STATUS = {
  invalid_input: 400,
  not_found: 404,
  sku_taken: 409,
  unit_locked: 409,
} as const;

const DELETE_ERROR_STATUS = {
  not_found: 404,
  has_stock: 409,
} as const;

/**
 * Routes for Products and their Movements. Any Employee may use them, except
 * POST /products, PATCH /products/:id and DELETE /products/:id, which are for
 * an admin.
 */
export function productsRouter(db: Database, now: () => Date): Router {
  const router = Router();

  router.get("/products", (req, res) => {
    const { deleted = "false" } = req.query;
    if (deleted !== "true" && deleted !== "false") {
      res
        .status(400)
        .json({ error: 'Query parameter "deleted" must be true or false.' });
      return;
    }
    res.status(200).json(listProducts(db, { deleted: deleted === "true" }));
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

  router.patch(
    "/products/:id",
    requireRole("admin"),
    express.json(),
    (req, res) => {
      const { name, sku, unit } = (req.body ?? {}) as Record<string, unknown>;
      if (
        (name === undefined && sku === undefined && unit === undefined) ||
        (name !== undefined && typeof name !== "string") ||
        (sku !== undefined && typeof sku !== "string") ||
        (unit !== undefined && !isUnit(unit))
      ) {
        res.status(400).json({
          error:
            'Body must have at least one of { name: string, sku: string, unit: "pcs" | "kg" | "l" | "m" }.',
        });
        return;
      }

      const result = updateProduct(db, parseId(req.params.id), {
        name,
        sku,
        unit,
      });
      if (!result.ok) {
        const status = UPDATE_ERROR_STATUS[result.error];
        res.status(status).json({ error: result.message });
        return;
      }
      res.status(200).json(result.product);
    },
  );

  router.delete("/products/:id", requireRole("admin"), (req, res) => {
    const result = deleteProduct(db, parseId(req.params.id), now());
    if (!result.ok) {
      const status = DELETE_ERROR_STATUS[result.error];
      res.status(status).json({ error: result.message });
      return;
    }
    res.status(204).end();
  });

  // Receipts and Issues differ only in the type of the Movement.
  const recordHandler =
    (type: MovementType): RequestHandler<{ id: string }> =>
    (req, res) => {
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

      const result = recordMovement(
        db,
        type,
        parseId(req.params.id),
        { quantity, note },
        currentEmployee(res),
        now(),
      );
      if (!result.ok) {
        const status = RECORD_ERROR_STATUS[result.error];
        res.status(status).json({ error: result.message });
        return;
      }
      res.status(201).json(result.movement);
    };

  router.post(
    "/products/:id/receipts",
    express.json(),
    recordHandler("receipt"),
  );
  router.post("/products/:id/issues", express.json(), recordHandler("issue"));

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
