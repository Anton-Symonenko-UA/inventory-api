# 02: Employees record Receipts and see the history

**What to build:** Any Employee records a Receipt of a Product. The Stock in the Product list grows, and the Product's history shows the Movement, who recorded it and when.

**Blocked by:** 01 (Admin creates Products and everyone lists them).

**Status:** ready-for-agent

Spec: `.scratch/inventory/spec.md` (Modules: Movements; Validation rules: Quantity, Note; Testing Decisions; Data model: Movements; Behaviour; API contract: `/receipts`, `/movements`). ADR-0003 and ADR-0004.

- [ ] Prefactor first: the parsing of an `:id` path parameter, now private to the Employees routes, is shared and not copied. The Employees endpoints behave as before.
- [ ] `POST /products/:id/receipts` with `{ quantity, note? }` answers `201` with the Movement, for an admin and for a worker.
- [ ] The author is the current Employee and the time comes from the server's clock, even when the body contains other values.
- [ ] `kg`, `l` and `m` accept up to two decimal places, 0.07 included; `pcs` accepts only whole numbers. Zero, a negative number, more than 1,000,000, a string, or too many decimal places answers `400`.
- [ ] The quantity rules and the conversion to and from hundredths are pure functions with their own direct tests, which cover the cases listed for the quantity seam in the spec. The HTTP tests only show that the rules are applied.
- [ ] A note is trimmed; a missing or empty note is returned as `null`; more than 500 characters answers `400`.
- [ ] `GET /products` shows Stock as the exact sum: Receipts of 0.1 and 0.2 give 0.3.
- [ ] `needsReorder` is `true` for Stock of 4.99 and 5, and `false` for 5.01.
- [ ] `GET /products/:id/movements` answers `200` with all Movements, newest first, also when two have the same time. A Product without Movements gives `[]`.
- [ ] An unknown Product, or an id that is not a plain positive integer, answers `404` on both endpoints. Both answer `401` without a token.
