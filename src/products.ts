import type { Database } from "./db/client.js";
import { products, type Unit } from "./db/schema.js";
import { stockByProduct } from "./movements.js";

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

/** Returns an error message for invalid input, or null when it is valid. */
function validateProduct(name: string, sku: string): string | null {
  // Count characters (code points), not UTF-16 code units.
  const nameLength = [...name].length;
  if (nameLength < 1 || nameLength > NAME_MAX) {
    return `Name must be 1 to ${NAME_MAX} characters.`;
  }
  const skuLength = [...sku].length;
  if (skuLength < 1 || skuLength > SKU_MAX || /\s/.test(sku)) {
    return `SKU must be 1 to ${SKU_MAX} characters without spaces.`;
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
  if (!row) {
    return { ok: false, error: "sku_taken", message: "SKU is already taken." };
  }
  // A new Product has no Movements yet.
  return { ok: true, product: toProduct(row, 0) };
}

/** Returns every Product, ordered by SKU in the Ukrainian alphabet. */
export function listProducts(db: Database): Product[] {
  const stock = stockByProduct(db);
  return db
    .select(productColumns)
    .from(products)
    .all()
    .sort((a, b) => skuCollator.compare(a.sku, b.sku))
    .map((row) => toProduct(row, stock.get(row.id) ?? 0));
}
