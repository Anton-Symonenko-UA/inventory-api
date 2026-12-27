import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Database } from "./db/client.js";
import { employees, sessions } from "./db/schema.js";
import { employeeColumns, type Employee } from "./employees.js";

const TOKEN_BYTES = 32;

export interface SessionOptions {
  /** Session lifetime in milliseconds, fixed from login. */
  ttlMs: number;
  now: () => Date;
}

export interface StartedSession {
  token: string;
  expiresAt: Date;
}

// Only this hash is stored, so a copy of the database does not let anyone log in.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/**
 * Starts a Session for an Employee and returns its token, which is not stored.
 * It also deletes all expired Sessions, so no background job is needed.
 */
export function startSession(
  db: Database,
  employeeId: number,
  { ttlMs, now }: SessionOptions,
): StartedSession {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const createdAt = now();
  const expiresAt = new Date(createdAt.getTime() + ttlMs);
  db.delete(sessions).where(lte(sessions.expiresAt, createdAt)).run();
  db.insert(sessions)
    .values({ tokenHash: hashToken(token), employeeId, createdAt, expiresAt })
    .run();
  return { token, expiresAt };
}

/**
 * Resolves a token to the Employee of its Session, or null for an unknown
 * token or an expired Session. The role is read from `employees`, so a role
 * change applies at once.
 */
export function resolveSession(
  db: Database,
  token: string,
  now: Date,
): Employee | null {
  const [employee] = db
    .select(employeeColumns)
    .from(sessions)
    .innerJoin(employees, eq(employees.id, sessions.employeeId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, now),
      ),
    )
    .limit(1)
    .all();
  return employee ?? null;
}

/** Ends the Session of a token at once. Other Sessions are not affected. */
export function endSession(db: Database, token: string): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}
