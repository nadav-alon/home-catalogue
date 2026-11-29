import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { AisleRecord } from './aisles.ts'
import type { CategoryRecord } from './categories.ts'
import type { ItemRecord } from './items.ts'
import type { RecipeRecord } from './recipes.ts'
import type { ShopRecord } from './shops.ts'
import type { TagRecord } from './tags.ts'
import { watchAisles } from './aisles.ts'
import { watchCategories } from './categories.ts'
import { watchItems } from './items.ts'
import { watchRecipes } from './recipes.ts'
import { watchShops } from './shops.ts'
import { watchTags } from './tags.ts'

/** One collection of the catalogue: its live records, and whether its listener has delivered yet. `loaded` is false while `records` is only the empty initial list. */
export interface Loaded<Record> {
  records: readonly Record[]
  loaded: boolean
}

/** Everything the store exposes: each catalogue collection with its own loaded flag. */
export interface CatalogueSnapshot {
  items: Loaded<ItemRecord>
  categories: Loaded<CategoryRecord>
  shops: Loaded<ShopRecord>
  tags: Loaded<TagRecord>
  aisles: Loaded<AisleRecord>
  recipes: Loaded<RecipeRecord>
}

type Watch<Record> = (db: Firestore, callback: (records: Record[]) => void) => () => void

/** The listener behind each collection, so a test can pass fakes where the app passes the real `watch…` functions. */
export interface CatalogueWatchers {
  items: Watch<ItemRecord>
  categories: Watch<CategoryRecord>
  shops: Watch<ShopRecord>
  tags: Watch<TagRecord>
  aisles: Watch<AisleRecord>
  recipes: Watch<RecipeRecord>
}

export const realWatchers: CatalogueWatchers = {
  items: watchItems,
  categories: watchCategories,
  shops: watchShops,
  tags: watchTags,
  aisles: watchAisles,
  recipes: watchRecipes,
}

const COLLECTIONS = ['items', 'categories', 'shops', 'tags', 'aisles', 'recipes'] as const

const EMPTY: CatalogueSnapshot = {
  items: { records: [], loaded: false },
  categories: { records: [], loaded: false },
  shops: { records: [], loaded: false },
  tags: { records: [], loaded: false },
  aisles: { records: [], loaded: false },
  recipes: { records: [], loaded: false },
}

/**
 * Owns one listener per collection for as long as it is open. Opening twice is a no-op, so the
 * listeners are opened once however many consumers there are; closing unsubscribes them all and
 * returns every collection to not loaded.
 */
export interface CatalogueStore {
  open(): void
  close(): void
  getSnapshot(): CatalogueSnapshot
  /** Calls `listener` after every change to the snapshot. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void
}

export function createCatalogueStore(db: Firestore, watchers: CatalogueWatchers = realWatchers): CatalogueStore {
  let snapshot = EMPTY
  let unwatchers: (() => void)[] | null = null
  /** Identifies the current open, so a delivery queued before `close()` is dropped. */
  let current: object | null = null
  const listeners = new Set<() => void>()

  const publish = (next: CatalogueSnapshot) => {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }

  return {
    open() {
      if (unwatchers !== null) return
      const token = {}
      current = token
      unwatchers = COLLECTIONS.map((name) => {
        const watch = watchers[name] as Watch<unknown>
        return watch(db, (records) => {
          if (current !== token) return
          publish({ ...snapshot, [name]: { records, loaded: true } })
        })
      })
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

const CatalogueStoreContext = createContext<CatalogueStore | null>(null)

/**
 * Opens a {@link CatalogueStore} for `db` when it mounts and closes it when it unmounts, so mounted
 * above the router inside the sign-in gate it listens exactly while a Member is signed in.
 */
export function CatalogueStoreProvider({ db, watchers, children }: { db: Firestore; watchers?: CatalogueWatchers; children: ComponentChildren }) {
  const [store, setStore] = useState<CatalogueStore | null>(null)

  useEffect(() => {
    const opened = createCatalogueStore(db, watchers)
    opened.open()
    setStore(opened)
    return () => {
      opened.close()
      setStore(null)
    }
  }, [db, watchers])

  return <CatalogueStoreContext.Provider value={store}>{children}</CatalogueStoreContext.Provider>
}

/** The catalogue as it stands, re-rendering on every change; every collection is not loaded while no {@link CatalogueStoreProvider} is open above. */
export function useCatalogue(): CatalogueSnapshot {
  const store = useContext(CatalogueStoreContext)
  const [snapshot, setSnapshot] = useState(() => store?.getSnapshot() ?? EMPTY)
  useEffect(() => {
    if (store === null) {
      setSnapshot(EMPTY)
      return
    }
    setSnapshot(store.getSnapshot())
    return store.subscribe(() => setSnapshot(store.getSnapshot()))
  }, [store])
  return snapshot
}
