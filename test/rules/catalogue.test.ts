// @vitest-environment node
import { readFileSync } from 'node:fs'
import { doc, getDoc, increment, setDoc, waitForPendingWrites, writeBatch, type Firestore } from 'firebase/firestore'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { catalogue, core } from 'data-platform'
import { deleteShop, restoreShop } from '../../src/catalogue/shops.ts'
import { attachBarcode, createItem, setItemState, updateItem, restoreItem, restoreItemWithEdit, softDeleteItem, type ItemRecord } from '../../src/catalogue/items.ts'
import { resetWriteRejections, watchWriteRejections } from '../../src/catalogue/writeRejections.ts'
import { useRejectedMessages } from './rejectedMessages.ts'
import { CategoryInUseError, deleteCategory, restoreCategory, type CategoryRecord } from '../../src/catalogue/categories.ts'

const alice = core.uid('alice')

let testEnv: RulesTestEnvironment

const rejected = useRejectedMessages()

/**
 * `RulesTestContext.firestore()` is typed as the compat SDK's `Firestore`, but the object it
 * returns bridges to the modular SDK too (the JS SDK's modular functions unwrap a compat
 * instance's delegate).
 */
function dbFor(context: RulesTestContext): Firestore {
  return context.firestore() as unknown as Firestore
}

/** Seeds `alice` as a Household member, bypassing rules. */
async function seedMember(): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(core.memberDocPath(alice)).set({
      email: core.email('alice@example.com'),
      addedAt: new Date(),
    })
  })
}

/** Seeds a Pharmacy Shop and a Medicine Category defaulting to it, bypassing rules. */
async function seedPharmacyAndMedicine(references: { shopReferences: number; categoryReferences: number }): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/pharmacy`).set({
      name: 'Pharmacy',
      referenceCount: references.shopReferences,
    })
    await context.firestore().doc(`${catalogue.CATEGORIES_COLLECTION}/medicine`).set({
      name: 'Medicine',
      defaultShopId: 'pharmacy',
      referenceCount: references.categoryReferences,
    })
  })
}

const medicine = catalogue.categoryId('medicine')
const cleaning = catalogue.categoryId('cleaning')
const bandages: ItemRecord = {
  id: core.itemId('bandages'),
  name: 'Bandages',
  state: 'enough',
  categoryId: medicine,
  necessity: 'essential',
  tagIds: [],
}

/** The `stateHistory` entries of Item `id` as the server holds them, bypassing the rules and the client's cache. */
async function serverStateHistory(id: core.ItemId): Promise<Record<string, unknown>[]> {
  let entries: Record<string, unknown>[] = []
  await testEnv.withSecurityRulesDisabled(async (context) => {
    entries = (await context.firestore().collection(core.stateHistoryCollectionPath(id)).get()).docs.map((entry) => entry.data())
  })
  return entries
}

/** Waits for a queued write to bring a Category's referenceCount on the server to `count`. */
async function waitForServerCategoryCount(id: catalogue.CategoryId, count: number): Promise<void> {
  await vi.waitFor(async () =>
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${id}`))?.referenceCount).toBe(count),
  )
}

/** Seeds a Cleaning Category beside Medicine, defaulting to the Pharmacy Shop, bypassing rules. */
async function seedCleaning(): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context
      .firestore()
      .doc(`${catalogue.CATEGORIES_COLLECTION}/${cleaning}`)
      .set({ name: 'Cleaning', defaultShopId: 'pharmacy', referenceCount: 0 })
  })
}

