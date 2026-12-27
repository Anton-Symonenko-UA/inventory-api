## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

Do not read the spec of a finished feature (`Status: done` in `.scratch/<feature>/spec.md`) unless I ask. Check the status with `grep -m1 '^Status:' .scratch/<feature>/spec.md` before you open a spec. For how a finished feature works, read the code, `GLOSSARY.md` and `docs/adr/`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `/implement`, a ticket waits for my review. It becomes done only when I say its review passed. Then, in order:

1. Commit every uncommitted change of the ticket.
2. Close the ticket:
   - Local markdown: set `Status: done` in the ticket file, commit that change, then push the commits.
   - GitHub Issues: push the commits, then close the issue.

Commit messages: English, Conventional Commits. Every ticket commit names its ticket:

- Local markdown: the ticket file's number and slug as the scope, e.g. `feat(01-register): add registration endpoint`.
- GitHub Issues: the issue number in a `Refs #<n>` footer.
