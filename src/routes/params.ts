/**
 * Returns the id in a path parameter, or 0, which no row has, when it is not a
 * plain positive integer. Number() alone would read "1.0" or "0x1" as 1.
 */
export function parseId(param: unknown): number {
  return typeof param === "string" && /^[1-9]\d*$/.test(param)
    ? Number(param)
    : 0;
}
