import { and, eq, isNotNull, isNull, ne } from "drizzle-orm";
import type { Database } from "./db/client.js";
import { products, type Unit } from "./db/schema.js";
import {
  hasMovements,
  PRODUCT_NOT_FOUND,
  productStock,
  stockByProduct,
} from "./movements.js";

export interface Product {
  id: number;
  sku: string;
  name: string;
  unit: Unit;
  stock: number;
  needsReorder: boolean;
}

export interface ProductInput {
  name: string;
  sku: string;
  unit: Unit;
}

export type CreateProductResult =
  | { ok: true; product: Product }
  | { ok: false; error: "invalid_input" | "sku_taken"; message: string };

export type UpdateProductResult =
  | { ok: true; product: Product }
  | {
      ok: false;
      error: "invalid_input" | "not_found" | "sku_taken" | "unit_locked";
      message: string;
    };

export type DeleteProductResult =
  | { ok: true }
  | { ok: false; error: "not_found" | "has_stock"; message: string };

const SKU_TAKEN = {
  ok: false,
  error: "sku_taken",
  message: "SKU is already taken.",
} as const;

const NAME_MAX = 200;
const SKU_MAX = 64;

/** Stock at or below this is Low Stock, for every Product and unit. */
const REORDER_THRESHOLD = 5;

// SQLite orders text by character code, which puts "І" before "А".
const skuCollator = new Intl.Collator("uk");

/** The stored columns that a Product shows, for selects and returning. */
const productColumns = {
  id: products.id,
  sku: products.sku,
  name: products.name,
  unit: products.unit,
};

type ProductRow = Pick<Product, keyof typeof productColumns>;

function toProduct(row: ProductRow, stock: number): Product {
  return { ...row, stock, needsReorder: stock <= REORDER_THRESHOLD };
}

/**
 * Trims and upper-cases a SKU, as it is stored and compared. NFC gives letters
 * such as "Й" one form, so that SKUs that look the same are the same.
 */
function normaliseSku(sku: string): string {
  return sku.trim().toUpperCase().normalize("NFC");
}

/**
 * Returns an error message for invalid input, or null when it is valid. A
 * field that is undefined is not checked.
 */
function validateProduct(
  name: string | undefined,
  sku: string | undefined,
): string | null {
  if (name !== undefined) {
    // Count characters (code points), not UTF-16 code units.
    const length = [...name].length;
    if (length < 1 || length > NAME_MAX) {
      return `Name must be 1 to ${NAME_MAX} characters.`;
    }
  }
  if (sku !== undefined) {
    const length = [...sku].length;
    if (length < 1 || length > SKU_MAX || /\s/.test(sku)) {
      return `SKU must be 1 to ${SKU_MAX} characters without spaces.`;
    }
  }
  return null;
}

/**
 * Creates a Product. Refuses a SKU that another Product has, unless that
 * Product is deleted.
 */
export function createProduct(
  db: Database,
  input: ProductInput,
  now: Date,
): CreateProductResult {
  const name = input.name.trim();
  const sku = normaliseSku(input.sku);
  const { unit } = input;
  const invalid = validateProduct(name, sku);
  if (invalid) return { ok: false, error: "invalid_input", message: invalid };

  // The unique index decides, so two requests at once cannot both pass.
  const [row] = db
    .insert(products)
    .values({ name, sku, unit, createdAt: now })
    // No target: Drizzle writes invalid SQL for one with a partial index. Only
    // the SKU can conflict, because the database assigns the id.
    .onConflictDoNothing()
    .returning(productColumns)
    .all();
  if (!row) return SKU_TAKEN;
  // A new Product has no Movements yet.
  return { ok: true, product: toProduct(row, 0) };
}

/**
 * Changes the given fields of a Product and keeps the others. Refuses a SKU
 * that another Product has, and a different unit after the first Movement. The
 * checks and the update run in one transaction.
 */
export function updateProduct(
  db: Database,
  id: number,
  changes: Partial<ProductInput>,
): UpdateProductResult {
  const newName = changes.name?.trim();
  const newSku =
    changes.sku === undefined ? undefined : normaliseSku(changes.sku);
  const invalid = validateProduct(newName, newSku);
  if (invalid) return { ok: false, error: "invalid_input", message: invalid };

  return db.transaction((tx): UpdateProductResult => {
    const [current] = tx
      .select(productColumns)
      .from(products)
      .where(and(eq(products.id, id), isNull(products.deletedAt)))
      .all();
    if (!current) return PRODUCT_NOT_FOUND;

    const name = newName ?? current.name;
    const sku = newSku ?? current.sku;
    const unit = changes.unit ?? current.unit;

    // Another unit would change the meaning of the recorded quantities.
    if (unit !== current.unit && hasMovements(tx, id)) {
      return {
        ok: false,
        error: "unit_locked",
        message: "Unit cannot change after the first Movement.",
      };
    }

    // The same rule as the unique index, which would throw on a conflict.
    const [skuOwner] = tx
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.sku, sku),
          isNull(products.deletedAt),
          ne(products.id, id),
        ),
      )
      .all();
    if (skuOwner) return SKU_TAKEN;

    tx.update(products)
      .set({ name, sku, unit })
      .where(eq(products.id, id))
      .run();
    return {
      ok: true,
      product: toProduct({ id, name, sku, unit }, productStock(tx, id)),
    };
  });
}

/**
 * Marks a Product as deleted, because its Movements must stay (ADR-0003).
 * Refuses a Product that has Stock. The check and the update run in one
 * transaction.
 */
export function deleteProduct(
  db: Database,
  id: number,
  now: Date,
): DeleteProductResult {
  return db.transaction((tx): DeleteProductResult => {
    const [current] = tx
      .select({ unit: products.unit })
      .from(products)
      .where(and(eq(products.id, id), isNull(products.deletedAt)))
      .all();
    if (!current) return PRODUCT_NOT_FOUND;

    const stock = productStock(tx, id);
    if (stock > 0) {
      return {
        ok: false,
        error: "has_stock",
        message: `Product still has Stock, which is ${stock} ${current.unit}.`,
      };
    }

    tx.update(products)
      .set({ deletedAt: now })
      .where(eq(products.id, id))
      .run();
    return { ok: true };
  });
}

/**
 * Returns the Products that are not deleted, or only the deleted ones, ordered
 * by SKU in the Ukrainian alphabet.
 */
export function listProducts(
  db: Database,
  { deleted }: { deleted: boolean },
): Product[] {
  const stock = stockByProduct(db);
  return db
    .select(productColumns)
    .from(products)
    .where(deleted ? isNotNull(products.deletedAt) : isNull(products.deletedAt))
    .all()
    .sort((a, b) => skuCollator.compare(a.sku, b.sku))
    .map((row) => {
      const product = toProduct(row, stock.get(row.id) ?? 0);
      // Nobody reorders a deleted Product.
      return deleted ? { ...product, needsReorder: false } : product;
    });
}
