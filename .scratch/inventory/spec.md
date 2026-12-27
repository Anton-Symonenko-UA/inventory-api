# Inventory: Products, Movements and Stock

Status: ready-for-agent

## Problem Statement

The shop's API knows who works in the warehouse, but not what is in it. Employees cannot see which Products the shop keeps, how much of each is left, or what must be reordered. When a quantity looks wrong, nobody can find out which goods came in or went out, when, and who recorded it.

## Solution

Admins keep the list of Products. Every Employee records Receipts when goods arrive and Issues when goods leave, for any reason. The API computes the Stock of each Product from these Movements, marks Low Stock, and shows the full history of each Product with the Employee who recorded each Movement. It refuses an Issue that is larger than the Stock, so Stock is never negative. Movements are permanent: an opposite Movement corrects a mistake.

## User Stories

### Managing Products

1. As an admin, I want to create a Product with a name, SKU and unit of measure, so that Employees can record its Movements.
2. As an admin, I want to choose the unit of measure from a fixed list, so that the same unit is not written in several ways.
3. As an admin, I want a SKU that is already taken to be refused, so that one code always means one Product.
4. As an admin, I want SKUs to be matched without regard to case or outer spaces, so that `ab-1` and `AB-1` do not become two Products.
5. As an admin, I want to use Cyrillic letters in a SKU, so that I can keep the codes that the shop already has.
6. As an admin, I want two Products to be allowed the same name, so that similar goods can differ by SKU alone.
7. As an admin, I want a clear message when a name, SKU or unit is invalid, so that I can correct it.
8. As an admin, I want to correct a Product's name or SKU at any time, so that a typo does not stay forever.
9. As an admin, I want to change only the fields that I send, so that I do not overwrite the others.
10. As an admin, I want to change the unit of measure before the first Movement, so that I can correct a mistake.
11. As an admin, I want a unit change to be refused after the first Movement, so that recorded quantities keep their meaning.
12. As an admin, I want to delete a Product that has no Stock, so that the list shows only what the shop keeps.
13. As an admin, I want deletion to be refused while there is Stock, so that goods do not disappear from the records.
14. As an admin, I want to give the SKU of a deleted Product to a new one, so that codes can be used again.
15. As the shop owner, I want workers to be unable to create, change or delete Products, so that only admins control the list.

### Recording Movements

16. As an Employee, I want to record a Receipt, so that the Stock includes goods that arrived.
17. As an Employee, I want to record the initial quantity of a new Product as a Receipt, so that the history explains the Stock from the start.
18. As an Employee, I want to record an Issue for any reason, so that the Stock excludes goods that were sold, damaged or lost.
19. As an Employee, I want to issue exactly the whole Stock, so that I can record that the last goods left.
20. As an Employee, I want an Issue larger than the Stock to be refused with the current Stock in the message, so that I can see what is wrong.
21. As an Employee, I want two Issues at the same moment not to take the same goods, so that Stock is never negative.
22. As an Employee, I want to enter quantities such as 2.5 kg, so that I can record weighed goods.
23. As an Employee, I want a fraction of a piece to be refused, so that a typo does not become half a piece.
24. As an Employee, I want a quantity with too many decimal places to be refused and not rounded, so that the record is what I entered.
25. As an Employee, I want to add a note to a Movement, so that others know the reason for it.
26. As an Employee, I want to correct a mistake with an opposite Movement, so that the Stock is right again and the history stays complete.
27. As an Employee, I want a Movement of a deleted Product to be refused, so that I do not record goods against the wrong Product.
28. As the shop owner, I want nobody to change or delete a Movement, so that the history can be trusted.
29. As the shop owner, I want the API to set the author and time of a Movement itself, so that nobody can record it under another name or date.

### Viewing Stock and history

30. As an Employee, I want to see the Stock of all Products in one list, including those with none, so that I know what is in the warehouse.
31. As an Employee, I want the list ordered by SKU, so that I can find a Product in it.
32. As an Employee, I want Stock to be exact after many fractional Movements, so that it matches the real quantity.
33. As an Employee, I want Low Stock to be marked, so that I know what to reorder.
34. As an Employee, I want to see all Movements of a Product, newest first, so that I can explain its Stock.
35. As an Employee, I want to see who recorded each Movement and when, so that I know whom to ask.
36. As an Employee, I want to list deleted Products, so that I can find one that is no longer in the main list.
37. As an Employee, I want to see the history of a deleted Product, so that past Movements can still be checked.
38. As the shop owner, I want only logged-in Employees to see Products, Stock and history, so that outsiders cannot.

## Implementation Decisions

### Modules

- **Products** (new): creates, lists, changes and deletes Products. It owns the name, SKU and unit rules and the reorder threshold.
- **Movements** (new): records Receipts and Issues, returns the history of a Product, and computes Stock. It owns the quantity and note rules and the conversion to and from hundredths, so no other module sees hundredths. The quantity rules and the conversion are pure functions, without database or HTTP, so that they can be tested directly.
- **Routes** (new): one router for the endpoints below, mounted after authentication. Session protection therefore applies without extra code (ADR-0002), and admin-only endpoints use the existing role guard. The router receives the app's injected clock.
- **Database schema** (changed): two new tables, added through generated migrations.
- Employees, Sessions and authentication keep their behaviour. No new dependency is needed.

### Validation rules

