import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { realWatchers, COLLECTIONS } from './liveCatalogue.tsx'

const onSnapshot = vi.fn()
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  collection: () => ({}),
  query: () => ({}),
  orderBy: () => ({}),
  onSnapshot: (...args: unknown[]) => onSnapshot(...args),
}))

describe('the real watchers of the live catalogue', () => {
  // recipeIngredientShop goes through the mocked watchRecipeIngredientShop, not onSnapshot; liveCatalogueRecipeShop.test.tsx covers it.
  it.each(COLLECTIONS.filter((name) => name !== 'recipeIngredientShop'))('%s reports a failed listener to onError', (name) => {
    onSnapshot.mockReset().mockImplementation(() => vi.fn())
    const onError = vi.fn()
    realWatchers[name]({} as Firestore, vi.fn(), onError)

    expect(onSnapshot).toHaveBeenCalled()
    const failure = new Error('permission-denied')
    for (const call of onSnapshot.mock.calls) (call[2] as (error: Error) => void)(failure)
    expect(onError).toHaveBeenCalledWith(failure)
  })
})
