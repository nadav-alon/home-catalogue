import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue, core } from 'data-platform'
import type { ItemRecord } from './items.ts'
import { bandages, bandagesWithBarcodes } from './testFixtures.ts'

const collection = vi.fn((_db: unknown, path: string) => ({ path }))
/** Mirrors both overloads used in items.ts: `doc(collectionRef)` generates an id; `doc(db, path, id)` targets one. */
const doc = vi.fn((...args: unknown[]) => {
  if (args.length === 1) {
    const ref = args[0] as { path: string }
    return { path: ref.path, id: 'generated-id' }
  }
  const [, path, id] = args as [unknown, string, string]
  return { path, id }
})
const query = vi.fn((ref: unknown, ...constraints: unknown[]) => ({ ref, constraints }))
const orderBy = vi.fn((field: string) => ({ kind: 'orderBy', field }))
const onSnapshot = vi.fn()
const batchSet = vi.fn()
const batchUpdate = vi.fn()
const batchCommit = vi.fn()
const writeBatch = vi.fn((_db: unknown) => ({ set: batchSet, update: batchUpdate, commit: batchCommit }))
const deleteField = vi.fn(() => ({ kind: 'deleteField' }))
const serverTimestamp = vi.fn(() => ({ kind: 'serverTimestamp' }))
const increment = vi.fn((n: number) => ({ kind: 'increment', delta: n }))
const where = vi.fn((field: string, op: string, value: unknown) => ({ kind: 'where', field, op, value }))
const getDocsFromCache = vi.fn()
const getDocFromCache = vi.fn()
const getDocs = vi.fn((_q: unknown) => new Promise<never>(() => {}))
const getDoc = vi.fn((_ref: unknown) => new Promise<never>(() => {}))
const updateDoc = vi.fn()
const arrayRemove = vi.fn((...values: unknown[]) => ({ kind: 'arrayRemove', values }))
const arrayUnion = vi.fn((...values: unknown[]) => ({ kind: 'arrayUnion', values }))

vi.mock('firebase/firestore', () => ({
  collection: (db: unknown, path: string) => collection(db, path),
  doc: (...args: unknown[]) => doc(...args),
  query: (ref: unknown, ...constraints: unknown[]) => query(ref, ...constraints),
  orderBy: (field: string) => orderBy(field),
  onSnapshot: (q: unknown, cb: unknown, onError?: unknown) => onSnapshot(q, cb, onError),
  writeBatch: (db: unknown) => writeBatch(db),
  deleteField: () => deleteField(),
  serverTimestamp: () => serverTimestamp(),
  increment: (n: number) => increment(n),
  where: (field: string, op: string, value: unknown) => where(field, op, value),
  getDocsFromCache: (q: unknown) => getDocsFromCache(q),
  getDocFromCache: (ref: unknown) => getDocFromCache(ref),
  getDocs: (q: unknown) => getDocs(q),
  getDoc: (ref: unknown) => getDoc(ref),
  updateDoc: (ref: unknown, data: unknown) => updateDoc(ref, data),
  arrayUnion: (...values: unknown[]) => arrayUnion(...values),
  arrayRemove: (...values: unknown[]) => arrayRemove(...values),
}))

const fakeDb = { name: 'fake-db' } as unknown as Firestore

beforeEach(() => {
  collection.mockClear()
  doc.mockClear()
  query.mockClear()
  orderBy.mockClear()
  onSnapshot.mockReset()
  batchSet.mockReset()
  batchUpdate.mockReset()
  batchCommit.mockReset()
  writeBatch.mockClear()
  deleteField.mockClear()
  serverTimestamp.mockClear()
  increment.mockClear()
  where.mockClear()
  getDocsFromCache.mockReset()
  getDocFromCache.mockReset()
  getDocs.mockClear()
  getDoc.mockClear()
  updateDoc.mockReset()
  arrayUnion.mockClear()
  arrayRemove.mockClear()
})

/** Starts from an empty banner state and returns the messages currently shown. */
async function rejections() {
  const { resetWriteRejections, watchWriteRejections } = await import('./writeRejections.ts')
  resetWriteRejections()
  let latest: string[] = []
  watchWriteRejections((list) => {
    latest = list.map((rejection) => rejection.message)
  })
  return () => latest
}

