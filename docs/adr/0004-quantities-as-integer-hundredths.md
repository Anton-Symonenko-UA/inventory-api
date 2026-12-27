# Quantities are stored as integer hundredths

A quantity has at most two decimal places (2.5 kg is valid, 2.555 kg is not), and the database stores it as an integer number of hundredths: 2.5 is stored as 250. Stock is a sum of many Movements (ADR-0003), and integers add up exactly, while floating-point numbers would collect rounding errors and could wrongly refuse an Issue of the whole Stock. The API still sends and receives plain numbers such as `2.5`.

## Considered Options

- **`REAL` column**: no conversion, but sums are not exact.
- **Whole numbers only, with smaller units such as grams**: no conversion, but staff would have to enter 2.5 kg as 2500 g.

## Consequences

- The API rejects a quantity with more than two decimal places and does not round it, so the recorded number is always the one that was entered.
- Products counted in pieces accept only whole quantities, although they are stored in hundredths too.
- More precision later needs a migration of every stored quantity.
