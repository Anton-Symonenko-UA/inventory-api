# 04: Admin edits a Product

**What to build:** An admin corrects a Product's name or SKU at any time, and its unit of measure until the first Movement.

**Blocked by:** 02 (Employees record Receipts and see the history).

**Status:** ready-for-agent

Spec: `.scratch/inventory/spec.md` (Validation rules; Behaviour; API contract: `PATCH /products/:id`).

- [ ] `PATCH /products/:id` (admin) with any of `{ name, sku, unit }` answers `200` with the Product. Fields that are not sent do not change.
- [ ] The validation rules from 01 apply. Invalid input, or a body with none of the three fields, answers `400`.
- [ ] A SKU that another Product has answers `409`. Sending the Product's own SKU is accepted.
- [ ] A different unit answers `409` after the first Movement, and nothing changes, including other fields in the same request. Sending the current unit is accepted.
- [ ] An unknown Product answers `404`.
- [ ] The endpoint answers `401` without a token and `403` for a worker.
