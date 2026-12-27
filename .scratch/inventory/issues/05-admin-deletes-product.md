# 05: Admin deletes a Product

**What to build:** An admin deletes a Product that has no Stock. It leaves the Product list and accepts no more Movements, but Employees can still find it among deleted Products and see its history. Its SKU is free again.

**Blocked by:** 03 (Employees record Issues), 04 (Admin edits a Product).

**Status:** ready-for-agent

Spec: `.scratch/inventory/spec.md` (Data model: Products; Behaviour; API contract: `DELETE /products/:id`, `GET /products?deleted=true`). ADR-0003.

- [ ] `DELETE /products/:id` (admin) answers `204` when Stock is 0, with or without Movements.
- [ ] A Product with Stock answers `409` and is not deleted. The check and the write run in one transaction.
- [ ] A deleted Product is not in `GET /products` or `GET /products?deleted=false`.
- [ ] `GET /products?deleted=true` answers `200` with only deleted Products, for both roles, with `needsReorder: false`. Any other value of `deleted` answers `400`.
- [ ] `GET /products/:id/movements` still answers `200` with the full history of a deleted Product.
- [ ] `PATCH`, `DELETE`, `/receipts` and `/issues` answer `404` for a deleted Product.
- [ ] A new Product can take the SKU of a deleted one. It has its own id, Stock 0 and an empty history. SKUs of Products that are not deleted stay unique.
- [ ] An unknown Product answers `404`. The endpoint answers `401` without a token and `403` for a worker.
