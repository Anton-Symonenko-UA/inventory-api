import { and, eq, ne } from "drizzle-orm";
import { hash, verify } from "./auth/password.js";
import type { Database } from "./db/client.js";
import { employees, type Role } from "./db/schema.js";

export interface Employee {
  id: number;
  username: string;
  role: Role;
}

/** The columns that make up an Employee, for selects and returning. */
export const employeeColumns = {
  id: employees.id,
  username: employees.username,
  role: employees.role,
};

export type BootstrapResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: "invalid_input" | "employees_exist"; message: string };

export type CreateEmployeeResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: "invalid_input" | "username_taken"; message: string };

export type ChangeRoleResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: "not_found" | "last_admin"; message: string };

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
      .returning(employeeColumns)
      .all();
    return { ok: true, employee: employee! };
  });
}

/**
 * Creates an Employee after the bootstrap, always with the role worker. Refuses
 * a username that is already taken.
 */
export async function createEmployee(
  db: Database,
  rawUsername: string,
  password: string,
): Promise<CreateEmployeeResult> {
  const username = normaliseUsername(rawUsername);
  const invalid = validateCredentials(username, password);
  if (invalid) return { ok: false, error: "invalid_input", message: invalid };

  const passwordHash = await hash(password);

  // The unique constraint decides, so two requests at once cannot both pass.
  const [employee] = db
    .insert(employees)
    .values({ username, passwordHash, role: "worker" })
    .onConflictDoNothing({ target: employees.username })
    .returning(employeeColumns)
    .all();
  if (!employee) {
    return {
      ok: false,
      error: "username_taken",
      message: "Username is already taken.",
    };
  }
  return { ok: true, employee };
}

/** Returns every Employee, ordered by id. */
export function listEmployees(db: Database): Employee[] {
  return db.select(employeeColumns).from(employees).orderBy(employees.id).all();
}

/**
 * Changes the role of an Employee. Refuses to demote the last admin. The checks
 * and the update run in one transaction.
 */
export function changeRole(
  db: Database,
  id: number,
  role: Role,
): ChangeRoleResult {
  return db.transaction((tx): ChangeRoleResult => {
    const [employee] = tx
      .select(employeeColumns)
      .from(employees)
      .where(eq(employees.id, id))
      .all();
    if (!employee) {
      return { ok: false, error: "not_found", message: "Employee not found." };
    }

    if (employee.role === "admin" && role !== "admin") {
      const otherAdmins = tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.role, "admin"), ne(employees.id, id)))
        .limit(1)
        .all();
      if (otherAdmins.length === 0) {
        return {
          ok: false,
          error: "last_admin",
          message: "The last admin cannot lose the role.",
        };
      }
    }

    tx.update(employees).set({ role }).where(eq(employees.id, id)).run();
    return { ok: true, employee: { ...employee, role } };
  });
}

// A valid hash with the same parameters as real ones, so that login for an
// unknown username takes about as long as for a wrong password.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$2XGNigpU8GyufWFWk+dn/Q$qpr/4DcbwMSCX2yNxTL7s7kexpkxeW+nT0hOVNzKg6s";

/**
 * Returns the Employee whose username and password match, or null. An unknown
 * username still runs a password verification, against a dummy hash.
 */
export async function verifyCredentials(
  db: Database,
  rawUsername: string,
  password: string,
): Promise<Employee | null> {
  const [found] = db
    .select({ employee: employeeColumns, passwordHash: employees.passwordHash })
    .from(employees)
    .where(eq(employees.username, normaliseUsername(rawUsername)))
    .limit(1)
    .all();
  const matches = await verify(
    password,
    found?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  if (!found || !matches) return null;
  return found.employee;
}
