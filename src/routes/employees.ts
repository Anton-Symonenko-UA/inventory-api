import express, { Router } from "express";
import { requireRole } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { createEmployee, listEmployees } from "../employees.js";

/** Admin-only routes: GET /employees, POST /employees. */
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

  return router;
}
