# 0002. The client maintains each Category's and Shop's `referenceCount`

## Context

A Category cannot be deleted while an Item belongs to it, and a Shop cannot be deleted while a
Category or Item still points at it. The platform's create and update rules require the counts to move
with the write, and refuse a deletion while the count is above 0.

## Decision

Each Category and Shop document carries a `referenceCount`. The client moves it in the same batch as
the write that adds, moves or removes a reference, as the platform's create and update rules
require:

- creating a Category starts it at 0 and raises its default Shop's count;
- changing a Category's default Shop lowers the old Shop's count and raises the new one's;
- creating an Item raises its Category's count, and its Shop override's when set;
- editing an Item moves the old and new Category's, and the old and new Shop override's, by one each;
- soft-deleting a Category lowers its default Shop's count, and restoring it raises it again;
- soft-deleting an Item lowers its Category's count, and its Shop override's when set; restoring it
  raises them again. A Deleted record releases the counts it held.

Before deleting, the client checks the cached `referenceCount` and refuses up front, writing nothing,
while it is above 0 (`CategoryInUseError`, `ShopInUseError`). The platform's rules refuse anything
that slips through, and the rejection is reported through `reportWriteRejection`.

## Consequences

- The count is a cache the client keeps true: a write that forgets to move it is rejected by the
  rules.
- Writes are queued and work offline. The in-use check reads the cached count, so the rules are the
  final authority.
- Restoring a Category onto a Deleted Shop is refused, and restoring an Item onto a Deleted Category
  or Shop is refused likewise, so a restore never leaves a record pointing at a hidden one.
