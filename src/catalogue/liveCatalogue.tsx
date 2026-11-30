import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { catalogue } from 'data-platform'
import { watchRecipeIngredientShop } from 'data-platform/client'
import type { AisleRecord } from './aisles.ts'
import type { CategoryRecord } from './categories.ts'
import type { ItemRecord } from './items.ts'
import type { RecipeRecord } from './recipes.ts'
import type { ShopRecord } from './shops.ts'
import type { StoreRecord } from './stores.ts'
import type { TagRecord } from './tags.ts'
import { watchAisles } from './aisles.ts'
import { watchCategories } from './categories.ts'
import { watchItems } from './items.ts'
import { watchRecipes } from './recipes.ts'
import { watchShops } from './shops.ts'
import { watchStores } from './stores.ts'
import { watchTags } from './tags.ts'

/** The record type of each live collection; the one place the collections are listed with their types. */
interface CatalogueRecords {
  items: ItemRecord
  categories: CategoryRecord
  shops: ShopRecord
  stores: StoreRecord
  /** The Household's Shop for Recipe Ingredients: no record while none is set or the one named is not live, otherwise the one Shop. */
  recipeIngredientShop: catalogue.ShopId
  tags: TagRecord
  aisles: AisleRecord
  recipes: RecipeRecord
}

type CollectionName = keyof CatalogueRecords

/**
 * One collection of the catalogue: its live records, and whether its listener has delivered yet.
 * `loaded` is false while `records` is only the empty initial list. `error` is the failure of the
 * collection's listener. A failed listener never delivers again, so the error is sticky for the
 * open session and goes only when the catalogue is closed; `records` and `loaded` stay as they
 * were when it failed, so a failed listener never reads as loaded.
 */
export interface LiveCollection<R> {
  records: readonly R[]
  loaded: boolean
  error: Error | null
}

/** Everything the live catalogue exposes: each collection with its own loaded flag. */
export type CatalogueSnapshot = { [N in CollectionName]: LiveCollection<CatalogueRecords[N]> }

type Watch<R> = (db: Firestore, callback: (records: R[]) => void, onError: (error: Error) => void) => () => void

/** The listener behind each collection, so a test can pass fakes where the app passes the real `watch…` functions. */
export type CatalogueWatchers = { [N in CollectionName]: Watch<CatalogueRecords[N]> }

export const realWatchers: CatalogueWatchers = {
  items: watchItems,
  categories: watchCategories,
  shops: watchShops,
  stores: watchStores,
  recipeIngredientShop: (db, callback, onError) =>
    watchRecipeIngredientShop(db, (shopId) => callback(shopId === undefined ? [] : [shopId]), onError),
  tags: watchTags,
  aisles: watchAisles,
  recipes: watchRecipes,
}

/** Every collection name, in the order the listeners are opened. */
export const COLLECTIONS = Object.keys(realWatchers) as CollectionName[]

const EMPTY = Object.fromEntries(COLLECTIONS.map((name) => [name, { records: [], loaded: false, error: null }])) as unknown as CatalogueSnapshot

/**
 * Owns one listener per collection for as long as it is open. Opening twice is a no-op, so the
 * listeners are opened once however many consumers there are; closing unsubscribes them all and
 * returns every collection to not loaded.
 */
export interface LiveCatalogue {
  open(): void
  close(): void
  getSnapshot(): CatalogueSnapshot
  /** Calls `listener` after every change to the snapshot. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void
}

export function createLiveCatalogue(db: Firestore, watchers: CatalogueWatchers = realWatchers): LiveCatalogue {
  let snapshot = EMPTY
  let unwatchers: (() => void)[] | null = null
  /** Identifies the current open, so a delivery queued before `close()` is dropped. */
  let current: object | null = null
  const listeners = new Set<() => void>()

  const publish = (next: CatalogueSnapshot) => {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  const watchCollection = <N extends CollectionName>(name: N, token: object) =>
    watchers[name](
      db,
      (records) => {
        if (current !== token) return
        publish({ ...snapshot, [name]: { records, loaded: true, error: null } })
      },
      (error) => {
        if (current !== token) return
        console.error(`Could not watch the ${name} collection of the live catalogue`, error)
        publish({ ...snapshot, [name]: { ...snapshot[name], error } })
      },
    )

  return {
    open() {
      if (unwatchers !== null) return
      const token = {}
      current = token
      unwatchers = COLLECTIONS.map((name) => watchCollection(name, token))
    },
    close() {
      if (unwatchers === null) return
      for (const unwatch of unwatchers) unwatch()
      unwatchers = null
      current = null
      publish(EMPTY)
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const LiveCatalogueContext = createContext<LiveCatalogue | null>(null)

/**
 * Opens a {@link LiveCatalogue} for `db` when it mounts and closes it when it unmounts, so mounted
 * above the router inside the sign-in gate it listens exactly while a Member is signed in.
 * `watchers` is read once, when the provider mounts or `db` changes; a new object on a later
 * render does not reopen the listeners.
 */
export function LiveCatalogueProvider({ db, watchers, children }: { db: Firestore; watchers?: CatalogueWatchers; children: ComponentChildren }) {
  const [live, setLive] = useState<LiveCatalogue | null>(null)
  const [initialWatchers] = useState(watchers)

  useEffect(() => {
    const opened = createLiveCatalogue(db, initialWatchers)
    opened.open()
    setLive(opened)
    return () => {
      opened.close()
      setLive(null)
    }
  }, [db, initialWatchers])

  return <LiveCatalogueContext.Provider value={live}>{children}</LiveCatalogueContext.Provider>
}

/** The catalogue as it stands, re-rendering on every change; every collection is not loaded while no {@link LiveCatalogueProvider} is open above. */
export function useCatalogue(): CatalogueSnapshot {
  const live = useContext(LiveCatalogueContext)
  const [snapshot, setSnapshot] = useState(() => live?.getSnapshot() ?? EMPTY)
  useEffect(() => {
    if (live === null) {
      setSnapshot(EMPTY)
      return
    }
    setSnapshot(live.getSnapshot())
    return live.subscribe(() => setSnapshot(live.getSnapshot()))
  }, [live])
  return snapshot
}
