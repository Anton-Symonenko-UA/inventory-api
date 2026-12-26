# Opaque server-side sessions with bearer tokens

Employees authenticate with an opaque random token that maps to a row in a `sessions` table, not with a JWT. The server already has a database (ADR-0001) and runs as one process, so a lookup per request is cheap; in return, logout revokes a token at once, and there is no signing secret to generate, store or rotate. The database stores only a hash of each token.

## Decisions

- **Transport**: the client sends `Authorization: Bearer <token>`. There are no cookies, so there is no CSRF surface and no cookie configuration.
- **Lifetime**: fixed from login, with no sliding renewal. It is set by `SESSION_TTL_HOURS` and defaults to 12 hours, one shift.
- **Protection by default**: every path except the public ones (`GET /health`, `POST /auth/login`) needs a valid session. Unknown paths answer `401` without a valid token and `404` only to an authenticated Employee, so the API does not reveal which routes exist. A new endpoint is protected without extra code; admin-only endpoints add an explicit role guard.
- **Password hashing**: the built-in `node:crypto` argon2 (`argon2id`), not an npm package. This adds no dependency, and needs Node `>=24.7`.

## Considered Options

- **JWT**: no lookup per request, but logout cannot revoke a token before it expires without a deny-list, which brings back the server-side state, and it needs a signing secret.
- **Cookie sessions**: need CSRF protection, which bearer tokens avoid. Cookies, CORS and CSRF are out of scope for now.
- **`argon2` npm package**: proven and stable, but a native dependency.

## Consequences

- **Known gap: no rate limiting or lockout.** Nothing slows down password guessing against `POST /auth/login`. Argon2 makes each guess expensive, but this is not a substitute.
- **Risk: stability of `node:crypto` argon2 is not confirmed.** It exists from Node 24.7.0 and runs on Node 24.15 without an `ExperimentalWarning`, but its stability level in the Node docs has not been checked. If it is still experimental, switch to the `argon2` npm package behind the same password-hashing interface (`hash`, `verify`). Hashes are stored as PHC strings with their parameters, so the hashing parameters can change later without breaking old hashes.
- A role change takes effect on the Employee's next request, because the role is read with every session lookup and is not stored in the session.
