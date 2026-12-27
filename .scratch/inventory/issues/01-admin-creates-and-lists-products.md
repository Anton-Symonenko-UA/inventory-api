# 01: Admin creates Products and everyone lists them

**What to build:** An admin creates a Product with a name, SKU and unit of measure. Every Employee can list all Products. A new Product has Stock 0 and is marked for reorder.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

Spec: `.scratch/inventory/spec.md` (Validation rules; Data model: Products; API contract: `GET /products`, `POST /products`).

- [ ] `POST /products` (admin) with valid input answers `201 { id, sku, name, unit, stock: 0, needsReorder: true }`.
- [ ] The name and SKU are trimmed, and the SKU is upper-cased, Cyrillic letters included.
- [ ] A missing or invalid name, SKU or unit answers `400`.
- [ ] A SKU that is already taken, after normalisation, answers `409`. Two Products may have the same name.
- [ ] `GET /products` answers `200` with every Product, ordered by SKU, for an admin and for a worker.
- [ ] `POST /products` answers `403` for a worker. Both endpoints answer `401` without a token.
