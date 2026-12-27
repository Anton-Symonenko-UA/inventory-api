import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import type { Database } from "./db/client.js";
import { requireAuth } from "./auth/middleware.js";
import { protectedAuthRouter, publicAuthRouter } from "./routes/auth.js";
import { employeesRouter } from "./routes/employees.js";
import { healthRouter } from "./routes/health.js";
import { productsRouter } from "./routes/products.js";

export interface AppDependencies {
  db: Database;
  /** Session lifetime in milliseconds. */
  sessionTtlMs: number;
  /** The clock; tests inject a fixed one. */
  now: () => Date;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Not Found" });
};

/**
 * True for a client error from body parsing (malformed JSON, body too large)
 * or from decoding a path parameter: its message is safe to show.
 */
function isExposedClientError(err: unknown): err is Error {
  if (!(err instanceof Error)) return false;
  const { status, expose } = err as { status?: unknown; expose?: unknown };
  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    // The router sets no `expose` for a path parameter that it cannot decode.
    (expose === true || err instanceof URIError)
  );
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (isExposedClientError(err)) {
    // The API contract has one status for bad input: 400, not 413 or 415.
    res.status(400).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal Server Error" });
};

export function createApp({ db, sessionTtlMs, now }: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");

  // Public routes.
  app.use(healthRouter(db));
  app.use(publicAuthRouter(db, { ttlMs: sessionTtlMs, now }));

  // Everything below, unknown paths included, needs a valid Session.
  app.use(requireAuth(db, now));
  app.use(protectedAuthRouter(db));
  app.use(employeesRouter(db));
  app.use(productsRouter(db, now));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