describe('watchItems', () => {
  it('joins core Items with their catalogue CatalogueItem, ordered by name', async () => {
    const { watchItems } = await import('./items.ts')
    const callback = vi.fn()
    const unsubscribeItems = vi.fn()
    const unsubscribeCatalogueItems = vi.fn()
    let itemsCallback: ((snapshot: unknown) => void) | undefined
    let catalogueItemsCallback: ((snapshot: unknown) => void) | undefined

    onSnapshot.mockImplementation((snapshotQuery: { ref?: { path: string } }, cb: (snapshot: unknown) => void) => {
      if (snapshotQuery.ref !== undefined) {
        itemsCallback = cb
        return unsubscribeItems
      }
      catalogueItemsCallback = cb
      return unsubscribeCatalogueItems
    })

    const unsubscribe = watchItems(fakeDb, callback)

    expect(collection).toHaveBeenCalledWith(fakeDb, core.ITEMS_COLLECTION)
    expect(collection).toHaveBeenCalledWith(fakeDb, catalogue.CATALOGUE_ITEMS_COLLECTION)
    expect(orderBy).toHaveBeenCalledWith('name')

    itemsCallback?.({ docs: [{ id: 'dish-soap', data: () => ({ name: 'Dish soap', state: 'enough' }) }] })
    expect(callback).not.toHaveBeenCalled()

    catalogueItemsCallback?.({
      docs: [{ id: 'dish-soap', data: () => ({ categoryId: 'cleaning', necessity: 'essential' }) }],
    })

    expect(callback).toHaveBeenCalledWith([
      { id: 'dish-soap', name: 'Dish soap', state: 'enough', categoryId: 'cleaning', necessity: 'essential', tagIds: [] },
    ])

    unsubscribe()
    expect(unsubscribeItems).toHaveBeenCalled()
    expect(unsubscribeCatalogueItems).toHaveBeenCalled()
  })

  it('leaves out an Item missing its catalogue CatalogueItem half', async () => {
    const { watchItems } = await import('./items.ts')
    const callback = vi.fn()
    let itemsCallback: ((snapshot: unknown) => void) | undefined
    let catalogueItemsCallback: ((snapshot: unknown) => void) | undefined

    onSnapshot.mockImplementation((snapshotQuery: { ref?: { path: string } }, cb: (snapshot: unknown) => void) => {
      if (snapshotQuery.ref !== undefined) {
        itemsCallback = cb
        return vi.fn()
      }
      catalogueItemsCallback = cb
      return vi.fn()
    })

    watchItems(fakeDb, callback)

    itemsCallback?.({
      docs: [
        { id: 'dish-soap', data: () => ({ name: 'Dish soap', state: 'enough' }) },
        { id: 'orphan', data: () => ({ name: 'Orphan', state: 'enough' }) },
      ],
    })
    catalogueItemsCallback?.({
      docs: [{ id: 'dish-soap', data: () => ({ categoryId: 'cleaning', necessity: 'essential' }) }],
    })

    expect(callback).toHaveBeenCalledWith([
      { id: 'dish-soap', name: 'Dish soap', state: 'enough', categoryId: 'cleaning', necessity: 'essential', tagIds: [] },
    ])
  })

  it('skips a document that fails its schema instead of trusting the cast', async () => {
    const { watchItems } = await import('./items.ts')
    const callback = vi.fn()
    let itemsCallback: ((snapshot: unknown) => void) | undefined
    let catalogueItemsCallback: ((snapshot: unknown) => void) | undefined

    onSnapshot.mockImplementation((snapshotQuery: { ref?: { path: string } }, cb: (snapshot: unknown) => void) => {
      if (snapshotQuery.ref !== undefined) {
        itemsCallback = cb
        return vi.fn()
      }
      catalogueItemsCallback = cb
      return vi.fn()
    })

    watchItems(fakeDb, callback)

    itemsCallback?.({
      docs: [
        { id: 'invalid', data: () => ({ name: 'Dish soap', state: 'almost gone' }) },
        { id: 'dish-soap', data: () => ({ name: 'Dish soap', state: 'enough' }) },
      ],
    })
    catalogueItemsCallback?.({
      docs: [{ id: 'dish-soap', data: () => ({ categoryId: 'cleaning', necessity: 'essential' }) }],
    })

    expect(callback).toHaveBeenCalledWith([
      { id: 'dish-soap', name: 'Dish soap', state: 'enough', categoryId: 'cleaning', necessity: 'essential', tagIds: [] },
    ])
  })
})

const deletedAt = { seconds: 1, nanoseconds: 0 }

describe('watchItems with soft-deleted Items', () => {
  /** Feeds `watchItems` one core snapshot and one catalogue snapshot, returning what it emitted last. */
  async function emitted(coreDocs: Record<string, object>, catalogueDocs: Record<string, object>) {
    const { watchItems } = await import('./items.ts')
    const callback = vi.fn()
    onSnapshot.mockImplementation(
      (source: { path?: string; ref?: { path: string } }, cb: (snapshot: unknown) => void) => {
        const path = source.ref?.path ?? source.path
        const docs = path === core.ITEMS_COLLECTION ? coreDocs : catalogueDocs
        cb({ docs: Object.entries(docs).map(([id, data]) => ({ id, data: () => data })) })
        return vi.fn()
      },
    )
    watchItems(fakeDb, callback)
    return callback.mock.lastCall?.[0] as ItemRecord[]
  }

  const live = { name: 'Sponge', state: 'out' }
  const liveCatalogue = { categoryId: 'cleaning', necessity: 'essential' }

  it('leaves out an Item whose core doc carries deletedAt', async () => {
    const records = await emitted(
      { 'dish-soap': { name: 'Dish soap', state: 'enough', deletedAt }, sponge: live },
      { 'dish-soap': liveCatalogue, sponge: liveCatalogue },
    )

    expect(records.map((record) => record.id)).toEqual(['sponge'])
  })

  it('leaves out an Item whose catalogue doc carries deletedAt', async () => {
    const records = await emitted(
      { 'dish-soap': { name: 'Dish soap', state: 'enough' }, sponge: live },
      { 'dish-soap': { ...liveCatalogue, deletedAt }, sponge: liveCatalogue },
    )

    expect(records.map((record) => record.id)).toEqual(['sponge'])
  })
})

