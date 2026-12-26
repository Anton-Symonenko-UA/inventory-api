import { sql } from "drizzle-orm";
import { Router } from "express";
import type { Database } from "../db/client.js";

export function healthRouter(db: Database): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    try {
      db.get(sql`select 1`);
    } catch {
      res.status(503).json({ status: "error", database: "error" });
      return;
    }
    res.status(200).json({ status: "ok", database: "ok" });
  });

  return router;
}
