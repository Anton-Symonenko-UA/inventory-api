# Spec: Employee authentication and roles

Status: ready-for-agent

## Problem Statement

The inventory API is open: anyone who can reach the server can call any endpoint. The shop needs every request to come from a known warehouse **Employee**, and it needs a way to say which Employees may manage other Employees. Today there are no accounts, no login and no roles, and nothing stops a new endpoint from being added without protection.

## Solution

Employees log in with a username and password and get a session token. They send the token as `Authorization: Bearer <token>` on every request. Without a valid token, only `GET /health` and `POST /auth/login` answer; everything else, including endpoints added later, answers `401`.

Each Employee has one role: `admin` or `worker`. The first Employee is created once from the command line and becomes `admin`. After that, an admin creates new Employees through the API; they start as `worker`. An admin can change any Employee's role between `admin` and `worker`, but the last admin cannot lose the role.

There is no self-registration.

## User Stories

1. As an Employee, I want to log in with my username and password, so that I can use the API.
2. As an Employee, I want to receive a token and its expiry time when I log in, so that my client knows when I must log in again.
3. As an Employee, I want my username to be matched without regard to case and surrounding spaces, so that `Alice` and `alice` both let me in.
4. As an Employee, I want my session to last one shift (12 hours by default), so that I log in once per shift.
5. As an Employee, I want to log out, so that my token stops working immediately on a shared device.
6. As an Employee, I want a request with an expired token to be refused, so that a forgotten device does not stay logged in forever.
7. As an Employee, I want to see my own id, username and role, so that my client can show who is logged in and what I may do.
8. As an Employee, I want a wrong password and an unknown username to give the same answer, so that nobody can find out which usernames exist.
9. As an Employee, I want login to take about the same time for an unknown username as for a wrong password, so that timing does not reveal which usernames exist.
10. As an Employee, I want a malformed login request to get a clear `400`, so that client bugs are easy to tell apart from wrong credentials.
11. As the shop owner, I want to create the first Employee from the command line on the server, so that the system can be set up without any open registration endpoint.
12. As the shop owner, I want the first Employee to become `admin` automatically, so that someone can manage the others.
13. As the shop owner, I want the command-line tool to refuse to run once any Employee exists, so that it cannot be used to add accounts outside the API's role checks.
14. As the shop owner, I want the command-line tool to ask for the password twice without showing it, so that it does not end up in shell history or on screen.
15. As the shop owner, I want the command-line tool to exit with an error when input is invalid, so that I notice the failure.
16. As an admin, I want to create a new Employee with a username and password, so that a new colleague can log in.
17. As an admin, I want every new Employee I create to start as `worker`, so that admin rights are granted only on purpose.
18. As an admin, I want a clear `409` when the username is already taken, so that I can pick another.
19. As an admin, I want a clear `400` when the username or password breaks the rules, so that I can fix the input.
20. As an admin, I want to list all Employees with their ids, usernames and roles, so that I can find whom to change.
21. As an admin, I want to promote a `worker` to `admin`, so that more than one person can manage Employees.
22. As an admin, I want to demote an `admin` to `worker`, so that I can take admin rights away.
23. As an admin, I want to demote myself when another admin exists, so that I can hand over the role.
24. As an admin, I want the system to refuse to demote the last admin with `409`, so that the shop never ends up with nobody able to manage roles.
25. As an admin, I want a role change to take effect on the Employee's next request, so that I do not have to wait for their session to expire.
26. As an admin, I want `404` when I change the role of an Employee who does not exist, so that I know the id is wrong.
27. As an admin, I want `400` when I send a role other than `admin` or `worker`, so that typos do not slip through.
28. As a worker, I want admin-only endpoints to answer `403`, so that I understand I am logged in but not allowed.
29. As a client developer, I want every non-public path, including unknown ones, to answer `401` without a valid token, so that the API does not reveal which routes exist.
30. As a client developer, I want a missing token, a malformed `Authorization` header, an unknown token and an expired token all to answer `401` with the same body, so that my client handles them in one place.
31. As a developer adding a new endpoint, I want it to require authentication without any extra code, so that I cannot forget to protect it.
32. As a developer adding an admin-only endpoint, I want to mark it with one explicit role guard, so that the rule is visible where the route is defined.
33. As an operator, I want to set the session lifetime with `SESSION_TTL_HOURS`, so that I can match it to the shop's shifts.
34. As an operator, I want an invalid `SESSION_TTL_HOURS` to stop the server at startup with a clear message, so that a typo does not silently change security behaviour.
35. As an operator, I want expired sessions to be removed from the database over time, so that the sessions table does not grow forever.
36. As an operator, I want the database to hold only hashes of passwords and tokens, so that a copy of the database file does not let anyone log in.

