# 04: Session lifetime and cleanup of expired sessions

**What to build:** The operator sets the session lifetime with `SESSION_TTL_HOURS`. A token stops working when its session expires. Expired sessions are removed from the database at each successful login.

**Blocked by:** 03 (Login, current Employee, and protection by default).

**Status:** ready-for-agent

Spec: `.scratch/auth/spec.md` (section Authentication mechanism; Testing seams 1 and 2).

- [ ] The config module reads `SESSION_TTL_HOURS`: default 12; must be a positive integer. Zero, negative, non-integer and empty values throw a config error, and the server stops at startup with a clear message.
- [ ] `.env.example` documents `SESSION_TTL_HOURS` with a comment, like the other variables.
- [ ] The server passes the configured lifetime to the app.
- [ ] A request with an expired token answers `401 { error: "Unauthorized" }`. The test moves the injected clock past the lifetime; it does not wait or edit the database.
- [ ] A token just before expiry still works.
- [ ] Each successful login deletes all expired sessions. No background job.
- [ ] Config tests (seam 2) cover the default, a valid value and each invalid case.
