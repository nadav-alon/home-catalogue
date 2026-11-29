# 0002. The client maintains each Category's and Shop's `referenceCount`

## Context

A Category cannot be deleted while an Item belongs to it, and a Shop cannot be deleted while a
Category or Item still points at it. Firestore cannot count the records pointing at one, and the
platform's rules need the answer when a write arrives.

## Decision

Each Category and Shop document carries a `referenceCount`. The client moves it in the same batch as
the write that adds, moves or removes a reference, as the platform's create and update rules
require:

- creating a Category starts it at 0 and raises its default Shop's count;
- changing a Category's default Shop lowers the old Shop's count and raises the new one's;
- creating an Item raises its Category's count, and its Shop override's when set;
- editing an Item moves the old and new Category's, and the old and new Shop override's, by one each;
- soft-deleting a Category lowers its default Shop's count, and restoring it raises it again. A
  Deleted record releases the counts it held.

Before deleting, the client checks the cached `referenceCount` and refuses up front, writing nothing,
while it is above 0 (`CategoryInUseError`, `ShopInUseError`). The platform's rules refuse anything
that slips through, and the rejection is reported through `reportWriteRejection`.

## Consequences

- The count is a cache the client keeps true: a write that forgets to move it is rejected by the
  rules, or lets the count drift.
- Writes are queued and work offline. The in-use check reads the cached count, so the rules are the
  final authority.
- Restoring a Category onto a Deleted Shop is refused, so a restore never leaves a Category pointing
  at a hidden Shop.
