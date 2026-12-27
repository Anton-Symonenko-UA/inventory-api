# 03: Employees record Issues

**What to build:** Any Employee records an Issue of a Product. The Stock falls, and the history shows the Issue. An Issue larger than the Stock is refused, so Stock is never negative.

**Blocked by:** 02 (Employees record Receipts and see the history).

**Status:** ready-for-agent

Spec: `.scratch/inventory/spec.md` (Behaviour; API contract: `/issues`). ADR-0003.

- [ ] `POST /products/:id/issues` with `{ quantity, note? }` answers `201` with the Movement, for an admin and for a worker.
- [ ] The quantity and note rules from 02 apply; invalid input answers `400`.
- [ ] An Issue of exactly the whole Stock is accepted and leaves Stock 0, also after Receipts of 0.1 and 0.2.
- [ ] An Issue larger than the Stock, even by 0.01, answers `409` with the current Stock in the message, and records nothing.
- [ ] The Stock check and the insert run in one transaction.
- [ ] `needsReorder` becomes `true` when an Issue brings Stock down to 5.
- [ ] The history shows Receipts and Issues together, newest first.
- [ ] An unknown Product answers `404`. The endpoint answers `401` without a token.
