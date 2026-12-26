import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import type { Database } from "./db/client.js";
import { healthRouter } from "./routes/health.js";

export interface AppDependencies {
  db: Database;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Not Found" });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal Server Error" });
};

export function createApp({ db }: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(healthRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
