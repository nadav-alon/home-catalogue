# 0001. An Item is two documents, a core `items` doc and a `catalogueItems` doc

## Context

An Item is a platform Core entity (see **Item** in `CONTEXT.md`), shared with the other apps on the
data platform ([nadav-alon/data-platform](https://github.com/nadav-alon/data-platform)). What this
app adds to it (Category, Necessity, Shop override, Tags, Aisle) is the Catalogue's own.

## Decision

Each Item is stored as two documents keyed by the same generated id:

- a core `items` document, validated by `core.itemSchema`: name, brand note, State, Barcodes,
  `deletedAt`; its State history is a subcollection under it;
- a `catalogueItems` document, validated by `catalogue.catalogueItemSchema`: Category, Necessity,
  Shop override, Tags, Aisle, `deletedAt`.

`ItemRecord` joins the two. Every write that touches both goes through one batch: creating an Item,
editing it, and soft-deleting or restoring it (with the one exception below).

## Consequences

- Reading an Item subscribes to both collections. An Item missing either half, or whose document
  fails its schema, is left out of the list rather than shown incomplete, and so is an Item
  soft-deleted on either document.
- A State change writes only the core document and appends to its State history, in one batch.
  No State history entry is written for a new Item's starting State.
- Creating or editing an Item also moves the `referenceCount` of its Category and Shop override in
  the same batch, see [0002](0002-client-maintained-reference-count.md).
- The platform refuses an edit that moves an Item between two Categories sharing a default Shop
  while also setting or clearing the override to that Shop as one write, so it is written as two
  batches, the Category move first.