/** Seeds `item` in its Category, with `barcodes`, bypassing rules. */
async function seedItem(item: ItemRecord, barcodes: string[] = []): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore()
    await firestore.doc(`${core.ITEMS_COLLECTION}/${item.id}`).set({
      name: item.name,
      state: item.state,
      ...(barcodes.length ? { barcodes } : {}),
    })
    await firestore
      .doc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${item.id}`)
      .set({ categoryId: item.categoryId, necessity: item.necessity, tagIds: item.tagIds })
  })
}

/** The same rules path the Firestore emulator itself loads, per `firebase.json`. */
function rulesPath(): string {
  const { firestore } = JSON.parse(readFileSync('firebase.json', 'utf8')) as { firestore: { rules: string } }
  return firestore.rules
}

/** A document as the server holds it, bypassing the rules and the client's cache. */
async function serverDoc(path: string) {
  let data: Record<string, unknown> | undefined
  await testEnv.withSecurityRulesDisabled(async (context) => {
    data = (await context.firestore().doc(path).get()).data()
  })
  return data
}

/** Waits for a queued write to reach the server, since the Shop writes resolve before it does. */
async function waitForServerDoc(id: string, predicate: (data: Record<string, unknown> | undefined) => boolean) {
  await vi.waitFor(async () => expect(predicate(await serverDoc(`${catalogue.SHOPS_COLLECTION}/${id}`))).toBe(true))
}

beforeAll(async () => {
  const projectId = process.env.GCLOUD_PROJECT
  if (!projectId) {
    throw new Error('GCLOUD_PROJECT is not set; run this suite through `npm run test:rules`')
  }
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: readFileSync(rulesPath(), 'utf8'),
    },
  })
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  await seedMember()
})

afterAll(async () => {
  await testEnv.cleanup()
})

describe('Shop writes against the real rules', () => {
  it('accepts a new Shop that starts unreferenced', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))

    await assertSucceeds(
      setDoc(doc(db, catalogue.SHOPS_COLLECTION, 'pharmacy'), { name: 'Pharmacy', referenceCount: 0 }),
    )
  })

  it('denies a new Shop that claims to already be referenced', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))

    await assertFails(
      setDoc(doc(db, catalogue.SHOPS_COLLECTION, 'pharmacy'), { name: 'Pharmacy', referenceCount: 1 }),
    )
  })
})

describe('deleteShop against the real rules', () => {
  const pharmacyRecord = { id: catalogue.shopId('pharmacy'), name: 'Pharmacy', referenceCount: 0 }

  it('soft-deletes a Shop with no dependents, and restoreShop brings it back', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/pharmacy`).set({
        name: 'Pharmacy',
        referenceCount: 0,
      })
    })

    await deleteShop(db, pharmacyRecord, { categories: 0, items: 0 })
    await waitForServerDoc('pharmacy', (data) => data?.deletedAt !== undefined)

    await restoreShop(db, pharmacyRecord)
    await waitForServerDoc('pharmacy', (data) => data !== undefined && data.deletedAt === undefined)
  })

  it('reports to the write-rejection banner and leaves the Shop live while a Category still defaults to it, independent of the local cache', async () => {
    resetWriteRejections()
    let latest: string[] = []
    watchWriteRejections((list) => {
      latest = list.map((rejection) => rejection.message)
    })
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/pharmacy`).set({
        name: 'Pharmacy',
        referenceCount: 1,
      })
    })

    await deleteShop(db, pharmacyRecord, { categories: 0, items: 0 })

    await vi.waitFor(() => expect(latest).toEqual(['Could not save deleted Shop Pharmacy']))
    const data = await serverDoc(`${catalogue.SHOPS_COLLECTION}/pharmacy`)
    expect(data?.deletedAt).toBeUndefined()
  })
})

describe('Category writes against the real rules', () => {
  it('accepts a new Category that starts unreferenced and bumps its default Shop in the same batch', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/pharmacy`).set({
        name: 'Pharmacy',
        referenceCount: 0,
      })
    })

    const batch = writeBatch(db)
    batch.set(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'), {
      name: 'Medicine',
      defaultShopId: 'pharmacy',
      referenceCount: 0,
    })
    batch.update(doc(db, catalogue.SHOPS_COLLECTION, 'pharmacy'), { referenceCount: increment(1) })

    await assertSucceeds(batch.commit())
  })

  it('denies a new Category that skips bumping its default Shop in the same batch', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/pharmacy`).set({
        name: 'Pharmacy',
        referenceCount: 0,
      })
    })

    await assertFails(
      setDoc(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'), {
        name: 'Medicine',
        defaultShopId: 'pharmacy',
        referenceCount: 0,
      }),
    )
  })
})

describe('deleteCategory against the real rules', () => {
  const medicine: CategoryRecord = {
    id: catalogue.categoryId('medicine'),
    name: 'Medicine',
    defaultShopId: catalogue.shopId('pharmacy'),
    referenceCount: 0,
  }

  it("soft-deletes a Category with no dependents and drops its default Shop's reference", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 0 })

    await expect(deleteCategory(db, medicine)).resolves.toBeUndefined()
    await waitForPendingWrites(db)
    const categorySnapshot = await getDoc(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'))
    expect(categorySnapshot.data()?.deletedAt).toBeDefined()
    const shopSnapshot = await getDoc(doc(db, catalogue.SHOPS_COLLECTION, 'pharmacy'))
    expect(shopSnapshot.data()?.referenceCount).toBe(0)
  })

  it("restores a soft-deleted Category and raises its default Shop's reference back", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 0 })
    await deleteCategory(db, medicine)
    await waitForPendingWrites(db)

    await restoreCategory(db, medicine, [{ id: catalogue.shopId('pharmacy') }])
    await waitForPendingWrites(db)

    const categorySnapshot = await getDoc(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'))
    expect(categorySnapshot.data()?.deletedAt).toBeUndefined()
    const shopSnapshot = await getDoc(doc(db, catalogue.SHOPS_COLLECTION, 'pharmacy'))
    expect(shopSnapshot.data()?.referenceCount).toBe(1)
  })

  it('refuses up front with CategoryInUseError when the cached referenceCount is above 0', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 1 })

    await expect(deleteCategory(db, { ...medicine, referenceCount: 1 })).rejects.toBeInstanceOf(CategoryInUseError)
    const categorySnapshot = await getDoc(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'))
    expect(categorySnapshot.data()?.deletedAt).toBeUndefined()
  })

  it('has the rules refuse a stale-cache delete while an Item still belongs to it, and shows it in the banner', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 1 })
    await deleteCategory(db, medicine)
    await vi.waitFor(() => expect(rejected()).toEqual(['Could not save deleted Category Medicine']))
    const categorySnapshot = await getDoc(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'))
    expect(categorySnapshot.data()?.deletedAt).toBeUndefined()
  })

  it("has the rules refuse the restore of a stale-cache delete they refused, leaving the default Shop's reference count unchanged", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 1 })
    await deleteCategory(db, medicine)
    await restoreCategory(db, medicine, [{ id: medicine.defaultShopId }])
    await vi.waitFor(() =>
      expect(rejected()).toEqual(['Could not save deleted Category Medicine', 'Could not save restored Category Medicine']),
    )

    const shop = await serverDoc(`${catalogue.SHOPS_COLLECTION}/pharmacy`)
    expect(shop?.referenceCount).toBe(1)
  })
})

describe('CatalogueItem writes against the real rules', () => {
  it('accepts a new CatalogueItem that bumps its Category in the same batch', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 0 })

    const batch = writeBatch(db)
    batch.set(doc(db, catalogue.CATALOGUE_ITEMS_COLLECTION, 'bandages'), {
      categoryId: 'medicine',
      necessity: 'essential',
    })
    batch.update(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'), { referenceCount: increment(1) })

    await assertSucceeds(batch.commit())
  })

  it('denies a new CatalogueItem that skips bumping its Category in the same batch', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.CATEGORIES_COLLECTION}/medicine`).set({
        name: 'Medicine',
        defaultShopId: 'pharmacy',
        referenceCount: 0,
      })
    })

    await assertFails(
      setDoc(doc(db, catalogue.CATALOGUE_ITEMS_COLLECTION, 'bandages'), {
        categoryId: 'medicine',
        necessity: 'essential',
      }),
    )
  })

  it('moves the Category referenceCount by one each way when a CatalogueItem changes Category', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 2, categoryReferences: 1 })
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.CATEGORIES_COLLECTION}/cleaning`).set({
        name: 'Cleaning',
        defaultShopId: 'pharmacy',
        referenceCount: 0,
      })
      await context.firestore().doc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/bandages`).set({
        categoryId: 'medicine',
        necessity: 'essential',
      })
    })

    const batch = writeBatch(db)
    batch.update(doc(db, catalogue.CATALOGUE_ITEMS_COLLECTION, 'bandages'), {
      categoryId: 'cleaning',
      necessity: 'essential',
    })
    batch.update(doc(db, catalogue.CATEGORIES_COLLECTION, 'medicine'), { referenceCount: increment(-1) })
    batch.update(doc(db, catalogue.CATEGORIES_COLLECTION, 'cleaning'), { referenceCount: increment(1) })

    await assertSucceeds(batch.commit())
  })

  it('denies moving a CatalogueItem to a new Category without adjusting both referenceCounts', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.CATEGORIES_COLLECTION}/medicine`).set({
        name: 'Medicine',
        defaultShopId: 'pharmacy',
        referenceCount: 1,
      })
      await context.firestore().doc(`${catalogue.CATEGORIES_COLLECTION}/cleaning`).set({
        name: 'Cleaning',
        defaultShopId: 'pharmacy',
        referenceCount: 0,
      })
      await context.firestore().doc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/bandages`).set({
        categoryId: 'medicine',
        necessity: 'essential',
      })
    })

    await assertFails(
      setDoc(doc(db, catalogue.CATALOGUE_ITEMS_COLLECTION, 'bandages'), {
        categoryId: 'cleaning',
        necessity: 'essential',
      }),
    )
  })
})