describe('watchItems when a listener fails', () => {
  it('stays failed: a later change to the other half emits nothing', async () => {
    const { watchItems } = await import('./items.ts')
    const callbacks: Record<string, (snapshot: unknown) => void> = {}
    const errors: Record<string, (error: Error) => void> = {}
    onSnapshot.mockImplementation(
      (source: { path?: string; ref?: { path: string } }, cb: (snapshot: unknown) => void, onError: (error: Error) => void) => {
        const path = (source.ref?.path ?? source.path) as string
        callbacks[path] = cb
        errors[path] = onError
        return vi.fn()
      },
    )
    const callback = vi.fn()
    const onError = vi.fn()
    watchItems(fakeDb, callback, onError)
    const docs = (data: object) => ({ docs: [{ id: 'sponge', data: () => data }] })
    callbacks[core.ITEMS_COLLECTION](docs({ name: 'Sponge', state: 'out' }))
    callbacks[catalogue.CATALOGUE_ITEMS_COLLECTION](docs({ categoryId: 'cleaning', necessity: 'essential' }))
    expect(callback).toHaveBeenCalledTimes(1)

    const failure = new Error('permission-denied')
    errors[catalogue.CATALOGUE_ITEMS_COLLECTION](failure)
    callbacks[core.ITEMS_COLLECTION](docs({ name: 'Sponge', state: 'enough' }))

    expect(onError).toHaveBeenCalledWith(failure)
    expect(callback).toHaveBeenCalledTimes(1)
  })
})

describe('createItem', () => {
  it('writes the Barcode the new Item carries into its core doc', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
      barcode: { value: core.barcode('12345678'), movedOff: [] },
    })

    expect(batchSet).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'generated-id' },
      { name: 'Dish soap', state: 'enough', barcodes: ['12345678'] },
    )
  })

  it('writes the new Item at the State it is given', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      state: core.stateSchema.parse('out'),
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
    })

    expect(batchSet).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'generated-id' },
      { name: 'Dish soap', state: 'out' },
    )
  })

  it('moves its barcode off the Items it was on, in the same batch', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      state: core.stateSchema.parse('out'),
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      barcode: { value: core.barcode('12345678'), movedOff: [{ id: core.itemId('old-soap'), name: 'Old soap' }] },
    })

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'old-soap' },
      { barcodes: { kind: 'arrayRemove', values: ['12345678'] } },
    )
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('resolves with the generated id of the new Item', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    const id = await createItem(fakeDb, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
    })

    expect(id).toBe('generated-id')
  })

  it('writes the core Item and catalogue CatalogueItem docs as one batch, starting at State enough', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
    })

    expect(doc).toHaveBeenCalledWith({ path: core.ITEMS_COLLECTION })
    expect(batchSet).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'generated-id' },
      { name: 'Dish soap', state: 'enough' },
    )
    expect(batchSet).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'generated-id' },
      { categoryId: 'cleaning', necessity: 'essential', tagIds: [] },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
    expect(batchUpdate).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: catalogue.SHOPS_COLLECTION }),
      expect.anything(),
    )
    expect(batchCommit).toHaveBeenCalled()
  })

  it('writes the Tags the new Item carries', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
      tagIds: [catalogue.tagId('sweet'), catalogue.tagId('cooking')],
    })

    expect(batchSet).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'generated-id' },
      { categoryId: 'cleaning', necessity: 'essential', tagIds: ['sweet', 'cooking'] },
    )
  })

  it('includes an optional brand note and Shop override when given, bumping the Shop too', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Dish soap',
      brandNote: 'the green one',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
      shopId: catalogue.shopId('grocery'),
    })

    expect(batchSet).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'generated-id' },
      { name: 'Dish soap', brandNote: 'the green one', state: 'enough' },
    )
    expect(batchSet).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'generated-id' },
      { categoryId: 'cleaning', necessity: 'essential', tagIds: [], shopId: 'grocery' },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.SHOPS_COLLECTION, id: 'grocery' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
  })

  it('rejects an empty name without writing', async () => {
    const { createItem } = await import('./items.ts')

    await expect(
      createItem(fakeDb, {
        name: '',
        categoryId: catalogue.categoryId('cleaning'),
        necessity: catalogue.necessitySchema.parse('essential'),
        state: core.stateSchema.parse('enough'),
      }),
    ).rejects.toThrow()
    expect(batchSet).not.toHaveBeenCalled()
    expect(batchCommit).not.toHaveBeenCalled()
  })

  it('rejects an empty Category id without writing', async () => {
    const { createItem } = await import('./items.ts')
    const emptyCategoryId = '' as unknown as catalogue.CategoryId

    await expect(
      createItem(fakeDb, {
        name: 'Dish soap',
        categoryId: emptyCategoryId,
        necessity: catalogue.necessitySchema.parse('essential'),
        state: core.stateSchema.parse('enough'),
      }),
    ).rejects.toThrow()
    expect(batchSet).not.toHaveBeenCalled()
  })

  it('resolves once the batch is queued, without waiting for Firestore to acknowledge it', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockReturnValueOnce(new Promise(() => {}))

    await expect(
      createItem(fakeDb, {
        name: 'Dish soap',
        categoryId: catalogue.categoryId('cleaning'),
        necessity: catalogue.necessitySchema.parse('essential'),
        state: core.stateSchema.parse('enough'),
      }),
    ).resolves.toBeDefined()
  })
})

