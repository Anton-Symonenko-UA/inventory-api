# 06: Admin creates Employees and lists them

**What to build:** An admin creates a new Employee with a username and password through the API; the new Employee starts as `worker` and can log in. An admin lists all Employees. A worker who calls these endpoints gets `403`.

**Blocked by:** 03 (Login, current Employee, and protection by default).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (sections Validation rules, Modules: Employees, Role guard; API contract: `/employees`).

- [ ] A role guard `requireRole("admin")` exists and is applied explicitly to admin-only routes. A logged-in non-admin gets `403 { error: "Forbidden" }`.
- [ ] `POST /employees` (admin) with valid input answers `201 { id, username, role: "worker" }`. The new Employee can log in.
- [ ] The username and password rules from 02 apply; invalid input answers `400`.
- [ ] A username that is already taken, after normalisation, answers `409`.
- [ ] `GET /employees` (admin) answers `200 [{ id, username, role }]` with every Employee, no pagination. No password hashes in the response.
- [ ] Both endpoints answer `401` without a token and `403` for a worker.
- [ ] The test helper gains `loginAsWorker`, which creates a worker through `POST /employees` as admin and logs in through `POST /auth/login`.
