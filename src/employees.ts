import { hash } from "./auth/password.js";
import type { Database } from "./db/client.js";
import { employees, type Role } from "./db/schema.js";

export interface Employee {
  id: number;
  username: string;
  role: Role;
}

export type BootstrapResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: "invalid_input" | "employees_exist"; message: string };

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

/** Trims and lower-cases a username, as it is stored and matched. */
export function normaliseUsername(username: string): string {
  return username.trim().toLowerCase();
}

/** Returns an error message for invalid input, or null when it is valid. */
function validateCredentials(
  username: string,
  password: string,
): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return "Username must be 3 to 32 characters from a-z, 0-9, '.', '_' and '-'.";
  }
  // Count characters (code points), not UTF-16 code units.
  const length = [...password].length;
  if (length < PASSWORD_MIN || length > PASSWORD_MAX) {
    return `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;
  }
  return null;
}

// The database or a transaction on it.
type Queryable = Pick<Database, "select">;

/** Returns true when at least one Employee exists. */
export function hasEmployees(db: Queryable): boolean {
  return (
    db.select({ id: employees.id }).from(employees).limit(1).all().length > 0
  );
}

/**
 * Creates the first Employee, with the role admin. Refuses when any Employee
 * already exists. The check and the insert run in one transaction.
 */
export async function bootstrapFirstAdmin(
  db: Database,
  rawUsername: string,
  password: string,
): Promise<BootstrapResult> {
  const username = normaliseUsername(rawUsername);
  const invalid = validateCredentials(username, password);
  if (invalid) return { ok: false, error: "invalid_input", message: invalid };

  // Hash before the transaction: better-sqlite3 transactions are synchronous.
  const passwordHash = await hash(password);

  return db.transaction((tx): BootstrapResult => {
    if (hasEmployees(tx)) {
      return {
        ok: false,
        error: "employees_exist",
        message: "Employees already exist.",
      };
    }
    const [employee] = tx
      .insert(employees)
      .values({ username, passwordHash, role: "admin" })
      .returning({
        id: employees.id,
        username: employees.username,
        role: employees.role,
      })
      .all();
    return { ok: true, employee: employee! };
  });
}