describe('updateItem', () => {
  const dishSoap: ItemRecord = {
    id: core.itemId('dish-soap'),
    name: 'Dish soap',
    state: 'enough',
    categoryId: catalogue.categoryId('cleaning'),
    necessity: 'essential',
    tagIds: [],
    shopId: catalogue.shopId('grocery'),
  }

  it('updates the core Item and catalogue CatalogueItem docs as one batch, leaving State untouched', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: 'Dish soap',
      brandNote: 'the green one',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: catalogue.shopId('grocery'),
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      { name: 'Dish soap', brandNote: 'the green one' },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
      { categoryId: 'cleaning', necessity: 'essential', shopId: 'grocery' },
    )
    expect(batchCommit).toHaveBeenCalled()
  })

  it('replaces the Item\'s Tags when given, and leaves them alone when omitted', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValue(undefined)
    const edit = {
      name: 'Dish soap',
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: dishSoap.shopId,
    }

    await updateItem(fakeDb, dishSoap, { ...edit, tagIds: [catalogue.tagId('sweet')] }, [])
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
      expect.objectContaining({ tagIds: ['sweet'] }),
    )

    batchUpdate.mockClear()
    await updateItem(fakeDb, dishSoap, edit, [])
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
      expect.not.objectContaining({ tagIds: expect.anything() }),
    )
  })

  it('sets the Item\'s Aisle when given, clears it on null, and leaves it alone when omitted', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValue(undefined)
    const edit = {
      name: 'Dish soap',
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: dishSoap.shopId,
    }
    const catalogueItemRef = { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' }

    await updateItem(fakeDb, dishSoap, { ...edit, aisleId: catalogue.aisleId('frozen') }, [])
    expect(batchUpdate).toHaveBeenCalledWith(catalogueItemRef, expect.objectContaining({ aisleId: 'frozen' }))

    batchUpdate.mockClear()
    await updateItem(fakeDb, dishSoap, { ...edit, aisleId: null }, [])
    expect(batchUpdate).toHaveBeenCalledWith(catalogueItemRef, expect.objectContaining({ aisleId: { kind: 'deleteField' } }))

    batchUpdate.mockClear()
    await updateItem(fakeDb, dishSoap, edit, [])
    expect(batchUpdate).toHaveBeenCalledWith(catalogueItemRef, expect.not.objectContaining({ aisleId: expect.anything() }))
  })

  it('writes the Aisle the new Item sits in', async () => {
    const { createItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await createItem(fakeDb, {
      name: 'Peas',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
      aisleId: catalogue.aisleId('frozen'),
    })

    expect(batchSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ aisleId: 'frozen' }))
  })

  it('removes the removed barcodes from the core Item in the same batch, leaving its other barcodes', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: 'Dish soap',
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: dishSoap.shopId,
      removedBarcodes: [core.barcode('12345678')],
    }, [])

    expect(arrayRemove).toHaveBeenCalledWith('12345678')
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      expect.objectContaining({ barcodes: { kind: 'arrayRemove', values: ['12345678'] } }),
    )
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('leaves every referenceCount untouched when the Category and Shop override are unchanged', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: 'Dish soap (large)',
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: dishSoap.shopId,
    }, [])

    expect(batchUpdate).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: catalogue.CATEGORIES_COLLECTION }),
      expect.anything(),
    )
    expect(batchUpdate).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: catalogue.SHOPS_COLLECTION }),
      expect.anything(),
    )
  })

  it('moves the Category referenceCount by one each way when the Category changes', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: dishSoap.name,
      categoryId: catalogue.categoryId('kitchen'),
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: dishSoap.shopId,
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' },
      { referenceCount: { kind: 'increment', delta: -1 } },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATEGORIES_COLLECTION, id: 'kitchen' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
  })

  describe('moving Category and the override of their shared default Shop', () => {
    const grocery = catalogue.shopId('grocery')
    const sharing = [
      { id: catalogue.categoryId('cleaning'), defaultShopId: grocery },
      { id: catalogue.categoryId('kitchen'), defaultShopId: grocery },
    ]
    const necessity = catalogue.necessitySchema.parse('essential')
    const noOverride: ItemRecord = { ...dishSoap, shopId: undefined }

    it('writes the Category move, then the override set, as two batches', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockResolvedValue(undefined)

      await updateItem(
        fakeDb,
        noOverride,
        { name: noOverride.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: grocery },
        sharing,
      )
      await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledTimes(2))

      const updates = batchUpdate.mock.calls
      expect(updates).toEqual([
        [{ path: core.ITEMS_COLLECTION, id: 'dish-soap' }, expect.anything()],
        [
          { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
          { categoryId: 'kitchen', necessity: 'essential', shopId: { kind: 'deleteField' } },
        ],
        [{ path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' }, { referenceCount: { kind: 'increment', delta: -1 } }],
        [{ path: catalogue.CATEGORIES_COLLECTION, id: 'kitchen' }, { referenceCount: { kind: 'increment', delta: 1 } }],
        [{ path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' }, { shopId: 'grocery' }],
        [{ path: catalogue.SHOPS_COLLECTION, id: 'grocery' }, { referenceCount: { kind: 'increment', delta: 1 } }],
      ])
    })

    it('writes the Category move, then the override clear, as two batches', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockResolvedValue(undefined)

      await updateItem(
        fakeDb,
        dishSoap,
        { name: dishSoap.name, categoryId: catalogue.categoryId('kitchen'), necessity },
        sharing,
      )
      await vi.waitFor(() => expect(batchCommit).toHaveBeenCalledTimes(2))

      expect(batchUpdate).toHaveBeenCalledWith(
        { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
        { categoryId: 'kitchen', necessity: 'essential', shopId: 'grocery' },
      )
      expect(batchUpdate).toHaveBeenLastCalledWith(
        { path: catalogue.SHOPS_COLLECTION, id: 'grocery' },
        { referenceCount: { kind: 'increment', delta: -1 } },
      )
    })

    it('stays one write when the Categories have different default Shops', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockResolvedValue(undefined)

      await updateItem(
        fakeDb,
        noOverride,
        { name: noOverride.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: grocery },
        [sharing[0]!, { id: catalogue.categoryId('kitchen'), defaultShopId: catalogue.shopId('pharmacy') }],
      )

      expect(batchCommit).toHaveBeenCalledTimes(1)
    })

    it('stays one write when the Category alone changes', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockResolvedValue(undefined)

      await updateItem(
        fakeDb,
        dishSoap,
        { name: dishSoap.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: grocery },
        sharing,
      )

      expect(batchCommit).toHaveBeenCalledTimes(1)
    })

    it('stays one write when the override alone changes', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockResolvedValue(undefined)

      await updateItem(
        fakeDb,
        noOverride,
        { name: noOverride.name, categoryId: noOverride.categoryId, necessity, shopId: grocery },
        sharing,
      )

      expect(batchCommit).toHaveBeenCalledTimes(1)
    })

    it('queues both batches without waiting for the server to acknowledge the Category move', async () => {
      const { updateItem } = await import('./items.ts')
      batchCommit.mockReturnValue(new Promise(() => {}))

      await updateItem(
        fakeDb,
        noOverride,
        { name: noOverride.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: grocery },
        sharing,
      )

      expect(batchCommit).toHaveBeenCalledTimes(2)
    })

    it('shows one banner per rejected batch', async () => {
      const { updateItem } = await import('./items.ts')
      const messages = await rejections()
      batchCommit.mockRejectedValueOnce(new Error('permission-denied'))
      batchCommit.mockResolvedValueOnce(undefined)

      await updateItem(
        fakeDb,
        noOverride,
        { name: noOverride.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: grocery },
        sharing,
      )

      await vi.waitFor(() => expect(messages()).toHaveLength(1))
      expect(messages()[0]).toContain('Could not save changes to Dish soap')
    })

    it('refuses an invalid override before writing either batch', async () => {
      const { updateItem } = await import('./items.ts')

      await expect(
        updateItem(
          fakeDb,
          noOverride,
          { name: noOverride.name, categoryId: catalogue.categoryId('kitchen'), necessity, shopId: '' as catalogue.ShopId },
          sharing,
        ),
      ).rejects.toThrow()

      expect(batchCommit).not.toHaveBeenCalled()
    })
  })

  it('moves the Shop referenceCount by one each way when the Shop override changes', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: dishSoap.name,
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: catalogue.shopId('pharmacy'),
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.SHOPS_COLLECTION, id: 'grocery' },
      { referenceCount: { kind: 'increment', delta: -1 } },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.SHOPS_COLLECTION, id: 'pharmacy' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
  })

  it('bumps only the new Shop when adding a Shop override that had none before', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)
    const noOverride: ItemRecord = { ...dishSoap, shopId: undefined }

    await updateItem(fakeDb, noOverride, {
      name: noOverride.name,
      categoryId: noOverride.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
      shopId: catalogue.shopId('pharmacy'),
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.SHOPS_COLLECTION, id: 'pharmacy' },
      { referenceCount: { kind: 'increment', delta: 1 } },
    )
    expect(batchUpdate).toHaveBeenCalledTimes(3)
  })

  it('drops only the old Shop when clearing a Shop override', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: dishSoap.name,
      categoryId: dishSoap.categoryId,
      necessity: catalogue.necessitySchema.parse('essential'),
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.SHOPS_COLLECTION, id: 'grocery' },
      { referenceCount: { kind: 'increment', delta: -1 } },
    )
    expect(batchUpdate).toHaveBeenCalledTimes(3)
  })

  it('clears the brand note and Shop override when they are omitted', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await updateItem(fakeDb, dishSoap, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
    }, [])

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      { name: 'Dish soap', brandNote: { kind: 'deleteField' } },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
      { categoryId: 'cleaning', necessity: 'essential', shopId: { kind: 'deleteField' } },
    )
  })

  it('rejects an empty name without writing', async () => {
    const { updateItem } = await import('./items.ts')

    await expect(
      updateItem(fakeDb, dishSoap, {
        name: '',
        categoryId: catalogue.categoryId('cleaning'),
        necessity: catalogue.necessitySchema.parse('essential'),
      }, []),
    ).rejects.toThrow()
    expect(batchUpdate).not.toHaveBeenCalled()
    expect(batchCommit).not.toHaveBeenCalled()
  })

  it('resolves once the batch is queued, without waiting for Firestore to acknowledge it', async () => {
    const { updateItem } = await import('./items.ts')
    batchCommit.mockReturnValueOnce(new Promise(() => {}))

    await expect(
      updateItem(fakeDb, dishSoap, {
        name: 'Dish soap',
        categoryId: catalogue.categoryId('cleaning'),
        necessity: catalogue.necessitySchema.parse('essential'),
        shopId: catalogue.shopId('grocery'),
      }, []),
    ).resolves.toBeUndefined()
  })
})

