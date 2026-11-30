import type { Firestore } from 'firebase/firestore'
import { LiveCatalogueProvider, realWatchers, type CatalogueWatchers } from '../catalogue/liveCatalogue.tsx'
import { ItemsManager as ItemsScreen, type ItemsManagerProps } from '../catalogue/ItemsManager.tsx'

/** The real watchers, so a test's mocks of the `watch…` functions are what the live catalogue opens, with the collections Items does not read left silent. */
const watchers: CatalogueWatchers = {
  ...realWatchers,
  stores: () => () => {},
  recipeIngredientShop: () => () => {},
}

/**
 * The Items screen under the live catalogue it reads from, as the app mounts it. The same component type on every render, so a
 * rerender keeps the catalogue open.
 */
export function ItemsManager({ db, ...props }: ItemsManagerProps & { db: Firestore }) {
  return (
    <LiveCatalogueProvider db={db} watchers={watchers}>
      <ItemsScreen db={db} {...props} />
    </LiveCatalogueProvider>
  )
}
