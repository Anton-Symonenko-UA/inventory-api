# 02: Bootstrap the first admin from the command line

**What to build:** The shop owner runs a command on the server with a username, types a password twice without it showing, and gets the first Employee with the role `admin`. Once any Employee exists, the command refuses to run. Nobody can log in yet; that comes in 03.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (sections Passwords, Validation rules, Modules: Password hashing, Employees, CLI; Testing seam 3).

- [ ] Before writing code: check the stability level of `crypto.argon2` in the Node 24 docs. If it is experimental, use the `argon2` npm package behind the same password-hashing interface, and say so in the report.
- [ ] `employees` table exists through a Drizzle migration: id, unique normalised username, password hash, role (`admin` | `worker`), created-at. No SQLite-specific SQL (ADR-0001).
- [ ] Password hashing uses argon2id with the spec's parameters, async calls, a PHC-format string and constant-time comparison. `engines.node` is `>=24.7` if the built-in API is used.
- [ ] The bootstrap function takes the database, a username and a password. When there are no Employees, it creates one with role `admin` and returns it. When any Employee exists, it returns an "Employees already exist" error and creates nothing. The check and the insert run in one transaction.
- [ ] Username is trimmed and lower-cased, then must be 3 to 32 characters from `[a-z0-9._-]`. Password must be 8 to 128 characters. Invalid input returns a validation error.
- [ ] An npm script `employee:create` takes the username as an argument, prompts for the password twice with no echo, and calls the bootstrap function. It exits with code 1 when Employees already exist, input is invalid or the two passwords differ.
- [ ] Tests through the bootstrap function (seam 3): first call creates an `admin`; second call fails; invalid username and password fail. Tests do not assert on hash strings or table rows.
- [ ] The interactive prompt has no automated test; the report says how to check it by hand.
