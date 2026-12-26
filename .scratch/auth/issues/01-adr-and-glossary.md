# 01: ADR for sessions and glossary for Employee, Role, Session

**What to build:** Record the authentication decisions from the spec so that later tickets and agents read them from the domain docs. Add ADR-0002 and a new root glossary. No code changes.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md`.

- [ ] ADR-0002 follows the shape of ADR-0001 and records: opaque server-side sessions instead of JWT, and why; bearer token in the `Authorization` header, no cookies; fixed session lifetime from login, set by `SESSION_TTL_HOURS`, default 12 hours; protection by default, with `401` for every non-public path, unknown ones included; no rate limiting or lockout, as a known gap.
- [ ] ADR-0002 records the choice of built-in `node:crypto` argon2 over a package, and the risk that its stability level is not confirmed, with the fallback to the `argon2` npm package behind the same interface.
- [ ] `GLOSSARY.md` exists at the repo root and defines **Employee**, **Role** (`admin`, `worker`) and **Session**, and notes that "user" is avoided.
- [ ] Prettier check passes.