## Implementation Decisions

### Vocabulary

- **Employee**: a person who can log in. Table `employees`. The word "user" is avoided.
- **Role**: `admin` or `worker`. Every Employee has exactly one.
- **Session**: a login of one Employee, valid until it expires or the Employee logs out. Table `sessions`.
- `GLOSSARY.md` does not exist yet; these terms should be added to it, and an ADR should record the session decision (see Further Notes).

### Schema changes

- `employees`: id, username (unique, stored normalised), password hash, role (`admin` | `worker`), created-at.
- `sessions`: id, token hash (unique), employee id (foreign key to `employees`, cascade on delete), created-at, expires-at.
- Generated through Drizzle migrations. No SQLite-specific SQL (ADR-0001).

### Authentication mechanism

- Opaque server-side sessions, not JWT, so that logout revokes a token at once and no signing secret is needed.
- Token: 32 random bytes, base64url. Only its SHA-256 hash is stored.
- Transport: `Authorization: Bearer <token>` only. No cookies.
- Lifetime: fixed from login, no sliding renewal. Default 12 hours, set by `SESSION_TTL_HOURS` (a positive integer) in the config module and documented in `.env.example`.
- Expired sessions are refused. On each successful login, all expired sessions are deleted. There is no background job.
- The Employee's role is read from `employees` on every request, together with the session lookup. It is not copied into the session.

### Passwords

- Built-in `node:crypto` argon2 (`argon2id`), called asynchronously. No new dependency. `engines.node` rises to `>=24.7`.
- Parameters: memory 19456 KiB, 2 passes, parallelism 1, tag length 32, random 16-byte salt.
- Stored as a PHC string: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`, so parameters can change later without breaking old hashes.
- Hashes are compared in constant time.
- For an unknown username, login still verifies the password against a fixed dummy hash.

### Validation rules

- Username: trimmed, lower-cased, then 3 to 32 characters from `[a-z0-9._-]`.
- Password: 8 to 128 characters, no other rules.

### Modules

- **Password hashing**: `hash(password)` and `verify(password, hash)`. Hides argon2 parameters and the PHC format.
- **Employees**: create an Employee, bootstrap the first admin, find by username, list, change role. Owns the "first Employee is admin", "creation after bootstrap is worker" and "last admin cannot be demoted" rules. Bootstrap checks for existing Employees and inserts in one transaction.
- **Sessions**: start a session for an Employee, resolve a token to its Employee and role, end a session, purge expired ones. Takes the session lifetime and a clock.
- **Auth middleware**: mounted in the app after the public routes and before all others. It resolves the bearer token and attaches the current Employee to the request, or answers `401`. Unknown paths fall through to it, so they answer `401` when there is no valid token and `404` only to authenticated requests.
- **Role guard**: `requireRole("admin")`, applied explicitly to admin-only routes. Answers `403`.
- **CLI**: an npm script, `employee:create`, taking the username as an argument and prompting twice for the password with no echo. It calls the bootstrap function. It exits with code 1 when Employees already exist, the input is invalid or the passwords differ.
- **App factory**: `AppDependencies` gains `sessionTtlMs` and a clock `now: () => Date`. The server entry point passes the config value and the real clock.

### API contract

All error bodies have the shape `{ "error": "<message>" }`.

| Method and path             | Access                  | Request                         | Success                                       | Errors                                                                                |
| --------------------------- | ----------------------- | ------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /health`               | public                  |                                 | unchanged                                     | unchanged                                                                             |
| `POST /auth/login`          | public                  | `{ username, password }`        | `200 { token, expiresAt }` (ISO 8601)         | `400` malformed body; `401 Invalid credentials`                                       |
| `POST /auth/logout`         | any Employee            |                                 | `204`, the current session is deleted         | `401`                                                                                 |
| `GET /auth/me`              | any Employee            |                                 | `200 { id, username, role }`                  | `401`                                                                                 |
| `GET /employees`            | admin                   |                                 | `200 [{ id, username, role }]`, no pagination | `401`, `403`                                                                          |
| `POST /employees`           | admin                   | `{ username, password }`        | `201 { id, username, role: "worker" }`        | `400` invalid input; `401`; `403`; `409` username taken                               |
| `PATCH /employees/:id/role` | admin                   | `{ role: "admin" \| "worker" }` | `200 { id, username, role }`                  | `400` invalid role; `401`; `403`; `404` unknown id; `409` would remove the last admin |
| any other path              | any Employee by default |                                 | as the route defines                          | `401` without a valid token                                                           |