describe('Item soft-delete and restore against the real rules', () => {
  const pharmacy = catalogue.shopId('pharmacy')
  const pharmacyBandages: ItemRecord = { ...bandages, shopId: pharmacy }
  const stateHistoryPath = core.stateHistoryCollectionPath(pharmacyBandages.id)

  /** Seeds a live `bandages` Item in Medicine with a Pharmacy override, plus one `stateHistory` entry, bypassing rules. */
  async function seedBandages(): Promise<void> {
    await seedPharmacyAndMedicine({ shopReferences: 1, categoryReferences: 1 })
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const firestore = context.firestore()
      await firestore.doc(`${core.ITEMS_COLLECTION}/${pharmacyBandages.id}`).set({ name: pharmacyBandages.name, state: pharmacyBandages.state })
      await firestore
        .doc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${pharmacyBandages.id}`)
        .set({ categoryId: pharmacyBandages.categoryId, necessity: pharmacyBandages.necessity, shopId: pharmacyBandages.shopId })
      await firestore.collection(stateHistoryPath).doc('entry').set({ state: 'enough', at: new Date() })
    })
  }

  /** Seeds the live `bandages` Item and soft-deletes it, waiting until its Shop's referenceCount has dropped on the server. */
  async function seedSoftDeletedBandages(db: Firestore): Promise<void> {
    await seedBandages()
    await softDeleteItem(db, pharmacyBandages)
    await waitForServerDoc(pharmacy, (data) => data?.referenceCount === 0)
  }

  it("soft-deletes an Item with one shared deletedAt and lowers its Category's and Shop's referenceCount by 1, leaving stateHistory alone", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedBandages()
    const historyBefore = await serverStateHistory(pharmacyBandages.id)

    await softDeleteItem(db, pharmacyBandages)
    await waitForServerDoc(pharmacy, (data) => data?.referenceCount === 0)

    const coreItem = await serverDoc(`${core.ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    const catalogueItem = await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    expect(coreItem?.deletedAt).toBeDefined()
    expect(catalogueItem?.deletedAt).toEqual(coreItem?.deletedAt)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${pharmacyBandages.categoryId}`))?.referenceCount).toBe(0)
    expect(await serverStateHistory(pharmacyBandages.id)).toEqual(historyBefore)
    expect(rejected()).toEqual([])
  })

  it("restores a soft-deleted Item, clearing deletedAt on both docs and raising its Category's and Shop's referenceCount by 1", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedSoftDeletedBandages(db)

    await restoreItem(db, pharmacyBandages, [{ id: pharmacyBandages.categoryId }], [{ id: pharmacy }])
    await waitForServerDoc(pharmacy, (data) => data?.referenceCount === 1)

    const coreItem = await serverDoc(`${core.ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    const catalogueItem = await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    expect(coreItem).toMatchObject({ name: pharmacyBandages.name })
    expect(coreItem?.deletedAt).toBeUndefined()
    expect(catalogueItem).toMatchObject({ categoryId: pharmacyBandages.categoryId })
    expect(catalogueItem?.deletedAt).toBeUndefined()
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${pharmacyBandages.categoryId}`))?.referenceCount).toBe(1)
    expect(rejected()).toEqual([])
  })

  it("restores a soft-deleted Item into a different live Category, raising only the new Category's referenceCount", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedBandages()
    await seedCleaning()
    await softDeleteItem(db, pharmacyBandages)
    await waitForServerDoc(pharmacy, (data) => data?.referenceCount === 0)

    await restoreItemWithEdit(db, pharmacyBandages, {
      name: pharmacyBandages.name,
      categoryId: cleaning,
      necessity: pharmacyBandages.necessity,
      shopId: pharmacyBandages.shopId,
    })
    await waitForServerDoc(pharmacy, (data) => data?.referenceCount === 1)

    const catalogueItem = await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    expect(catalogueItem?.categoryId).toBe(cleaning)
    expect(catalogueItem?.deletedAt).toBeUndefined()
    const coreItem = await serverDoc(`${core.ITEMS_COLLECTION}/${pharmacyBandages.id}`)
    expect(coreItem).toMatchObject({ name: pharmacyBandages.name })
    expect(coreItem?.deletedAt).toBeUndefined()
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${cleaning}`))?.referenceCount).toBe(1)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${pharmacyBandages.categoryId}`))?.referenceCount).toBe(0)
    expect(rejected()).toEqual([])
  })

  it("has the rules refuse a restore whose Shop override was soft-deleted since, and shows it in the banner", async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedSoftDeletedBandages(db)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(`${catalogue.SHOPS_COLLECTION}/${pharmacy}`).update({ deletedAt: new Date() })
    })

    // A stale Shop list, as a client that has not yet seen the Shop's deletion would hold.
    await restoreItem(db, pharmacyBandages, [{ id: pharmacyBandages.categoryId }], [{ id: pharmacy }])

    await vi.waitFor(() => expect(rejected()).toEqual(['Could not save restored Item Bandages']))
    expect((await serverDoc(`${core.ITEMS_COLLECTION}/${pharmacyBandages.id}`))?.deletedAt).toBeDefined()
    expect((await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${pharmacyBandages.id}`))?.deletedAt).toBeDefined()
    expect((await serverDoc(`${catalogue.SHOPS_COLLECTION}/${pharmacy}`))?.referenceCount).toBe(0)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${pharmacyBandages.categoryId}`))?.referenceCount).toBe(0)
  })
})

describe('Item create, edit, State change and Barcode attach against the real rules', () => {
  const pharmacy = catalogue.shopId('pharmacy')
  const mallory = core.uid('mallory')

  /** The Items in the server's core `items` collection, bypassing the rules and the client's cache. */
  async function serverItems(): Promise<Record<string, unknown>[]> {
    let items: Record<string, unknown>[] = []
    await testEnv.withSecurityRulesDisabled(async (context) => {
      items = (await context.firestore().collection(core.ITEMS_COLLECTION).get()).docs.map((entry) => entry.data())
    })
    return items
  }

  /** The docs in the server's `catalogueItems` collection, bypassing the rules and the client's cache. */
  async function serverCatalogueItems(): Promise<Record<string, unknown>[]> {
    let items: Record<string, unknown>[] = []
    await testEnv.withSecurityRulesDisabled(async (context) => {
      items = (await context.firestore().collection(catalogue.CATALOGUE_ITEMS_COLLECTION).get()).docs.map((entry) => entry.data())
    })
    return items
  }

  let consoleError: MockInstance<typeof console.error>
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    consoleError.mockRestore()
  })

  /** Waits for the banner to show exactly `message`, and for the logged cause to be the rules' `permission-denied`. */
  async function expectRulesRefusal(message: string): Promise<void> {
    await vi.waitFor(() => expect(rejected()).toEqual([message]))
    expect(consoleError).toHaveBeenCalledWith(message, expect.objectContaining({ code: 'permission-denied' }))
  }

  it('creates an Item for a Member: both docs exist and the Category referenceCount is bumped', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 0 })

    const id = await createItem(db, { name: 'Bandages', categoryId: medicine, necessity: 'essential', state: 'enough' })
    await waitForServerCategoryCount(medicine, 1)

    expect(await serverDoc(`${core.ITEMS_COLLECTION}/${id}`)).toMatchObject({ name: 'Bandages', state: 'enough' })
    expect(await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${id}`)).toMatchObject({
      categoryId: medicine,
      necessity: 'essential',
    })
    expect(rejected()).toEqual([])
  })

  it('reports a write rejection and creates nothing when a non-member creates an Item', async () => {
    const db = dbFor(testEnv.authenticatedContext(mallory))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 0 })

    await createItem(db, { name: 'Bandages', categoryId: medicine, necessity: 'essential', state: 'enough' })

    await expectRulesRefusal('Could not save new Item Bandages')
    expect(await serverItems()).toEqual([])
    expect(await serverCatalogueItems()).toEqual([])
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${medicine}`))?.referenceCount).toBe(0)
  })

  /** Seeds Medicine with one Item, `bandages`, and an empty Cleaning Category, bypassing rules. */
  async function seedBandagesAndCleaning(): Promise<void> {
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 1 })
    await seedCleaning()
    await seedItem(bandages)
  }

  const moveToCleaning = {
    name: 'Bandages',
    categoryId: cleaning,
    necessity: 'essential',
  } as const
  const categoryDefaults = [
    { id: medicine, defaultShopId: pharmacy },
    { id: cleaning, defaultShopId: pharmacy },
  ]

  it('has a Member edit an Item and move it to another Category, moving both referenceCounts', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedBandagesAndCleaning()

    await updateItem(db, bandages, { ...moveToCleaning, name: 'Plasters', brandNote: 'Sterile' }, categoryDefaults)
    await waitForServerCategoryCount(cleaning, 1)

    expect(await serverDoc(`${core.ITEMS_COLLECTION}/${bandages.id}`)).toMatchObject({
      name: 'Plasters',
      brandNote: 'Sterile',
    })
    expect((await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${bandages.id}`))?.categoryId).toBe(cleaning)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${medicine}`))?.referenceCount).toBe(0)
    expect(rejected()).toEqual([])
  })

  it('reports a write rejection and changes nothing when a non-member edits and moves an Item', async () => {
    const db = dbFor(testEnv.authenticatedContext(mallory))
    await seedBandagesAndCleaning()

    await updateItem(db, bandages, { ...moveToCleaning, name: 'Plasters' }, categoryDefaults)

    await expectRulesRefusal('Could not save changes to Bandages')
    expect((await serverDoc(`${core.ITEMS_COLLECTION}/${bandages.id}`))?.name).toBe('Bandages')
    expect((await serverDoc(`${catalogue.CATALOGUE_ITEMS_COLLECTION}/${bandages.id}`))?.categoryId).toBe(medicine)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${medicine}`))?.referenceCount).toBe(1)
    expect((await serverDoc(`${catalogue.CATEGORIES_COLLECTION}/${cleaning}`))?.referenceCount).toBe(0)
  })

  it('has a Member mark an Item out, changing its state and appending a stateHistory entry', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 1 })
    await seedItem(bandages)

    await setItemState(db, bandages, 'out')
    await vi.waitFor(async () => expect(await serverStateHistory(bandages.id)).toHaveLength(1))

    expect((await serverDoc(`${core.ITEMS_COLLECTION}/${bandages.id}`))?.state).toBe('out')
    expect(await serverStateHistory(bandages.id)).toMatchObject([{ state: 'out' }])
    expect(rejected()).toEqual([])
  })

  it('reports a write rejection and leaves the state and history alone when a non-member marks an Item out', async () => {
    const db = dbFor(testEnv.authenticatedContext(mallory))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 1 })
    await seedItem(bandages)

    await setItemState(db, bandages, 'out')

    await expectRulesRefusal('Could not save State change for Bandages')
    expect((await serverDoc(`${core.ITEMS_COLLECTION}/${bandages.id}`))?.state).toBe('enough')
    expect(await serverStateHistory(bandages.id)).toEqual([])
  })

  const movedBarcode = '5012345678900'
  const keptBarcode = '4006381333931'
  const holder: ItemRecord = { ...bandages, id: core.itemId('plasters'), name: 'Plasters' }

  /** The Barcodes the server holds on an Item's core doc, bypassing the rules and the client's cache. */
  async function serverBarcodes(id: core.ItemId): Promise<unknown> {
    return (await serverDoc(`${core.ITEMS_COLLECTION}/${id}`))?.barcodes
  }

  it('has a Member attach a Barcode, taking it off the Item that held it', async () => {
    const db = dbFor(testEnv.authenticatedContext(alice))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 2 })
    await seedItem(bandages)
    await seedItem(holder, [movedBarcode, keptBarcode])

    await attachBarcode(db, bandages, movedBarcode, [holder])
    await vi.waitFor(async () => expect(await serverBarcodes(bandages.id)).toEqual([movedBarcode]))

    expect(await serverBarcodes(holder.id)).toEqual([keptBarcode])
    expect(rejected()).toEqual([])
  })

  it('reports a write rejection and leaves both Items alone when a non-member attaches a Barcode held elsewhere', async () => {
    const db = dbFor(testEnv.authenticatedContext(mallory))
    await seedPharmacyAndMedicine({ shopReferences: 0, categoryReferences: 2 })
    await seedItem(bandages)
    await seedItem(holder, [movedBarcode, keptBarcode])

    await attachBarcode(db, bandages, movedBarcode, [holder])

    await expectRulesRefusal('Could not save barcode change for Bandages')
    expect(await serverBarcodes(bandages.id)).toBeUndefined()
    expect(await serverBarcodes(holder.id)).toEqual([movedBarcode, keptBarcode])
  })
})