describe('setItemState', () => {
  it('updates the Item and appends a timestamped stateHistory entry as one batch', async () => {
    const { setItemState } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await setItemState(fakeDb, { id: core.itemId('dish-soap'), name: 'Dish soap' }, 'out')

    expect(collection).toHaveBeenCalledWith(fakeDb, 'items/dish-soap/stateHistory')
    expect(batchUpdate).toHaveBeenCalledWith({ path: core.ITEMS_COLLECTION, id: 'dish-soap' }, { state: 'out' })
    expect(batchSet).toHaveBeenCalledWith(
      { path: 'items/dish-soap/stateHistory', id: 'generated-id' },
      { state: 'out', at: { kind: 'serverTimestamp' } },
    )
    expect(batchCommit).toHaveBeenCalled()
  })

  it('rejects a State outside the enum without writing', async () => {
    const { setItemState } = await import('./items.ts')
    const invalidState = 'almost gone' as unknown as core.State

    await expect(setItemState(fakeDb, { id: core.itemId('dish-soap'), name: 'Dish soap' }, invalidState)).rejects.toThrow()
    expect(batchUpdate).not.toHaveBeenCalled()
    expect(batchCommit).not.toHaveBeenCalled()
  })

  it('resolves once the batch is queued, without waiting for Firestore to acknowledge it', async () => {
    const { setItemState } = await import('./items.ts')
    batchCommit.mockReturnValueOnce(new Promise(() => {}))

    await expect(setItemState(fakeDb, { id: core.itemId('dish-soap'), name: 'Dish soap' }, 'out')).resolves.toBeUndefined()
  })
})

