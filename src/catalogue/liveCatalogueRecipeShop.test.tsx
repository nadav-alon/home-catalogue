import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue } from 'data-platform'
import { createLiveCatalogue } from './liveCatalogue.tsx'

const watchRecipeIngredientShop = vi.fn()
vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  watchRecipeIngredientShop: (...args: unknown[]) => watchRecipeIngredientShop(...args),
}))
vi.mock('./items.ts', () => ({ watchItems: () => vi.fn() }))
vi.mock('./categories.ts', () => ({ watchCategories: () => vi.fn() }))
vi.mock('./shops.ts', () => ({ watchShops: () => vi.fn() }))
vi.mock('./stores.ts', () => ({ watchStores: () => vi.fn() }))
vi.mock('./tags.ts', () => ({ watchTags: () => vi.fn() }))
vi.mock('./aisles.ts', () => ({ watchAisles: () => vi.fn() }))
vi.mock('./recipes.ts', () => ({ watchRecipes: () => vi.fn() }))

describe('the live catalogue’s Shop for Recipe Ingredients', () => {
  it('holds the one Shop while it is set, and no record once it is not', () => {
    let deliver: (shopId: catalogue.ShopId | undefined) => void = () => {}
    watchRecipeIngredientShop.mockImplementation((_db: unknown, onChange: typeof deliver) => {
      deliver = onChange
      return vi.fn()
    })
    const live = createLiveCatalogue({} as Firestore)
    live.open()
    expect(live.getSnapshot().recipeIngredientShop).toEqual({ records: [], loaded: false, error: null })

    deliver(catalogue.shopId('grocery'))
    expect(live.getSnapshot().recipeIngredientShop).toEqual({ records: ['grocery'], loaded: true, error: null })

    deliver(undefined)
    expect(live.getSnapshot().recipeIngredientShop).toEqual({ records: [], loaded: true, error: null })
  })

  it('reports a failure of the Shop for Recipe Ingredients listener', () => {
    let fail: (error: Error) => void = () => {}
    watchRecipeIngredientShop.mockImplementation((_db: unknown, _onChange: unknown, onError: typeof fail) => {
      fail = onError
      return vi.fn()
    })
    const live = createLiveCatalogue({} as Firestore)
    live.open()
    const failure = new Error('permission-denied')
    fail(failure)
    expect(live.getSnapshot().recipeIngredientShop).toEqual({ records: [], loaded: false, error: failure })
  })
})
