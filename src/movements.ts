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

export type RecordReceiptResult =
  | { ok: true; movement: Movement }
  | { ok: false; error: "invalid_input" | "not_found"; message: string };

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

const PRODUCT_NOT_FOUND = {
  ok: false,
  error: "not_found",
  message: "Product not found.",
} as const;

/** Returns the unit of a Product, or undefined for an unknown one. */
function findProduct(
  // The database or a transaction on it.
  db: Pick<Database, "select">,
  id: number,
): { unit: Unit } | undefined {
  const [product] = db
    .select({ unit: products.unit })
    .from(products)
    .where(eq(products.id, id))
    .all();
  return product;
}

/**
 * Records a Receipt of a Product by an Employee. The check of the Product and
 * the insert run in one transaction.
 */
export function recordReceipt(
  db: Database,
  productId: number,
  input: MovementInput,
  employee: Employee,
  now: Date,
): RecordReceiptResult {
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

  return db.transaction((tx): RecordReceiptResult => {
    const product = findProduct(tx, productId);
    if (!product) return PRODUCT_NOT_FOUND;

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

    const [row] = tx
      .insert(movements)
      .values({
        productId,
        type: "receipt",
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
        type: "receipt",
        quantity: fromHundredths(quantityHundredths),
        note,
        createdAt: now,
        employee: { id: employee.id, username: employee.username },
      },
    };
  });
}

/** Returns every Movement of a Product, newest first. */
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
      hundredths: sql<number>`sum(case when ${movements.type} = 'receipt' then ${movements.quantityHundredths} else -${movements.quantityHundredths} end)`,
    })
    .from(movements)
    .groupBy(movements.productId)
    .all();
  return new Map(
    rows.map((row) => [row.productId, fromHundredths(row.hundredths)]),
  );
}
