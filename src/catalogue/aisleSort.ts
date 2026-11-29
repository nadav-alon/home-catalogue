import { catalogue } from 'data-platform'
import type { AisleRecord } from './aisles.ts'
import type { ItemRecord } from './items.ts'
import type { ShopRecord } from './shops.ts'
import { arrangeAisles, type StoreRecord } from './stores.ts'

/** The Store each Shop's group is sorted by; a Shop absent from it is not sorted by aisle. */
export type SortingStores = ReadonlyMap<catalogue.ShopId, StoreRecord>

const TOGGLE_KEY = 'home-catalogue:sort-by-aisle'
const CHOSEN_STORES_KEY = 'home-catalogue:chosen-stores'

/** Whether this device sorts the Shopping list by aisle order; off if nothing is stored, the stored value is unreadable, or storage is unavailable. */
export function getSortByAisle(): boolean {
  try {
    return localStorage.getItem(TOGGLE_KEY) === 'true'
  } catch {
    return false
  }
}

/** Remembers on this device whether the Shopping list sorts by aisle order; does nothing if storage is unavailable or full. */
export function saveSortByAisle(on: boolean): void {
  try {
    localStorage.setItem(TOGGLE_KEY, String(on))
  } catch {
    // The toggle is a convenience; losing it must not break the screen.
  }
}

/** The Store this device chose per Shop; empty if none are stored, the stored value is unreadable, or storage is unavailable. */
export function getChosenStoreIds(): ReadonlyMap<catalogue.ShopId, catalogue.StoreId> {
  try {
    const raw = localStorage.getItem(CHOSEN_STORES_KEY)
    if (raw === null) return new Map()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return new Map()
    return new Map(
      Object.entries(parsed).flatMap(([shop, store]) =>
        typeof store === 'string' && catalogue.isShopId(shop) && catalogue.isStoreId(store) ? [[shop, store] as const] : [],
      ),
    )
  } catch {
    return new Map()
  }
}

/** Remembers the Store chosen per Shop on this device; does nothing if storage is unavailable or full. */
export function saveChosenStoreIds(chosen: ReadonlyMap<catalogue.ShopId, catalogue.StoreId>): void {
  try {
    localStorage.setItem(CHOSEN_STORES_KEY, JSON.stringify(Object.fromEntries(chosen)))
  } catch {
    // The choice is a convenience; losing it must not break the screen.
  }
}

/** The live Stores under `shop`, in the order of `stores`. */
export function storesOfShop(stores: readonly StoreRecord[], shop: ShopRecord): StoreRecord[] {
  return stores.filter((store) => store.shopId === shop.id)
}

/**
 * The Store each Shop's group is sorted by. A Shop with one Store uses it; with several, the one in
 * `chosen` if it is still among them, else the first. A Shop with no Store is absent, so its group
 * keeps plain name order. Empty when `sortByAisle` is off. Each Store's `aisleOrder` is narrowed to
 * the live `aisles` it places, the same definition of placed as the Store screen.
 */
export function storesToSortBy(
  sortByAisle: boolean,
  shops: readonly ShopRecord[],
  stores: readonly StoreRecord[],
  aisles: readonly AisleRecord[],
  chosen: ReadonlyMap<catalogue.ShopId, catalogue.StoreId>,
): SortingStores {
  if (!sortByAisle) return new Map()
  return new Map(
    shops.flatMap((shop) => {
      const options = storesOfShop(stores, shop)
      const store = options.find((option) => option.id === chosen.get(shop.id)) ?? options[0]
      if (store === undefined) return []
      const aisleOrder = arrangeAisles(aisles, store.aisleOrder).placed.map((aisle) => aisle.id)
      return [[shop.id, { ...store, aisleOrder }] as const]
    }),
  )
}

/**
 * Puts `items` in the walking order of `store`'s Aisles, Items sharing an Aisle keeping their order in
 * `items`, which is the name order the Shopping list already uses. An Item with
 * no Aisle, or one the Store has not placed, goes at the bottom, in that order too.
 */
export function sortByAisleOrder(items: ItemRecord[], store: StoreRecord): ItemRecord[] {
  const rank = (item: ItemRecord) => {
    const place = item.aisleId === undefined ? -1 : store.aisleOrder.indexOf(item.aisleId)
    return place === -1 ? store.aisleOrder.length : place
  }
  return [...items].sort((a, b) => rank(a) - rank(b))
}

/** One run of a sorted group: the Items of one Aisle, or those of no placed Aisle. */
export type AisleSection = { kind: 'aisle'; aisle: AisleRecord; items: ItemRecord[] } | { kind: 'unplaced'; items: ItemRecord[] }

/**
 * `items`, already in `store`'s walking order, split into one section per Aisle that has Items, in that order;
 * every Item no such section claimed (no Aisle, one the Store has not placed, or one with no record in `aisles`)
 * forms a last unplaced section.
 */
export function aisleSections(items: readonly ItemRecord[], store: StoreRecord, aisles: readonly AisleRecord[]): AisleSection[] {
  const claimed = new Set<ItemRecord>()
  const sections: AisleSection[] = store.aisleOrder.flatMap((id) => {
    const aisle = aisles.find((candidate) => candidate.id === id)
    const placed = items.filter((item) => item.aisleId === id)
    if (aisle === undefined || placed.length === 0) return []
    placed.forEach((item) => claimed.add(item))
    return [{ kind: 'aisle' as const, aisle, items: placed }]
  })
  const unplaced = items.filter((item) => !claimed.has(item))
  return unplaced.length === 0 ? sections : [...sections, { kind: 'unplaced', items: unplaced }]
}

/** An `AisleSection` with the rows of another kind (Recipe rows) that belong in it. */
export type AisleSectionWith<R> = AisleSection & { extras: R[] }

/** `sections` with `extras`, which have no Aisle, in the last unplaced section, made if the Items left none. */
export function withUnplacedExtras<R>(sections: readonly AisleSection[], extras: readonly R[]): AisleSectionWith<R>[] {
  const withExtras: AisleSectionWith<R>[] = sections.map((section) => ({ ...section, extras: [] }))
  if (extras.length === 0) return withExtras
  const last = withExtras.at(-1)
  if (last !== undefined && last.kind === 'unplaced') last.extras = [...extras]
  else withExtras.push({ kind: 'unplaced', items: [], extras: [...extras] })
  return withExtras
}
