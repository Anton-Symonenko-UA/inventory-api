# 05: Logout

**What to build:** An Employee logs out, and their token stops working at once. Other sessions of the same Employee keep working.

**Blocked by:** 03 (Login, current Employee, and protection by default).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (API contract: `POST /auth/logout`).

- [ ] `POST /auth/logout` with a valid token deletes that session and answers `204` with no body.
- [ ] After logout, the same token answers `401` on `GET /auth/me`.
- [ ] Another session of the same Employee still works after logout.
- [ ] `POST /auth/logout` without a valid token answers `401`.
