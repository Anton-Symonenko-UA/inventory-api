import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  applyMigrations,
  openDatabase,
  type Database,
} from "../src/db/client.js";
import { bootstrapFirstAdmin } from "../src/employees.js";

export const TEST_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface TestAppOptions {
  now?: () => Date;
  sessionTtlMs?: number;
}

/** Builds the app on a fresh, migrated in-memory database. */
export function createTestApp({
  now = () => new Date(),
  sessionTtlMs = TEST_SESSION_TTL_MS,
}: TestAppOptions = {}) {
  const db = openDatabase(":memory:");
  applyMigrations(db);
  return { app: createApp({ db, sessionTtlMs, now }), db };
}

export const ADMIN_USERNAME = "admin";
export const ADMIN_PASSWORD = "admin password";

export const WORKER_USERNAME = "worker";
export const WORKER_PASSWORD = "worker password";

/** Logs in through POST /auth/login and returns the token. */
async function login(
  app: Express,
  username: string,
  password: string,
): Promise<string> {
  const res = await request(app)
    .post("/auth/login")
    .send({ username, password });
  if (res.status !== 200) {
    throw new Error(`Login failed with status ${res.status}.`);
  }
  return res.body.token as string;
}

/**
 * Creates the first admin through the bootstrap function, logs in through
 * POST /auth/login and returns the token.
 */
export async function loginAsAdmin({
  app,
  db,
}: {
  app: Express;
  db: Database;
}): Promise<string> {
  const created = await bootstrapFirstAdmin(db, ADMIN_USERNAME, ADMIN_PASSWORD);
  if (!created.ok) throw new Error(created.message);
  return login(app, ADMIN_USERNAME, ADMIN_PASSWORD);
}

/**
 * Creates a worker through POST /employees with an admin's token, logs in
 * through POST /auth/login and returns the worker's token.
 */
export async function loginAsWorker(
  { app }: { app: Express },
  adminToken: string,
): Promise<string> {
  const created = await request(app)
    .post("/employees")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ username: WORKER_USERNAME, password: WORKER_PASSWORD });
  if (created.status !== 201) {
    throw new Error(`Creating a worker failed with status ${created.status}.`);
  }
  return login(app, WORKER_USERNAME, WORKER_PASSWORD);
}