describe('a queued Item write the server rejects', () => {
  const dishSoap: ItemRecord = {
    id: core.itemId('dish-soap'),
    name: 'Dish soap',
    state: 'enough',
    categoryId: catalogue.categoryId('cleaning'),
    necessity: 'essential',
    tagIds: [],
  }

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { resetWriteRejections } = await import('./writeRejections.ts')
    resetWriteRejections()
  })

  it('reports the State change by Item name', async () => {
    const { setItemState } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await setItemState(fakeDb, dishSoap, 'out')
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save State change for Dish soap'])
  })

  it('reports a deleted Item by name', async () => {
    const { softDeleteItem } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await softDeleteItem(fakeDb, { ...dishSoap, categoryId: catalogue.categoryId('cleaning') })
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save deleted Item Dish soap'])
  })

  it('reports a restored Item by name', async () => {
    const { restoreItem } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await restoreItem(fakeDb, { ...dishSoap, categoryId: catalogue.categoryId('cleaning') }, [{ id: catalogue.categoryId('cleaning') }], [{ id: catalogue.shopId('grocery') }])
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save restored Item Dish soap'])
  })

  it('reports a new Item by name', async () => {
    const { createItem } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await createItem(fakeDb, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('cleaning'),
      necessity: catalogue.necessitySchema.parse('essential'),
      state: core.stateSchema.parse('enough'),
    })
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save new Item Dish soap'])
  })

  it('reports an edit by the Item name it started from', async () => {
    const { updateItem } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await updateItem(fakeDb, dishSoap, {
      name: 'Washing-up liquid',
      categoryId: dishSoap.categoryId,
      necessity: dishSoap.necessity,
    }, [])
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save changes to Dish soap'])
  })
})

describe('itemsWithBarcode', () => {
  const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape', barcodes: [core.barcode('12345678')] }

  it('returns every Item carrying the barcode, leaving the others', async () => {
    const { itemsWithBarcode } = await import('./items.ts')

    expect(itemsWithBarcode([bandages, bandagesWithBarcodes, tape], core.barcode('12345678'))).toEqual([
      bandagesWithBarcodes,
      tape,
    ])
  })

  it('returns an empty list when no Item carries the barcode', async () => {
    const { itemsWithBarcode } = await import('./items.ts')

    expect(itemsWithBarcode([bandages, bandagesWithBarcodes], core.barcode('4006381333931'))).toEqual([])
  })
})

describe('findDeletedItemByBarcode', () => {
  const coreDoc = (id: string, extra: object = {}) => ({
    id,
    data: () => ({ name: 'Dish soap', state: 'enough', barcodes: ['12345678'], deletedAt, ...extra }),
  })
  const catalogueDoc = { exists: () => true, data: () => ({ categoryId: 'cleaning', necessity: 'essential', deletedAt }) }

  it('returns the deleted Item joined with its catalogue doc', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [coreDoc('dish-soap')] })
    getDocFromCache.mockResolvedValueOnce(catalogueDoc)

    const found = await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))

    expect(where).toHaveBeenCalledWith('barcodes', 'array-contains', '12345678')
    expect(getDocFromCache).toHaveBeenCalledWith({ path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' })
    expect(found).toEqual({
      id: 'dish-soap',
      name: 'Dish soap',
      state: 'enough',
      barcodes: ['12345678'],
      deletedAt,
      categoryId: 'cleaning',
      necessity: 'essential',
      tagIds: [],
    })
  })

  it('picks the most recently deleted Item when several hold the barcode', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({
      docs: [
        coreDoc('old-soap', { deletedAt: { seconds: 1, nanoseconds: 0 } }),
        coreDoc('new-soap', { deletedAt: { seconds: 5, nanoseconds: 0 } }),
        coreDoc('mid-soap', { deletedAt: { seconds: 3, nanoseconds: 0 } }),
      ],
    })
    getDocFromCache.mockResolvedValue(catalogueDoc)

    expect((await findDeletedItemByBarcode(fakeDb, core.barcode('12345678')))?.id).toBe('new-soap')
  })

  it('ignores a live Item', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [coreDoc('dish-soap', { deletedAt: undefined })] })

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
    expect(getDocFromCache).not.toHaveBeenCalled()
  })

  it('is undefined when no Item carries the barcode', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [] })

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
  })

  it('skips an Item whose catalogue doc is missing', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [coreDoc('dish-soap')] })
    getDocFromCache.mockResolvedValueOnce({ exists: () => false, data: () => undefined })

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
  })

  it('skips an Item whose catalogue doc is not in the cache', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [coreDoc('dish-soap')] })
    getDocFromCache.mockRejectedValueOnce(new Error('Failed to get document from cache.'))

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
  })

  it('is undefined when the cached query rejects', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockRejectedValueOnce(new Error('Failed to get documents from cache.'))

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
  })

  it('answers from the cache while the server never answers', async () => {
    const { findDeletedItemByBarcode } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [] })

    expect(await findDeletedItemByBarcode(fakeDb, core.barcode('12345678'))).toBeUndefined()
    expect(getDocs).not.toHaveBeenCalled()
    expect(getDoc).not.toHaveBeenCalled()
  })
})

