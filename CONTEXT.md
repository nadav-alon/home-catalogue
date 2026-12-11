# Home Catalogue

An offline-capable PWA tracking what the Household has, is running low on, or is out of, and
exporting shopping trips to Google Calendar. Stores its data on the data platform
([nadav-alon/data-platform](https://github.com/nadav-alon/data-platform)). Decided on
[Catalogue domain model](https://github.com/nadav-alon/side-projects-manager/issues/916).

## Language

**Household**:
The one group of people sharing this Catalogue. Has one Owner and any number of Members.

**Member**:
A person who belongs to the Household and can read and change its data, including which Invites are
pending, though the Members screen shows pending Invites only to the Owner. Only the Owner can remove a
Member. Listed by email.

**Owner**:
The Member who claimed the Household. The only one who creates or revokes Invites. Immutable once
claimed.

**Invite**:
An email the Owner has let join the Household, keyed by that email. Pending until its person joins
or the Owner revokes it; it never expires, so every stored Invite is pending.

**Item**:
A generic product (not a brand), with an optional brand note. Has one Category, one Necessity, one
State. Its Shop comes from its Category, overridable per Item. A platform Core entity.

**Barcode**:
A GTIN (8, 12, 13 or 14 digits, no check-digit validation) read from a scan, or typed in the scanner when the camera can't read it.
An Item carries any number of them; a Barcode sits on at most one Item, and attaching it to another moves it, after asking.

**Category**:
User-defined, flat grouping of Items. Carries a default Shop.
_Avoid_: aisle

**Aisle**:
Household-wide label for where in a store an Item sits. Managed like a Tag, but an Item carries at most one. Not tied to any Shop or Store, and not a Category.

**Recipe row**:
An Unlinked Ingredient of a Wanted Recipe that is not Assumed and not Bought, shown among the Shopping list's rows by name with a "for <Recipe>" chip and no State. It sits in the Shop for Recipe Ingredients' group after that group's Items, or in a final "Not in the Catalogue" group when none is set. It is not an Item.

**Unlinked Ingredient**:
An Ingredient of a Recipe that is not linked to an Item.

**Bought**:
A mark on a Recipe, keyed by the Ingredient's name, so two Ingredients sharing a name are Bought together: set by ticking its Recipe row, cleared by that tick's Undo, and also when its Recipe stops being Wanted. It is written offline like an Item's State and syncs when the connection returns. A Bought Ingredient is no longer a Recipe row.

**Wanted Recipe**:
A Recipe the Household has marked as wanted; its Ingredients feed the Shopping list. Stored on the Recipe, so shared by the Household, and cleared only by hand.

**Shop for Recipe Ingredients**:
The Household-wide setting naming the Shop that Recipe rows belong to, picked in Settings. Optional: "None" clears it.

**Store**:
A named store under one Shop ("Osher Ad" under "grocery"). Carries its aisle order: the Aisles in the order one walks them; an Aisle the order has not reached is unplaced. An Item never points at a Store. Branches are not modelled: a second differing branch is another Store with a longer name.

**Tag**:
Household-defined label for finding Items across Categories. An Item carries any number; a Tag has no Shop.

**Shop**:
A kind of place (pharmacy, grocery), not a specific Store. One per Item in the POC. Has any number of Stores.
_Avoid_: supermarket

**State**:
`enough` / `running low` / `out`. Set manually only.
_Avoid_: have / almost gone / need

**State history**:
Every State change, timestamped, append-only.

**Necessity**:
`essential` / `important` / `optional`. Drives Alerts, and whether an `optional` Item is on the Shopping list; `optional` means "not important" and never Alerts.
_Avoid_: priority

**Alert**:
A level from Necessity × State: **now** ("urgent" in banner copy; urgent-styled banner, same-day reminder
on the exported event) or **soon** (advisory banner).

| Necessity \ State | enough | running low | out     |
| ----------------- | ------ | ----------- | ------- |
| essential         | —      | **now**     | **now** |
| important         | —      | **soon**    | **now** |
| optional          | —      | —           | —       |

**Shopping list**:
Live view of every non-`optional` Item at `running low` or `out`, and of an `optional` one only while some Wanted Recipe links an Ingredient to it. Grouped by Shop, with `running low` rows flagged with their State. Ticking an Item sets it `enough` and shows an Undo snackbar; so does scanning its Barcode, whether or not the Item was on the list; so does attaching an unknown Barcode to an Item through the chooser, followed by a second snackbar naming the attach once the Undo one ends; an Item already `enough` is left as it is, with no Undo.
Every Recipe row of a Wanted Recipe is listed too, after the Items of its group; ticking one marks it Bought with an Undo snackbar.
A "Sort by aisle" toggle, per device and off by default, sorts each Shop group by a Store's aisle order: Items sharing an Aisle by name, Items with no Aisle (or one the Store has not placed) at the bottom by name. A Shop with several Stores shows a Store dropdown at its group header, the choice remembered per device; one Store is used silently; none leaves plain name order.
Canonical; works offline.

**Export**:
One tap creating one Google Calendar event per Shop with pending Items or Recipe rows (Recipe rows without a Shop in a "Not in the Catalogue" event), list in the description,
on a picked date. A read-only copy of the Shopping list, each Item and Recipe row followed by its "(for <Recipe>)" chips, in the order the list shows, the aisle sort and chosen Stores included.

**Soft delete**:
Deleting an Item, Category, Shop, Store, Tag or Aisle by setting its `deletedAt` rather than removing the record. The
record is hidden from every list and releases the referenceCounts it held on its Category and Shop.
_Avoid_: remove, undelete

**Deleted record**:
A record that has been soft-deleted. An Item comes back through Undo, or by scanning one of its
barcodes; a Category or Shop comes back only through Undo. A deleted Store is hidden, and so are the Stores of a deleted Shop, which stay. A deleted Tag or Aisle is hidden from every list, and its id stays on the Items that carried it.

**Undo**:
The snackbar action that restores a record just deleted, or reverts a Shopping list tick, or a State change on an Items row, to the
Item's previous State (`running low` or `out`; a scan of an Item already `enough` changes nothing, so offers none). After an attach through the chooser it reverts the State only, not the attach. For a delete it is one way to restore, since
scanning a deleted Item's barcode restores it too. Refused, and the failure reported, when the record's
Category or Shop is a Deleted record.
