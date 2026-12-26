# SQLite in a single file as the database

The API serves one small shop from one server, so we store data in a single SQLite file (via Drizzle ORM and `better-sqlite3`) instead of running a PostgreSQL server. This needs no separate database process, no Docker and no extra setup on the machine.

## Considered Options

- **PostgreSQL**: better for many concurrent writers and several app instances, but needs a database server to install and run. Not worth it at this scale.

## Consequences

- Only one process writes to the database at a time. Do not run several app instances against the same file.
- Backup is a copy of the database file.
- If the shop outgrows this, Drizzle lets us move to PostgreSQL by switching the dialect and driver and regenerating migrations; SQLite-specific SQL in the code makes that move harder, so avoid it.
