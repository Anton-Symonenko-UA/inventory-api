# 07: Admin changes an Employee's role

**What to build:** An admin promotes a worker to admin or demotes an admin to worker. The change takes effect on the Employee's next request. The last admin cannot lose the role.

**Blocked by:** 06 (Admin creates Employees and lists them).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (Modules: Employees; API contract: `PATCH /employees/:id/role`).

- [ ] `PATCH /employees/:id/role` (admin) with `{ role: "admin" | "worker" }` answers `200 { id, username, role }`.
- [ ] A role other than `admin` or `worker`, or a malformed body, answers `400`.
- [ ] An unknown id answers `404`.
- [ ] Demoting the last admin, including self-demotion, answers `409` and changes nothing.
- [ ] An admin can demote themselves when another admin exists.
- [ ] After a promotion, the promoted Employee's existing token gets `200` on an admin-only endpoint without logging in again. After a demotion, their existing token gets `403`.
- [ ] The endpoint answers `401` without a token and `403` for a worker.
