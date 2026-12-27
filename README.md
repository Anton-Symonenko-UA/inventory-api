# Inventory API

The API that one shop's warehouse staff use to manage its inventory.

## Why there is no public registration

This is deliberate: the API is internal to the warehouse, so only known Employees may have access.

- The first admin is created once from the command line, after `npm run db:migrate`:

  ```bash
  npm run employee:create -- <username>
  ```

- An admin adds every other Employee through `POST /employees`.
- Without authentication, only `GET /health` and `POST /auth/login` are available. Every other path answers `401`.

The decision is recorded in the [authentication spec](.scratch/auth/spec.md).
