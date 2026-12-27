import type { RequestHandler, Response } from "express";
import type { Database } from "../db/client.js";
import type { Role } from "../db/schema.js";
import type { Employee } from "../employees.js";
import { resolveSession } from "../sessions.js";

declare module "express-serve-static-core" {
  interface Locals {
    /** The current Employee, set by `requireAuth`. */
    employee?: Employee;
    /** The token of the current Session, set by `requireAuth`. */
    sessionToken?: string;
  }
}

// The auth scheme is case-insensitive (RFC 9110); the token is one word.
const BEARER_PATTERN = /^Bearer +(\S+)$/i;

/**
 * Resolves the bearer token to the current Employee and puts both on
 * `res.locals`, or answers 401. Mounted after the public routes and before all
 * others, so every later route, and every unknown path, needs it.
 */
export function requireAuth(db: Database, now: () => Date): RequestHandler {
  return (req, res, next) => {
    const token = BEARER_PATTERN.exec(req.get("Authorization") ?? "")?.[1];
    const employee =
      token === undefined ? null : resolveSession(db, token, now());
    if (!employee) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    res.locals.employee = employee;
    res.locals.sessionToken = token;
    next();
  };
}

/** Returns the current Employee; only for routes behind `requireAuth`. */
export function currentEmployee(res: Response): Employee {
  const { employee } = res.locals;
  if (!employee) throw new Error("requireAuth must run before this route.");
  return employee;
}

/**
 * Lets only Employees with the given role through; answers 403 to others. Put
 * it on each route that needs it, behind `requireAuth`.
 */
export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if (currentEmployee(res).role !== role) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

/** Returns the current Session's token; only for routes behind `requireAuth`. */
export function currentSessionToken(res: Response): string {
  const { sessionToken } = res.locals;
  if (!sessionToken) throw new Error("requireAuth must run before this route.");
  return sessionToken;
}
