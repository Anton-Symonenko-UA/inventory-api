# 03: Login, current Employee, and protection by default

**What to build:** An Employee logs in with username and password and gets a token. With the token in `Authorization: Bearer`, `GET /auth/me` shows who they are. Without a valid token, only `GET /health` and `POST /auth/login` answer; every other path, unknown ones included, answers `401`. Any endpoint added later is protected without extra code.

**Blocked by:** 02 (Bootstrap the first admin from the command line).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (sections Authentication mechanism, Modules: Sessions, Auth middleware, App factory; API contract; Testing seam 1).

- [ ] `sessions` table exists through a Drizzle migration: id, unique token hash, employee id (foreign key, cascade on delete), created-at, expires-at.
- [ ] `AppDependencies` gains `sessionTtlMs` and a clock `now: () => Date`. The server passes 12 hours and the real clock. `SESSION_TTL_HOURS` comes in 04.
- [ ] `POST /auth/login` with valid credentials answers `200 { token, expiresAt }`. The token is 32 random bytes in base64url; only its SHA-256 hash is stored. `expiresAt` is ISO 8601 and equals login time plus the lifetime.
- [ ] Username at login is trimmed and lower-cased before lookup.
- [ ] A wrong password and an unknown username both answer `401 { error: "Invalid credentials" }`. An unknown username still runs a password verification against a fixed dummy hash.
- [ ] A malformed login body answers `400`.
- [ ] `GET /auth/me` with a valid token answers `200 { id, username, role }`. The role is read from `employees` on every request.
- [ ] A global auth middleware sits after the public routes and before all others. A missing token, a malformed header and an unknown token answer `401 { error: "Unauthorized" }`. An unknown path answers `401` without a token and `404` with a valid one.
- [ ] A test registers a throwaway route after the middleware, or calls an unknown path, and expects `401` without a token.
- [ ] `GET /health` still answers without a token, and its existing tests pass unchanged.
- [ ] The test helper gains `loginAsAdmin`, which creates the admin through the bootstrap function and logs in through `POST /auth/login`.