`401` always has the body `{ "error": "Unauthorized" }` for a missing token, a malformed header, an unknown token or an expired token, except on login, which answers `Invalid credentials`. `403` has the body `{ "error": "Forbidden" }`.

## Testing Decisions

### What makes a good test

- Test external behaviour through the seams below: HTTP status codes and bodies, config results, and what the bootstrap function returns.
- Do not test internals: no assertions on hash strings, table rows or private helpers.
- Tests do not write to tables directly. They create Employees through the bootstrap function and `POST /employees`, and log in through `POST /auth/login`.
- Each test builds its own app on a fresh in-memory database, as the existing helper does.

### Seams

1. **HTTP: `createApp(deps)` with supertest.** This seam already exists. It covers login, logout, `/auth/me`, `/employees`, roles, the `401`/`403`/`409` cases and protection by default. `AppDependencies` gains `sessionTtlMs` and a clock `now`. An expiry test moves the clock past the lifetime instead of waiting or editing the database. A protection-by-default test registers a throwaway route after the middleware, or calls an unknown path, and expects `401`.
2. **Config: `loadConfig(env)`.** This seam already exists. It covers `SESSION_TTL_HOURS`: default 12, valid values, and rejection of zero, negative, non-integer and empty values.
3. **First-admin bootstrap function (new).** The CLI calls this function with `db`, username and password. It returns the created Employee or a "Employees already exist" error. Tests call it, then log in through the HTTP seam to check the role. The interactive password prompt is a thin wrapper and is not tested.

### Test helpers

The test helper gains `loginAsAdmin` and `loginAsWorker`. They create Employees through seam 3 and `POST /employees`, log in through `POST /auth/login` and return the token.

### Prior art

- `tests/health.test.ts`: supertest against `createApp` on an in-memory database.
- `tests/config.test.ts`: `loadConfig` with an explicit env object.
- `tests/helpers.ts`: `createTestApp`, which this feature extends.

## Out of Scope

- Self-registration through the API.
- Deactivating or deleting Employees.
- Changing or resetting passwords.
- Rate limiting and lockout after failed logins.
- "Log out from all devices".
- Sliding session renewal.
- Cookie-based sessions, CORS and CSRF.
- Pagination of `GET /employees`.
- Roles other than `admin` and `worker`, and finer permissions.
- Authorization rules for future inventory endpoints beyond the default "any authenticated Employee".

## Further Notes

- Write ADR-0002 for opaque server-side sessions instead of JWT, bearer transport, fixed TTL, protection by default with `401` for unknown paths, and no rate limiting as a known gap. It should also record the built-in argon2 and its risk below.
- Risk: I confirmed that `node:crypto` argon2 exists from Node 24.7.0. On Node 24.15 it runs without an `ExperimentalWarning`. I did not confirm its stability level in the Node docs. Check it before implementation. If it is still experimental, switch to the `argon2` npm package behind the same password-hashing interface.
- Add **Employee**, **Role** and **Session** to a new `GLOSSARY.md`.
- One process writes to the database (ADR-0001), so the bootstrap transaction and the last-admin check need no extra locking beyond a transaction.