describe('findBarcodeHolders', () => {
  const barcode = core.barcode('12345678')
  const coreDoc = (id: string, name: string, deleted = false) => ({
    id,
    data: () => ({ name, state: 'out', barcodes: [barcode], ...(deleted ? { deletedAt: { seconds: 1, nanoseconds: 0 } } : {}) }),
  })

  it('returns the live Items and the cached deleted Items carrying the barcode, each once', async () => {
    const { findBarcodeHolders } = await import('./items.ts')
    getDocsFromCache.mockResolvedValueOnce({ docs: [coreDoc('bandages', 'Bandages'), coreDoc('old-tape', 'Old tape', true)] })

    const holders = await findBarcodeHolders(fakeDb, [{ ...bandages, barcodes: [barcode] }], barcode)

    expect(holders).toEqual([
      { id: 'bandages', name: 'Bandages' },
      { id: 'old-tape', name: 'Old tape' },
    ])
  })

  it('is empty when no Item carries it, and when the cache has nothing', async () => {
    const { findBarcodeHolders } = await import('./items.ts')
    getDocsFromCache.mockRejectedValueOnce(new Error('cache miss'))

    expect(await findBarcodeHolders(fakeDb, [bandages], barcode)).toEqual([])
  })
})

describe('attachBarcode', () => {
  const dishSoap = { id: core.itemId('dish-soap'), name: 'Dish soap' }
  const sponge = { id: core.itemId('sponge'), name: 'Sponge' }

  it('writes the barcode to the Item with arrayUnion', async () => {
    const { attachBarcode } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await attachBarcode(fakeDb, dishSoap, '12345678')

    expect(arrayUnion).toHaveBeenCalledWith('12345678')
    expect(batchUpdate).toHaveBeenCalledTimes(1)
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      { barcodes: { kind: 'arrayUnion', values: ['12345678'] } },
    )
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('moves the barcode off the Items it was on, in the same batch', async () => {
    const { attachBarcode } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await attachBarcode(fakeDb, dishSoap, '12345678', [sponge, dishSoap])

    expect(batchUpdate).toHaveBeenCalledTimes(2)
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      { barcodes: { kind: 'arrayUnion', values: ['12345678'] } },
    )
    expect(batchUpdate).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'sponge' },
      { barcodes: { kind: 'arrayRemove', values: ['12345678'] } },
    )
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('rejects a non-GTIN before writing', async () => {
    const { attachBarcode } = await import('./items.ts')

    await expect(attachBarcode(fakeDb, dishSoap, '12345')).rejects.toThrow('Not a Barcode: "12345"')
    await expect(attachBarcode(fakeDb, dishSoap, '1234567A')).rejects.toThrow('Not a Barcode: "1234567A"')

    expect(batchCommit).not.toHaveBeenCalled()
  })

  it('does not wait for the server, so a caller offline is not left waiting', async () => {
    const { attachBarcode } = await import('./items.ts')
    batchCommit.mockReturnValueOnce(new Promise(() => {}))

    await attachBarcode(fakeDb, dishSoap, '12345678')
  })
})

describe('removeBarcode', () => {
  const dishSoap = { id: core.itemId('dish-soap'), name: 'Dish soap' }

  it('writes the removal of that barcode to the Item with arrayRemove', async () => {
    const { removeBarcode } = await import('./items.ts')
    updateDoc.mockResolvedValueOnce(undefined)

    await removeBarcode(fakeDb, dishSoap, core.barcode('12345678'))

    expect(arrayRemove).toHaveBeenCalledWith('12345678')
    expect(updateDoc).toHaveBeenCalledWith(
      { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
      { barcodes: { kind: 'arrayRemove', values: ['12345678'] } },
    )
  })
})

describe('barcode write rejections', () => {
  const dishSoap = { id: core.itemId('dish-soap'), name: 'Dish soap' }

  async function rejections() {
    const { watchWriteRejections } = await import('./writeRejections.ts')
    let latest: string[] = []
    watchWriteRejections((list) => {
      latest = list.map((rejection) => rejection.message)
    })
    return () => latest
  }

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { resetWriteRejections } = await import('./writeRejections.ts')
    resetWriteRejections()
  })

  it('reports an attach the server rejects', async () => {
    const { attachBarcode } = await import('./items.ts')
    const latest = await rejections()
    batchCommit.mockRejectedValueOnce(new Error('permission-denied'))

    await attachBarcode(fakeDb, dishSoap, '12345678')
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save barcode change for Dish soap'])
  })

  it('reports a removal the server rejects', async () => {
    const { removeBarcode } = await import('./items.ts')
    const latest = await rejections()
    updateDoc.mockRejectedValueOnce(new Error('permission-denied'))

    await removeBarcode(fakeDb, dishSoap, core.barcode('12345678'))
    await Promise.resolve()

    expect(latest()).toEqual(['Could not save barcode removal for Dish soap'])
  })
})

