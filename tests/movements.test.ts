import { describe, expect, it } from "vitest";
import type { Unit } from "../src/db/schema.js";
import { fromHundredths, toHundredths } from "../src/movements.js";

describe("toHundredths", () => {
  it.each<[number, Unit, number]>([
    [2.5, "kg", 250],
    [2.55, "l", 255],
    [3, "m", 300],
    [0.01, "kg", 1],
    // Not exact when multiplied by 100 in floating point.
    [0.07, "kg", 7],
    [0.29, "l", 29],
    [1.1, "m", 110],
    [4.35, "kg", 435],
    [999_999.99, "kg", 99_999_999],
    [1_000_000, "kg", 100_000_000],
    [1, "pcs", 100],
    [1_000_000, "pcs", 100_000_000],
  ])("converts %d %s to %d", (quantity, unit, hundredths) => {
    expect(toHundredths(quantity, unit)).toBe(hundredths);
  });

  it.each<[number, Unit]>([
    [2.555, "kg"],
    [0.001, "l"],
    [0.075, "m"],
    [999_999.999, "kg"],
    [0.5, "pcs"],
    [1.01, "pcs"],
    [0, "kg"],
    [-0, "kg"],
    [-1, "kg"],
    [-0.07, "kg"],
    [-1, "pcs"],
    [1_000_000.01, "kg"],
    [1_000_001, "pcs"],
    [Number.NaN, "kg"],
    [Number.POSITIVE_INFINITY, "kg"],
    [Number.NEGATIVE_INFINITY, "pcs"],
  ])("refuses %d %s", (quantity, unit) => {
    expect(toHundredths(quantity, unit)).toBeNull();
  });
});

describe("fromHundredths", () => {
  it.each([
    [0, 0],
    [1, 0.01],
    [7, 0.07],
    [250, 2.5],
    [99_999_999, 999_999.99],
    [100_000_000, 1_000_000],
  ])("converts %d to %d", (hundredths, quantity) => {
    expect(fromHundredths(hundredths)).toBe(quantity);
  });

  it("returns every quantity up to 100 unchanged after conversion", () => {
    for (let n = 1; n <= 10_000; n++) {
      // The number that a client would send, parsed from its decimal text.
      const quantity = Number(
        `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`,
      );
      const hundredths = toHundredths(quantity, "kg");
      expect(hundredths).toBe(n);
      expect(fromHundredths(n)).toBe(quantity);
    }
  });
});