- **Name**: required, trimmed, 1 to 200 characters. Names may repeat.
- **SKU**: required, trimmed, upper-cased and converted to Unicode NFC before it is stored and compared, 1 to 64 characters, no whitespace inside. Cyrillic letters are allowed. Unique among Products that are not deleted.
- **Unit of measure**: one of `pcs`, `kg`, `l`, `m`.
- **Quantity**: a JSON number greater than 0 and at most 1,000,000. At most two decimal places for `kg`, `l` and `m`; whole numbers only for `pcs`. An invalid quantity is refused, never rounded. The check must accept every valid two-decimal number, although some of them, such as 0.07, are not exact when multiplied by 100 in floating point.
- **Note**: optional, trimmed, at most 500 characters. A missing or empty note is stored and returned as `null`.
- Lengths count characters (code points), as for passwords.

### Data model

- **Products**: name, SKU, unit of measure, time of creation, and an optional time of deletion. The unique index on the SKU covers only Products that are not deleted.
- **Movements**: the Product, the type (`receipt` or `issue`), the quantity as a positive integer number of hundredths (ADR-0004), the note, the Employee who recorded it, and the time. Indexed by Product. Neither foreign key cascades on deletion.
- Nothing stores Stock (ADR-0003).

### Behaviour

- Stock is Receipts minus Issues. It is summed as integers and converted to a plain number only in the response.
- The Stock check and the insert of an Issue run in one transaction. So do the checks and the write when a Product's unit changes or a Product is deleted.
- The author is the current Employee from the Session, and the time comes from the server's clock. Values for either in the request body are ignored.
- `needsReorder` is `true` when Stock is 5 or less. The threshold is one constant for all Products and units. A new Product is therefore marked at once. A deleted Product is never marked.
- Domain functions return result objects with an error code and a message, as the Employees module does; routes map them to statuses.

### API contract

A Product is `{ id, sku, name, unit, stock, needsReorder }`. A Movement is `{ id, type, quantity, note, createdAt, employee: { id, username } }`, with `createdAt` as an ISO 8601 string.

| Request                                                  | Role  | Success                                            |
| -------------------------------------------------------- | ----- | -------------------------------------------------- |
| `GET /products`                                          | any   | `200`, array of Products, ordered by SKU           |
| `GET /products?deleted=true`                             | any   | `200`, only deleted Products, same shape and order |
| `POST /products` with `{ name, sku, unit }`              | admin | `201`, the Product                                 |
| `PATCH /products/:id` with any of `{ name, sku, unit }`  | admin | `200`, the Product                                 |
| `DELETE /products/:id`                                   | admin | `204`                                              |
| `POST /products/:id/receipts` with `{ quantity, note? }` | any   | `201`, the Movement                                |
| `POST /products/:id/issues` with `{ quantity, note? }`   | any   | `201`, the Movement                                |
| `GET /products/:id/movements`                            | any   | `200`, array of Movements, newest first            |

Errors have the body `{ error: string }`:

- `400`: invalid input, a `PATCH` body with none of the three fields, or a `deleted` value other than `true` or `false`.
- `401`: no valid Session.
- `403`: a worker calls an admin-only endpoint.
- `404`: the Product does not exist, or it is deleted. The history of a deleted Product still answers `200`.
- `409`: the SKU is taken; an Issue exceeds the Stock (the message names the current Stock); a Product with Stock is deleted; the unit is changed after the first Movement. Sending the current unit again is not a change.

Products are ordered by SKU in the Ukrainian alphabet (the `uk` locale), not by character code: `Г`, `Ґ`, `Д` and `И`, `І`, `Ї`, `Й`. Cyrillic letters come before Latin ones. Digits are compared one by one, so `A-10` comes before `A-2`.

## Testing Decisions

- **Seams**: two.
  1. **The HTTP API of the app** (existing, the main one), built on a fresh, migrated in-memory database. It covers all behaviour in the API contract.
  2. **The quantity rules** (new): the pure functions of the Movements module that check a quantity for a unit of measure and convert it to hundredths, and that convert hundredths back to a plain number. Only these functions are tested directly; everything else goes through the HTTP API.
- **What makes a good test**: it checks results, not how they are reached. At the HTTP seam, it sends requests and checks the status, the body, and what later requests show; it does not read tables. At the quantity seam, it checks the output or refusal for a given quantity and unit.
- **What is tested at the HTTP seam**: every endpoint in the API contract, for an admin, a worker and a request without a token, with every error status listed for it. For quantities, a few cases are enough to show that the rules are applied and answer `400`.
- **What is tested at the quantity seam**: the full set of cases. Valid numbers that are inexact when multiplied by 100, such as 0.07; too many decimal places, such as 2.555; fractions for `pcs`; zero, negative numbers, the maximum and just above it; values that are not finite numbers; and conversion to hundredths and back without change.
- **Prior art**: the employees API tests for the HTTP seam, with the test helpers that build the app and log in an admin and a worker; the config tests for direct tests of functions. The injected clock gives Movements fixed times, as in the Session tests.
- **Cases that need explicit tests at the HTTP seam**: an Issue of exactly the whole Stock, and one that is 0.01 larger; sums that floating point gets wrong, such as 0.1 + 0.2; Stock of 5, 4.99 and 5.01; two Movements with the same time; a new Product with the SKU of a deleted one.
- **Not covered at either seam**: truly simultaneous Issues. One process handles each check and insert in one synchronous transaction (ADR-0001), so a test through HTTP cannot interleave them. Review must confirm the transaction.

## Out of Scope

- Documents with several lines, suppliers and prices.
- Backdated Movements, and changing or deleting a Movement.
- A fixed list of reasons for Issues.
- Search, filters and pagination, except `deleted=true`.
- Restoring a deleted Product.
- Conversion between units.
- A reorder threshold per Product, notifications, and automatic orders.

## Further Notes

- Known limitation: a request that a client repeats after a network failure is recorded twice. The history shows the duplicate, and an opposite Movement corrects it.
- Relevant decisions: ADR-0001, ADR-0003, ADR-0004.