describe('softDeleteItem and restoreItem', () => {
  const dishSoap: ItemRecord = {
    id: core.itemId('dish-soap'),
    name: 'Dish soap',
    state: 'enough',
    categoryId: catalogue.categoryId('cleaning'),
    necessity: 'essential',
    tagIds: [],
    shopId: catalogue.shopId('grocery'),
  }

  it('soft-deletes both docs and lowers the Category and Shop counts in one batch, leaving stateHistory alone', async () => {
    const { softDeleteItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await softDeleteItem(fakeDb, dishSoap)

    const stamp = { kind: 'serverTimestamp' }
    expect(batchUpdate.mock.calls).toEqual([
      [{ path: core.ITEMS_COLLECTION, id: 'dish-soap' }, { deletedAt: stamp }],
      [{ path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' }, { deletedAt: stamp }],
      [{ path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' }, { referenceCount: { kind: 'increment', delta: -1 } }],
      [{ path: catalogue.SHOPS_COLLECTION, id: 'grocery' }, { referenceCount: { kind: 'increment', delta: -1 } }],
    ])
    expect(batchSet).not.toHaveBeenCalled()
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('leaves Shop counts alone for an Item without a Shop override', async () => {
    const { softDeleteItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await softDeleteItem(fakeDb, { ...dishSoap, shopId: undefined })

    expect(batchUpdate).toHaveBeenCalledTimes(3)
  })

  it('restores an Item carrying a deleted Tag without touching its tagIds', async () => {
    const { restoreItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await restoreItem(fakeDb, { ...dishSoap, tagIds: [catalogue.tagId('deleted-tag')] }, [{ id: catalogue.categoryId('cleaning') }], [{ id: catalogue.shopId('grocery') }])

    expect(batchCommit).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(batchUpdate.mock.calls)).not.toContain('tagIds')
  })

  it('restores with an edit in one batch, raising the counts of the Category and Shop it names', async () => {
    const { restoreItemWithEdit } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await restoreItemWithEdit(fakeDb, dishSoap, {
      name: 'Dish soap',
      categoryId: catalogue.categoryId('kitchen'),
      necessity: catalogue.necessitySchema.parse('important'),
      shopId: catalogue.shopId('market'),
      removedBarcodes: [core.barcode('12345678')],
    })

    const cleared = { kind: 'deleteField' }
    expect(batchUpdate.mock.calls).toEqual([
      [
        { path: core.ITEMS_COLLECTION, id: 'dish-soap' },
        {
          deletedAt: cleared,
          name: 'Dish soap',
          brandNote: cleared,
          barcodes: { kind: 'arrayRemove', values: ['12345678'] },
        },
      ],
      [
        { path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' },
        { deletedAt: cleared, categoryId: 'kitchen', necessity: 'important', shopId: 'market' },
      ],
      [{ path: catalogue.CATEGORIES_COLLECTION, id: 'kitchen' }, { referenceCount: { kind: 'increment', delta: 1 } }],
      [{ path: catalogue.SHOPS_COLLECTION, id: 'market' }, { referenceCount: { kind: 'increment', delta: 1 } }],
    ])
    expect(JSON.stringify(batchUpdate.mock.calls)).not.toContain('stateHistory')
    expect(batchCommit).toHaveBeenCalledTimes(1)
  })

  it('refuses to restore onto a Shop that is no longer live, writing nothing and saying so in the banner', async () => {
    const { restoreItem } = await import('./items.ts')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const latest = await rejections()

    await restoreItem(fakeDb, dishSoap, [{ id: catalogue.categoryId('cleaning') }], [{ id: catalogue.shopId('market') }])

    expect(writeBatch).not.toHaveBeenCalled()
    expect(latest()).toEqual(['Could not restore Dish soap: Its Shop has been deleted'])
  })

  it('refuses to restore onto a Category that is no longer live, writing nothing and saying so in the banner', async () => {
    const { restoreItem } = await import('./items.ts')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const latest = await rejections()

    await restoreItem(fakeDb, dishSoap, [{ id: catalogue.categoryId('kitchen') }], [{ id: catalogue.shopId('grocery') }])

    expect(writeBatch).not.toHaveBeenCalled()
    expect(latest()).toEqual(['Could not restore Dish soap: Its Category has been deleted'])
  })

  it('restores by clearing deletedAt and raising the counts back', async () => {
    const { restoreItem } = await import('./items.ts')
    batchCommit.mockResolvedValueOnce(undefined)

    await restoreItem(fakeDb, dishSoap, [{ id: catalogue.categoryId('cleaning') }], [{ id: catalogue.shopId('grocery') }])

    const cleared = { kind: 'deleteField' }
    expect(batchUpdate.mock.calls).toEqual([
      [{ path: core.ITEMS_COLLECTION, id: 'dish-soap' }, { deletedAt: cleared }],
      [{ path: catalogue.CATALOGUE_ITEMS_COLLECTION, id: 'dish-soap' }, { deletedAt: cleared }],
      [{ path: catalogue.CATEGORIES_COLLECTION, id: 'cleaning' }, { referenceCount: { kind: 'increment', delta: 1 } }],
      [{ path: catalogue.SHOPS_COLLECTION, id: 'grocery' }, { referenceCount: { kind: 'increment', delta: 1 } }],
    ])
    expect(JSON.stringify(batchUpdate.mock.calls)).not.toContain('stateHistory')
  })
})
