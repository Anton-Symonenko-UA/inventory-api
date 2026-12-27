import express, { Router } from "express";
import { requireRole } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { ROLES, type Role } from "../db/schema.js";
import { changeRole, createEmployee, listEmployees } from "../employees.js";

/**
 * Returns the id in a path parameter, or 0, which no Employee has, when it is
 * not a plain positive integer. Number() alone would read "1.0" or "0x1" as 1.
 */
function parseId(param: unknown): number {
  return typeof param === "string" && /^[1-9]\d*$/.test(param)
    ? Number(param)
    : 0;
}

function isRole(value: unknown): value is Role {
  return (ROLES as readonly unknown[]).includes(value);
}

/** Admin-only routes: GET and POST /employees, PATCH /employees/:id/role. */
export function employeesRouter(db: Database): Router {
  const router = Router();

  router.get("/employees", requireRole("admin"), (_req, res) => {
    res.status(200).json(listEmployees(db));
  });

  // The role guard runs first, so a worker's body is not even parsed.
  router.post(
    "/employees",
    requireRole("admin"),
    express.json(),
    async (req, res) => {
      const { username, password } = (req.body ?? {}) as Record<
        string,
        unknown
      >;
      if (typeof username !== "string" || typeof password !== "string") {
        res.status(400).json({
          error: "Body must be { username: string, password: string }.",
        });
        return;
      }

      const result = await createEmployee(db, username, password);
      if (!result.ok) {
        const status = result.error === "username_taken" ? 409 : 400;
        res.status(status).json({ error: result.message });
        return;
      }
      res.status(201).json(result.employee);
    },
  );

  router.patch(
    "/employees/:id/role",
    requireRole("admin"),
    express.json(),
    (req, res) => {
      const { role } = (req.body ?? {}) as Record<string, unknown>;
      if (!isRole(role)) {
        res
          .status(400)
          .json({ error: 'Body must be { role: "admin" | "worker" }.' });
        return;
      }

      const result = changeRole(db, parseId(req.params.id), role);
      if (!result.ok) {
        const status = result.error === "last_admin" ? 409 : 404;
        res.status(status).json({ error: result.message });
        return;
      }
      res.status(200).json(result.employee);
    },
  );

  return router;
}
