# Stock is computed from immutable Movements

A Product's Stock is the sum of its Receipts minus the sum of its Issues, computed on every read; no column stores it. Movements are never changed or deleted, and an opposite Movement corrects a mistake. The history therefore always explains the Stock, and the two cannot disagree.

## Considered Options

- **A stored Stock column updated with every Movement**: faster reads, but a bug can make it differ from the history. Not worth it at the scale of one shop.
- **Editable Movements**: easier to correct a typo, but the history would no longer show what was recorded and by whom, and an edit could make past Stock negative.

## Consequences

- The Stock check and the insert of an Issue run in one transaction, so that two Issues at once cannot take the same goods.
- The server sets the time of a Movement. Backdating is not possible.
- Deleting a Product only marks it as deleted, because its Movements must stay.
- Every read of Stock sums Movements, so they are indexed by Product. If this becomes too slow, a stored value can be added later and filled from the Movements.
