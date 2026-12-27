import { desc, eq, sql } from "drizzle-orm";
import type { Database } from "./db/client.js";
import {
  employees,
  movements,
  products,
  type MovementType,
  type Unit,
} from "./db/schema.js";
import type { Employee } from "./employees.js";

export interface Movement {
  id: number;
  type: MovementType;
  quantity: number;
  note: string | null;
  createdAt: Date;
  /** The Employee who recorded it. */
  employee: Pick<Employee, "id" | "username">;
}

export interface MovementInput {
  quantity: number;
  note: string | null;
}

export type RecordMovementResult =
  | { ok: true; movement: Movement }
  | {
      ok: false;
      error: "invalid_input" | "not_found" | "exceeds_stock";
      message: string;
    };

export type ListMovementsResult =
  | { ok: true; movements: Movement[] }
  | { ok: false; error: "not_found"; message: string };

const QUANTITY_MAX = 1_000_000;
const NOTE_MAX = 500;

/**
 * Converts a quantity to the integer number of hundredths that is stored, or
 * returns null when the quantity is not valid for the unit. It never rounds.
 */
export function toHundredths(quantity: number, unit: Unit): number | null {
  // Written so that NaN is refused too.
  if (!(quantity > 0 && quantity <= QUANTITY_MAX)) return null;
  if (unit === "pcs" && !Number.isInteger(quantity)) return null;
  const hundredths = Math.round(quantity * 100);
  // 0.07 * 100 is not exactly 7, but 7 / 100 is exactly the number 0.07. So
  // the way back shows whether there were more than two decimal places.
  return fromHundredths(hundredths) === quantity ? hundredths : null;
}

/** Converts stored hundredths back to a plain number. */
export function fromHundredths(hundredths: number): number {
  return hundredths / 100;
}

export const PRODUCT_NOT_FOUND = {
  ok: false,
  error: "not_found",
  message: "Product not found.",
} as const;

// The database or a transaction on it.
type Queryable = Pick<Database, "select">;

/** Returns a Product, deleted or not, or undefined for an unknown one. */
function findProduct(
  db: Queryable,
  id: number,
): { unit: Unit; deletedAt: Date | null } | undefined {
  const [product] = db
    .select({ unit: products.unit, deletedAt: products.deletedAt })
    .from(products)
    .where(eq(products.id, id))
    .all();
  return product;
}

/** Receipts minus Issues, in hundredths. It is null when there are no rows. */
const stockSum = sql<
  number | null
>`sum(case when ${movements.type} = 'receipt' then ${movements.quantityHundredths} else -${movements.quantityHundredths} end)`;

/** Returns the Stock of one Product, in hundredths. */
function stockHundredths(db: Queryable, productId: number): number {
  const [row] = db
    .select({ hundredths: stockSum })
    .from(movements)
    .where(eq(movements.productId, productId))
    .all();
  return row?.hundredths ?? 0;
}

/** Returns the Stock of one Product, which is 0 without Movements. */
export function productStock(db: Queryable, productId: number): number {
  return fromHundredths(stockHundredths(db, productId));
}

/** Returns true when a Product has at least one Movement. */
export function hasMovements(db: Queryable, productId: number): boolean {
  return (
    db
      .select({ id: movements.id })
      .from(movements)
      .where(eq(movements.productId, productId))
      .limit(1)
      .all().length > 0
  );
}

/**
 * Records a Receipt or an Issue of a Product by an Employee. Refuses a deleted
 * Product and an Issue that is larger than the Stock. The checks and the insert
 * run in one transaction, so two Issues at once cannot take the same goods.
 */
export function recordMovement(
  db: Database,
  type: MovementType,
  productId: number,
  input: MovementInput,
  employee: Employee,
  now: Date,
): RecordMovementResult {
  // An empty note is stored as null.
  const note = input.note?.trim() || null;
  // Count characters (code points), not UTF-16 code units.
  if (note !== null && [...note].length > NOTE_MAX) {
    return {
      ok: false,
      error: "invalid_input",
      message: `Note must be at most ${NOTE_MAX} characters.`,
    };
  }

  return db.transaction((tx): RecordMovementResult => {
    const product = findProduct(tx, productId);
    if (!product || product.deletedAt) return PRODUCT_NOT_FOUND;

    const quantityHundredths = toHundredths(input.quantity, product.unit);
    if (quantityHundredths === null) {
      const rule =
        product.unit === "pcs"
          ? "a whole number"
          : "a number with at most two decimal places";
      return {
        ok: false,
        error: "invalid_input",
        message: `Quantity must be ${rule}, greater than 0 and at most ${QUANTITY_MAX}.`,
      };
    }

    if (type === "issue") {
      const stock = stockHundredths(tx, productId);
      if (quantityHundredths > stock) {
        return {
          ok: false,
          error: "exceeds_stock",
          message: `Issue is larger than the Stock, which is ${fromHundredths(stock)} ${product.unit}.`,
        };
      }
    }

    const [row] = tx
      .insert(movements)
      .values({
        productId,
        type,
        quantityHundredths,
        note,
        employeeId: employee.id,
        createdAt: now,
      })
      .returning({ id: movements.id })
      .all();
    return {
      ok: true,
      movement: {
        id: row!.id,
        type,
        quantity: fromHundredths(quantityHundredths),
        note,
        createdAt: now,
        employee: { id: employee.id, username: employee.username },
      },
    };
  });
}

/** Returns every Movement of a Product, deleted or not, newest first. */
export function listMovements(
  db: Database,
  productId: number,
): ListMovementsResult {
  if (!findProduct(db, productId)) return PRODUCT_NOT_FOUND;

  const rows = db
    .select({
      id: movements.id,
      type: movements.type,
      quantityHundredths: movements.quantityHundredths,
      note: movements.note,
      createdAt: movements.createdAt,
      employee: { id: employees.id, username: employees.username },
    })
    .from(movements)
    .innerJoin(employees, eq(employees.id, movements.employeeId))
    .where(eq(movements.productId, productId))
    // The id decides between Movements with the same time.
    .orderBy(desc(movements.createdAt), desc(movements.id))
    .all();
  return {
    ok: true,
    movements: rows.map(({ quantityHundredths, ...row }) => ({
      ...row,
      quantity: fromHundredths(quantityHundredths),
    })),
  };
}

/**
 * Returns the Stock of every Product that has Movements, by Product id. It is
 * summed in hundredths, so it is exact.
 */
export function stockByProduct(db: Database): Map<number, number> {
  const rows = db
    .select({
      productId: movements.productId,
      hundredths: stockSum,
    })
    .from(movements)
    .groupBy(movements.productId)
    .all();
  return new Map(
    rows.map((row) => [row.productId, fromHundredths(row.hundredths ?? 0)]),
  );
}
