import express, { Router } from "express";
import { currentEmployee, currentSessionToken } from "../auth/middleware.js";
import type { Database } from "../db/client.js";
import { verifyCredentials } from "../employees.js";
import { endSession, startSession, type SessionOptions } from "../sessions.js";

/** Public routes: POST /auth/login. */
export function publicAuthRouter(
  db: Database,
  sessionOptions: SessionOptions,
): Router {
  const router = Router();

  router.post("/auth/login", express.json(), async (req, res) => {
    const { username, password } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof username !== "string" || typeof password !== "string") {
      res.status(400).json({
        error: "Body must be { username: string, password: string }.",
      });
      return;
    }

    const employee = await verifyCredentials(db, username, password);
    if (!employee) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }

    const { token, expiresAt } = startSession(db, employee.id, sessionOptions);
    res.status(200).json({ token, expiresAt: expiresAt.toISOString() });
  });

  return router;
}

/** Routes for any logged-in Employee: GET /auth/me, POST /auth/logout. */
export function protectedAuthRouter(db: Database): Router {
  const router = Router();

  router.get("/auth/me", (_req, res) => {
    const { id, username, role } = currentEmployee(res);
    res.status(200).json({ id, username, role });
  });

  router.post("/auth/logout", (_req, res) => {
    endSession(db, currentSessionToken(res));
    res.status(204).end();
  });

  return router;
}
