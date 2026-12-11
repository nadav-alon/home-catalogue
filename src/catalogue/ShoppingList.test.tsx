import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue, core, recipes as recipesApi } from 'data-platform'
import { ShoppingList } from './ShoppingList.tsx'
import { LiveCatalogueProvider, realWatchers, type CatalogueWatchers } from './liveCatalogue.tsx'
import { choose } from '../testing/select.ts'
import { declaration, tokenUsage, tokenValue } from '../testing/css.ts'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import type { ItemRecord } from './items.ts'
import type { CategoryRecord } from './categories.ts'
import type { ShopRecord } from './shops.ts'
import type { AisleRecord } from './aisles.ts'
import type { StoreRecord } from './stores.ts'
import type { TagRecord } from './tags.ts'
import { fakeRecipes, type FakeRecipes } from './recipesFake.ts'
import type { RecipeRecord } from './recipes.ts'
import { nextTask } from '../testing/nextTask.ts'
import { resetHash } from '../testing/hash.ts'
import { bandages, cleaning, grocery, medicine, pharmacy } from './testFixtures.ts'

const exportShoppingList = vi.fn()
vi.mock('../export/exportShoppingList.ts', () => ({
  exportShoppingList: (groups: unknown, neededBy: unknown, date: unknown) => exportShoppingList(groups, neededBy, date),
}))
const watchItems = vi.fn()
const setItemState = vi.fn()
const findBarcodeHolders = vi.fn()
const attachBarcode = vi.fn()
const createItem = vi.fn()
const findDeletedItemByBarcode = vi.fn()
const restoreItem = vi.fn()
const restoreItemWithEdit = vi.fn()
vi.mock('./items.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./items.ts')>()),
  watchItems: (db: unknown, cb: unknown) => watchItems(db, cb),
  setItemState: (db: unknown, item: unknown, state: unknown) => setItemState(db, item, state),
  findBarcodeHolders: (...args: unknown[]) => findBarcodeHolders(...args),
  attachBarcode: (...args: unknown[]) => attachBarcode(...args),
  createItem: (db: unknown, input: unknown) => createItem(db, input),
  findDeletedItemByBarcode: (db: unknown, barcode: unknown) => findDeletedItemByBarcode(db, barcode),
  restoreItem: (db: unknown, item: unknown, categories: unknown, shops: unknown) => restoreItem(db, item, categories, shops),
  restoreItemWithEdit: (db: unknown, item: unknown, edit: unknown) => restoreItemWithEdit(db, item, edit),
}))

const watchCategories = vi.fn()
vi.mock('./categories.ts', () => ({
  watchCategories: (db: unknown, cb: unknown) => watchCategories(db, cb),
}))

const watchShops = vi.fn()
vi.mock('./shops.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shops.ts')>()),
  watchShops: (db: unknown, cb: unknown) => watchShops(db, cb),
}))

const watchAisles = vi.fn()
const createAisle = vi.fn()
vi.mock('./aisles.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./aisles.ts')>()),
  watchAisles: (db: unknown, cb: unknown) => watchAisles(db, cb),
  createAisle: (db: unknown, name: unknown) => createAisle(db, name),
}))

const watchStores = vi.fn()
vi.mock('./stores.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./stores.ts')>()),
  watchStores: (db: unknown, cb: unknown) => watchStores(db, cb),
}))

const watchTags = vi.fn()
const createTag = vi.fn()
vi.mock('./tags.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tags.ts')>()),
  watchTags: (db: unknown, cb: unknown) => watchTags(db, cb),
  createTag: (db: unknown, name: unknown) => createTag(db, name),
}))

const watchRecipeIngredientShop = vi.fn()
const setIngredientBought = vi.fn()
vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  watchRecipeIngredientShop: (...args: unknown[]) => watchRecipeIngredientShop(...args),
  setIngredientBought: (...args: unknown[]) => setIngredientBought(...args),
}))

let recipes: FakeRecipes

const fakeDb = { name: 'fake-db' } as unknown as Firestore

/** The real watchers, with Recipes behind the fake. */
const testWatchers: CatalogueWatchers = {
  ...realWatchers,
  recipes: (db, callback) => recipes.watch(db, callback),
}

/** The Shopping list under the live catalogue it reads from, with the mocked listeners and the fake Recipes behind it. */
function ShoppingListOnLiveCatalogue() {
  return (
    <LiveCatalogueProvider db={fakeDb} watchers={testWatchers}>
      <ShoppingList db={fakeDb} />
    </LiveCatalogueProvider>
  )
}

afterEach(resetHash)

beforeEach(() => {
  recipes = fakeRecipes()
  watchItems.mockReset()
  setItemState.mockReset().mockResolvedValue(undefined)
  findBarcodeHolders.mockReset().mockResolvedValue([])
  attachBarcode.mockReset().mockResolvedValue(undefined)
  createItem.mockReset().mockResolvedValue(undefined)
  findDeletedItemByBarcode.mockReset().mockResolvedValue(undefined)
  restoreItem.mockReset().mockResolvedValue(undefined)
  restoreItemWithEdit.mockReset().mockResolvedValue(undefined)
  watchCategories.mockReset()
  watchShops.mockReset()
  watchTags.mockReset().mockImplementation((_db: unknown, cb: (tags: TagRecord[]) => void) => {
    cb([])
    return vi.fn()
  })
  createTag.mockReset()
  watchAisles.mockReset().mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
    cb([])
    return vi.fn()
  })
  createAisle.mockReset()
  watchStores.mockReset().mockImplementation((_db: unknown, cb: (stores: StoreRecord[]) => void) => {
    cb([])
    return vi.fn()
  })
  watchRecipeIngredientShop.mockReset().mockImplementation((_db: unknown, cb: (shopId: catalogue.ShopId | undefined) => void) => {
    cb(undefined)
    return vi.fn()
  })
  setIngredientBought.mockReset().mockResolvedValue(undefined)
  localStorage.clear()
  resetSnackbar()
})

function renderWith(items: ItemRecord[], categories: CategoryRecord[], shops: ShopRecord[]) {
  watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
    cb(items)
    return vi.fn()
  })
  watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
    cb(categories)
    return vi.fn()
  })
  watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
    cb(shops)
    return vi.fn()
  })
  return render(
    <TopAppBar title="Shopping list">
      <ShoppingListOnLiveCatalogue />
    </TopAppBar>,
  )
}

function wantedRecipeNeeding(itemId: string, wanted = true): RecipeRecord {
  return {
    id: recipesApi.recipeId('party'),
    title: 'Party',
    ingredients: [{ name: 'Candles', itemId: core.itemId(itemId) }],
    prepSteps: [],
    steps: [],
    ...(wanted ? { wanted: true } : {}),
  }
}

describe('ShoppingList', () => {
  it('lists Items at running low or out, grouped by resolved Shop', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    const soap: ItemRecord = {
      id: core.itemId('soap'),
      name: 'Dish soap',
      state: 'running low',
      categoryId: cleaning.id,
      necessity: 'important',
      tagIds: [],
    }
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    const pharmacyGroup = screen.getByRole('heading', { name: 'Pharmacy' }).closest('div')
    const groceryGroup = screen.getByRole('heading', { name: 'Grocery' }).closest('div')
    if (pharmacyGroup === null || groceryGroup === null) throw new Error('group not found')

    expect(within(pharmacyGroup).getByText('Bandages')).toBeInTheDocument()
    expect(within(pharmacyGroup).queryByText('Dish soap')).not.toBeInTheDocument()
    expect(within(groceryGroup).getByText('Dish soap')).toBeInTheDocument()
    expect(within(groceryGroup).queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('titles each Shop group with a level 2 heading, under the top app bar title', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.getByRole('heading', { level: 2, name: 'Pharmacy' })).toHaveClass('ui-section-heading')
    expect(screen.getByRole('heading', { level: 2, name: 'Pharmacy' })).not.toHaveClass('ui-section-heading--subhead')
  })

  it('groups an Item under its own Shop override instead of its Category default', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
      shopId: grocery.id,
    }
    renderWith([bandages], [medicine], [pharmacy, grocery])

    const groceryGroup = screen.getByRole('heading', { name: 'Grocery' }).closest('div')
    if (groceryGroup === null) throw new Error('group not found')

    expect(within(groceryGroup).getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pharmacy' })).not.toBeInTheDocument()
  })

  it('leaves out an Item that is enough', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'enough',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('shows an empty state when no Item is pending', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'enough',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.getByRole('heading', { name: 'You have enough of everything' })).toBeInTheDocument()
  })

  it('shows the AlertBanner above the list from the same Items', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.getByRole('alert')).toHaveTextContent('1 urgent Item')
    expect(watchItems).toHaveBeenCalledTimes(1)
  })

  it('does not show the empty state before the first snapshot of Items arrives', () => {
    watchItems.mockReturnValue(vi.fn())
    watchCategories.mockReturnValue(vi.fn())
    watchShops.mockReturnValue(vi.fn())
    render(<ShoppingListOnLiveCatalogue />)

    expect(screen.queryByRole('heading', { name: 'You have enough of everything' })).toBeNull()
  })

  it('does not show the empty state while an Item is pending', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.queryByRole('heading', { name: 'You have enough of everything' })).toBeNull()
  })

  it('leaves out a Shop with no pending Items', () => {
    renderWith([], [medicine], [pharmacy, grocery])

    expect(screen.queryByRole('heading', { name: 'Pharmacy' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Grocery' })).not.toBeInTheDocument()
  })

  it('flags a running low Item as running low', () => {
    const soap: ItemRecord = {
      id: core.itemId('soap'),
      name: 'Dish soap',
      state: 'running low',
      categoryId: cleaning.id,
      necessity: 'important',
      tagIds: [],
    }
    renderWith([soap], [cleaning], [grocery])

    const row = screen.getByText('Dish soap').closest('li')
    expect(row).toHaveTextContent('Running low')
    expect(row).not.toHaveTextContent('optional')
  })

  it('flags a running low Item whose Necessity is optional, needed by a Wanted Recipe, as running low only', () => {
    recipes = fakeRecipes([wantedRecipeNeeding('candles')])
    const candles: ItemRecord = {
      id: core.itemId('candles'),
      name: 'Candles',
      state: 'running low',
      categoryId: cleaning.id,
      necessity: 'optional',
      tagIds: [],
    }
    renderWith([candles], [cleaning], [grocery])

    const row = screen.getByText('Candles').closest('li')
    expect(row).toHaveTextContent('Running low')
    expect(row).not.toHaveTextContent('optional')
  })

  it('shows running low with an icon under an unmuted name, in a two-line 72dp row, and leaves an out row one line', () => {
    const soap: ItemRecord = {
      id: core.itemId('soap'),
      name: 'Dish soap',
      state: 'running low',
      categoryId: cleaning.id,
      necessity: 'important',
      tagIds: [],
    }
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([soap, bandages], [cleaning, medicine], [grocery, pharmacy])

    const low = screen.getByText('Dish soap').closest('li')!
    expect(low).not.toHaveClass('ui-list-row--muted')
    expect(low).toHaveClass('ui-list-row--two-line')
    expect(low.querySelector('.ui-list-row__supporting--with-icon svg')).not.toBeNull()
    expect(within(low).getByText('Running low')).toHaveClass('ui-list-row__supporting')
    const out = screen.getByText('Bandages').closest('li')!
    expect(out).not.toHaveClass('ui-list-row--two-line')
    expect(out.querySelector('.ui-list-row__supporting')).toBeNull()
  })

  it('does not flag an out Item as running low', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.getByText('Bandages').closest('li')).not.toHaveTextContent('Running low')
  })

  it('groups an Item with no resolved Shop under Unknown Shop', () => {
    const orphan: ItemRecord = {
      id: core.itemId('orphan'),
      name: 'Mystery item',
      state: 'out',
      categoryId: catalogue.categoryId('deleted-category'),
      necessity: 'important',
      tagIds: [],
    }
    renderWith([orphan], [medicine], [pharmacy])

    expect(screen.getByRole('heading', { name: 'Unknown Shop' })).toBeInTheDocument()
    expect(screen.getByText('Mystery item')).toBeInTheDocument()
  })

  it('updates live when a new snapshot of Items arrives', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    let itemsCallback: ((items: ItemRecord[]) => void) | undefined
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      itemsCallback = cb
      cb([])
      return vi.fn()
    })
    watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
      cb([medicine])
      return vi.fn()
    })
    watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
      cb([pharmacy])
      return vi.fn()
    })
    render(<ShoppingListOnLiveCatalogue />)

    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()

    act(() => itemsCallback?.([bandages]))

    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })
})

describe('ticking an Item', () => {
  it('sets the Item to enough', () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('checkbox', { name: 'Bandages' }))

    expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, 'enough')
  })

  it('reports an error instead of throwing when the update fails', async () => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state: 'out',
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    setItemState.mockRejectedValueOnce(new Error('Could not update State'))
    renderWith([bandages], [medicine], [pharmacy])

    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: 'Bandages' }))
    })

    expect(screen.getByText('Could not update State')).toHaveAttribute('role', 'alert')
  })

  it.each(['running low', 'out'] as const)('offers Undo that reverts the tick to %s', (state) => {
    const bandages: ItemRecord = {
      id: core.itemId('bandages'),
      name: 'Bandages',
      state,
      categoryId: medicine.id,
      necessity: 'essential',
      tagIds: [],
    }
    renderWith([bandages], [medicine], [pharmacy])
    render(<SnackbarHost />)

    fireEvent.click(screen.getByRole('checkbox', { name: /Bandages/ }))

    const region = screen.getByRole('status')
    expect(within(region).getByText('Marked Bandages enough')).toBeInTheDocument()
    setItemState.mockClear()

    fireEvent.click(within(region).getByRole('button', { name: 'Undo' }))

    expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, state)
  })

  it.each(['running low', 'out'] as const)(
    'returns the row to its Shop with its flag when Undo reverts the tick to %s',
    (state) => {
      const bandages: ItemRecord = {
        id: core.itemId('bandages'),
        name: 'Bandages',
        state,
        categoryId: medicine.id,
        necessity: 'essential',
        tagIds: [],
      }
      let itemsCallback: ((items: ItemRecord[]) => void) | undefined
      watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
        itemsCallback = cb
        cb([bandages])
        return vi.fn()
      })
      watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
        cb([medicine])
        return vi.fn()
      })
      watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
        cb([pharmacy])
        return vi.fn()
      })
      render(<ShoppingListOnLiveCatalogue />)
      render(<SnackbarHost />)

      fireEvent.click(screen.getByRole('checkbox', { name: /Bandages/ }))
      act(() => itemsCallback?.([{ ...bandages, state: 'enough' }]))
      expect(screen.queryByText('Bandages')).not.toBeInTheDocument()

      fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }))
      act(() => itemsCallback?.([bandages]))

      const shopHeading = screen.getByRole('heading', { name: pharmacy.name })
      const row = within(shopHeading.parentElement as HTMLElement).getByText('Bandages').closest('li')
      expect(row).not.toBeNull()
      expect(within(row as HTMLElement).queryByText('Running low') !== null).toBe(state === 'running low')
    },
  )
})

describe('a scanned barcode', () => {
  const scanned = core.barcode('4006381333931')
  const bandages: ItemRecord = {
    id: core.itemId('bandages'),
    name: 'Bandages',
    state: 'out',
    categoryId: medicine.id,
    necessity: 'essential',
    tagIds: [],
    barcodes: [scanned],
  }

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    })
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open')
      this.dispatchEvent(new Event('close'))
    })
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = async () => [{ rawValue: scanned }]
      },
    )
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
    })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

  function scan() {
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
  }

  it('sets the Item it sits on enough, with an Undo that restores its State', async () => {
    render(<SnackbarHost />)
    renderWith([bandages], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, 'enough'))
    setItemState.mockClear()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, 'out')
  })

  it('sets an Item that is not on the list enough all the same, when it is not already enough', async () => {
    render(<SnackbarHost />)
    renderWith([bandages], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, 'enough'))
  })

  it('sets a needed optional Item enough by its Barcode, with an Undo that restores its State', async () => {
    render(<SnackbarHost />)
    const optional: ItemRecord = { ...bandages, necessity: 'optional' }
    recipes = fakeRecipes([wantedRecipeNeeding('bandages')])
    renderWith([optional], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(setItemState).toHaveBeenCalledWith(fakeDb, optional, 'enough'))
    setItemState.mockClear()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, optional, 'out')
  })

  it('says an Item that is already enough is, without a write or an Undo', async () => {
    render(<SnackbarHost />)
    const stocked: ItemRecord = { ...bandages, state: 'enough' }
    renderWith([stocked], [medicine], [pharmacy])

    scan()

    expect(await screen.findByText('Bandages is already enough')).toBeInTheDocument()
    expect(setItemState).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('asks for another scan instead of opening the chooser while the Items are loading', async () => {
    watchItems.mockReturnValue(vi.fn())
    watchCategories.mockReturnValue(vi.fn())
    watchShops.mockReturnValue(vi.fn())
    render(
      <TopAppBar title="Shopping list">
        <ShoppingListOnLiveCatalogue />
      </TopAppBar>,
    )

    scan()

    expect(await screen.findByText('Items are still loading, scan again in a moment')).toBeInTheDocument()
    expect(findBarcodeHolders).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).not.toBeInTheDocument()
  })

  it('opens the Unknown barcode chooser for a barcode no Item carries', async () => {
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])

    scan()

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveTextContent(scanned)
    expect(setItemState).not.toHaveBeenCalled()
  })

  it('attaches the barcode to the Item the Member picks in the chooser, and sets it enough with an Undo', async () => {
    render(<SnackbarHost />)
    const unscanned: ItemRecord = { ...bandages, barcodes: undefined }
    renderWith([unscanned], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))

    await waitFor(() => expect(attachBarcode).toHaveBeenCalledWith(fakeDb, unscanned, scanned, []))
    await waitFor(() => expect(setItemState).toHaveBeenCalledWith(fakeDb, unscanned, 'enough'))
    setItemState.mockClear()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, unscanned, 'out')
  })

  it('sets the picked Item enough with an Undo when the barcode is moved off another Item', async () => {
    render(<SnackbarHost />)
    const unscanned: ItemRecord = { ...bandages, barcodes: undefined }
    const holders = [{ id: 'other-item' as ItemRecord['id'], name: 'Plasters' }]
    findBarcodeHolders.mockResolvedValue(holders)
    renderWith([unscanned], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

    await waitFor(() => expect(attachBarcode).toHaveBeenCalledWith(fakeDb, unscanned, scanned, holders))
    await waitFor(() => expect(setItemState).toHaveBeenCalledWith(fakeDb, unscanned, 'enough'))
    setItemState.mockClear()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, unscanned, 'out')
  })

  it('names only the State in the Undo snackbar, and acknowledges the attach apart from it', async () => {
    render(<SnackbarHost />)
    const unscanned: ItemRecord = { ...bandages, barcodes: undefined }
    renderWith([unscanned], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))

    const snackbar = await screen.findByText('Marked Bandages enough')
    expect(snackbar).toBeInTheDocument()
    expect(screen.queryByText('Added barcode to Bandages')).not.toBeInTheDocument()

    setItemState.mockClear()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledTimes(1)
    expect(setItemState).toHaveBeenCalledWith(fakeDb, unscanned, 'out')
    expect(attachBarcode).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Added barcode to Bandages')).not.toBeInTheDocument()
  })

  it('never shows the attach acknowledgement once Undo was pressed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<SnackbarHost />)
      renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
      fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
      fireEvent.click(within(chooser).getByText('Bandages'))
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))

      act(() => { vi.advanceTimersByTime(7000) })
      await act(async () => { await Promise.resolve() })

      expect(screen.queryByText('Added barcode to Bandages')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the barcode moved beside the Undo snackbar when the picked Item is not enough', async () => {
    render(<SnackbarHost />)
    const unscanned: ItemRecord = { ...bandages, barcodes: undefined }
    findBarcodeHolders.mockResolvedValue([{ id: core.itemId('old'), name: 'Old' }])
    renderWith([unscanned], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

    expect(await screen.findByText('Marked Bandages enough')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(screen.queryByText('Moved barcode to Bandages')).not.toBeInTheDocument()
  })

  it('shows the moved acknowledgement once the Undo snackbar times out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      findBarcodeHolders.mockResolvedValue([{ id: core.itemId('old'), name: 'Old' }])
      render(<SnackbarHost />)
      renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
      fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
      fireEvent.click(within(chooser).getByText('Bandages'))
      fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))
      await screen.findByText('Marked Bandages enough')

      act(() => { vi.advanceTimersByTime(7000) })

      expect(await screen.findByText('Moved barcode to Bandages')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the attach acknowledgement as a second snackbar once the Undo one times out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<SnackbarHost />)
      renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
      fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
      fireEvent.click(within(chooser).getByText('Bandages'))
      await screen.findByText('Marked Bandages enough')

      act(() => { vi.advanceTimersByTime(7000) })

      expect(await screen.findByText('Added barcode to Bandages')).toBeInTheDocument()
      expect(screen.queryByText('Marked Bandages enough')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('only confirms the attach when the picked Item is already enough', async () => {
    render(<SnackbarHost />)
    const stocked: ItemRecord = { ...bandages, barcodes: undefined, state: 'enough' }
    renderWith([stocked], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))

    expect(await screen.findByText('Added barcode to Bandages')).toBeInTheDocument()
    expect(setItemState).not.toHaveBeenCalled()
  })

  it('says the barcode moved when the picked Item is already enough', async () => {
    render(<SnackbarHost />)
    const stocked: ItemRecord = { ...bandages, barcodes: undefined, state: 'enough' }
    findBarcodeHolders.mockResolvedValue([{ id: core.itemId('old'), name: 'Old' }])
    renderWith([stocked], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

    expect(await screen.findByText('Moved barcode to Bandages')).toBeInTheDocument()
  })

  it('reports a failed barcode lookup instead of opening the chooser', async () => {
    findBarcodeHolders.mockRejectedValue(new Error('Could not look up the barcode'))
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])

    scan()

    expect(await screen.findByText('Could not look up the barcode')).toHaveAttribute('role', 'alert')
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).not.toBeInTheDocument()
  })

  it('reports a failed deleted-Item lookup instead of opening the chooser', async () => {
    findDeletedItemByBarcode.mockRejectedValue(new Error('Deleted lookup refused'))
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])

    scan()

    expect(await screen.findByText('Deleted lookup refused')).toHaveAttribute('role', 'alert')
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).not.toBeInTheDocument()
  })

  it('clears a stale error when a new scan starts', async () => {
    findBarcodeHolders.mockRejectedValueOnce(new Error('Could not look up the barcode'))
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
    scan()
    expect(await screen.findByText('Could not look up the barcode')).toBeInTheDocument()

    scan()

    await waitFor(() => expect(screen.queryByText('Could not look up the barcode')).not.toBeInTheDocument())
  })

  it('reports a failed attach and keeps the chooser open', async () => {
    attachBarcode.mockRejectedValue(new Error('Could not add the barcode'))
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))

    expect(await screen.findByText('Could not add the barcode')).toHaveAttribute('role', 'alert')
    expect(chooser).toHaveAttribute('open')
  })

  it('creates a new Item carrying the scanned barcode from the chooser', async () => {
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Plasters' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        fakeDb,
        expect.objectContaining({ name: 'Plasters', barcode: { value: scanned, movedOff: [] } }),
      ),
    )
  })

  it('offers to bring back a deleted Item that holds the barcode, instead of the unknown chooser', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])

    scan()

    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })
    expect(offer).toHaveTextContent('Bandages was deleted. Restore it with its barcode?')
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).not.toBeInTheDocument()
    expect(findDeletedItemByBarcode).toHaveBeenCalledWith(fakeDb, scanned)
  })

  it('restores the deleted Item on Restore without marking it enough', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    await waitFor(() => expect(restoreItem).toHaveBeenCalledWith(fakeDb, bandages, [medicine], [pharmacy]))
    expect(setItemState).not.toHaveBeenCalled()
  })

  it('opens the Item dialog on Restore when the deleted Item\'s Category is gone, restoring it with the new choice on save', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [cleaning], [grocery])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })
    expect(restoreItem).not.toHaveBeenCalled()
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Bandages')
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    choose(within(dialog).getByLabelText('Category'), cleaning.id)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(restoreItemWithEdit).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ categoryId: cleaning.id })),
    )
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('restores with the Tags the Item kept plus one newly attached in the dialog', async () => {
    const sweet: TagRecord = { id: catalogue.tagId('sweet'), name: 'sweet' }
    const cooking: TagRecord = { id: catalogue.tagId('cooking'), name: 'cooking' }
    watchTags.mockImplementation((_db: unknown, cb: (tags: TagRecord[]) => void) => {
      cb([sweet, cooking])
      return vi.fn()
    })
    findDeletedItemByBarcode.mockResolvedValue({ ...bandages, tagIds: [sweet.id] })
    renderWith([], [cleaning], [grocery])
    scan()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restore Bandages?' })).getByRole('button', { name: 'Restore' }))
    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })
    choose(within(dialog).getByLabelText('Category'), cleaning.id)
    expect(within(dialog).getByRole('button', { name: 'Remove Tag sweet' })).toBeInTheDocument()

    fireEvent.input(within(dialog).getByLabelText('Tags'), { target: { value: 'cooking' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Tag' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(restoreItemWithEdit).toHaveBeenCalledWith(
        fakeDb,
        expect.objectContaining({ id: bandages.id }),
        expect.objectContaining({ tagIds: [sweet.id, cooking.id] }),
      ),
    )
  })

  it('leaves the Item deleted when the restoring dialog is cancelled', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [cleaning], [grocery])
    scan()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restore Bandages?' })).getByRole('button', { name: 'Restore' }))
    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
    expect(restoreItem).not.toHaveBeenCalled()
    expect(restoreItemWithEdit).not.toHaveBeenCalled()
  })

  it('reports a failed restore and confirms nothing', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    restoreItem.mockRejectedValue(new Error('Restore refused'))
    render(<SnackbarHost />)
    renderWith([], [medicine], [pharmacy])
    scan()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restore Bandages?' })).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Restore refused')
    expect(screen.queryByText('Restored Bandages')).not.toBeInTheDocument()
  })

  it('falls back to a fixed message when the restore rejects with a non-Error', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    restoreItem.mockRejectedValue('nope')
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByText('Could not restore Bandages')).toHaveAttribute('role', 'alert')
  })

  it('confirms a restore with a snackbar', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    render(<SnackbarHost />)
    renderWith([], [medicine], [pharmacy])
    scan()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restore Bandages?' })).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByText('Restored Bandages')).toBeInTheDocument()
  })

  it('keeps the offer open and says why when Yes is pressed before the Categories and Shops have loaded', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([])
      return vi.fn()
    })
    watchCategories.mockReturnValue(vi.fn())
    watchShops.mockReturnValue(vi.fn())
    render(
      <TopAppBar title="Shopping list">
        <ShoppingListOnLiveCatalogue />
        <SnackbarHost />
      </TopAppBar>,
    )
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByText('Categories and Shops are still loading, try again in a moment')).toBeInTheDocument()
    expect(offer).toHaveAttribute('open')
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('opens the Item dialog on Restore when only the deleted Item\'s Shop is gone', async () => {
    findDeletedItemByBarcode.mockResolvedValue({ ...bandages, shopId: pharmacy.id })
    renderWith([], [medicine], [grocery])
    scan()
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restore Bandages?' })).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByRole('dialog', { name: 'Restore Item' })).toBeInTheDocument()
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('ticks a live Item holding the barcode without looking for a deleted one', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()

    await waitFor(() => expect(setItemState).toHaveBeenCalled())
    expect(findDeletedItemByBarcode).not.toHaveBeenCalled()
  })

  it('leaves the Item deleted on Not now and opens the unknown-barcode chooser', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Not now' }))

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveTextContent(scanned)
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('preselects enough as the State of a New Item created from the chooser, and marks nothing', async () => {
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })

    expect(within(dialog).getByLabelText('State')).toHaveValue('enough')
    expect(setItemState).not.toHaveBeenCalled()

    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Plasters' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    choose(within(dialog).getByLabelText('State'), 'out')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ state: 'out' })))
  })

  it('marks nothing when the chooser is closed', async () => {
    renderWith([{ ...bandages, barcodes: undefined }], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Cancel' }))

    expect(attachBarcode).not.toHaveBeenCalled()
    expect(setItemState).not.toHaveBeenCalled()
  })
})

describe('ShoppingList sorted by aisle', () => {
  const aisleA = catalogue.aisleId('a')
  const aisleB = catalogue.aisleId('b')
  const osher: StoreRecord = { id: catalogue.storeId('osher'), name: 'Osher Ad', shopId: grocery.id, aisleOrder: [aisleB, aisleA] }
  const shufersal: StoreRecord = { id: catalogue.storeId('shufersal'), name: 'Shufersal', shopId: grocery.id, aisleOrder: [aisleA, aisleB] }
  const rice: ItemRecord = { ...bandages, id: core.itemId('rice'), name: 'Rice', state: 'out', categoryId: cleaning.id, aisleId: aisleA }
  const milk: ItemRecord = { ...bandages, id: core.itemId('milk'), name: 'Milk', state: 'out', categoryId: cleaning.id, aisleId: aisleB }
  const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Soap', state: 'out', categoryId: cleaning.id }

  function withStores(stores: StoreRecord[]) {
    watchAisles.mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
      cb([aisleA, aisleB].map((id) => ({ id, name: id }) as AisleRecord))
      return vi.fn()
    })
    watchStores.mockImplementation((_db: unknown, cb: (stores: StoreRecord[]) => void) => {
      cb(stores)
      return vi.fn()
    })
  }

  function rowNames() {
    return screen.getAllByRole('checkbox').map((box) => box.closest('li')?.textContent)
  }

  it('keeps name order with no Store dropdown while the toggle is off', () => {
    withStores([osher, shufersal])
    renderWith([milk, rice, soap], [cleaning], [grocery])

    expect(rowNames()).toEqual(['Milk', 'Rice', 'Soap'])
    expect(screen.queryByLabelText('Store')).toBeNull()
  })

  it("follows a Shop's only Store silently, unassigned Items last", () => {
    withStores([osher])
    renderWith([milk, rice, soap], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    expect(rowNames()).toEqual(['Milk', 'Rice', 'Soap'])
    expect(screen.queryByLabelText('Store')).toBeNull()
  })

  it('offers a Store dropdown for a Shop with two, re-sorts on switching, and remembers the choice', () => {
    withStores([osher, shufersal])
    const view = renderWith([milk, rice, soap], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(rowNames()).toEqual(['Milk', 'Rice', 'Soap'])

    choose(screen.getByLabelText('Store'), shufersal.id)
    expect(rowNames()).toEqual(['Rice', 'Milk', 'Soap'])

    view.unmount()
    renderWith([milk, rice, soap], [cleaning], [grocery])
    expect(screen.getByRole('button', { name: 'Sort by aisle' })).toHaveAttribute('aria-pressed', 'true')
    expect(rowNames()).toEqual(['Rice', 'Milk', 'Soap'])
  })

  it('keeps name order for a Shop with no Store', () => {
    renderWith([soap, rice, milk], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    expect(rowNames()).toEqual(['Soap', 'Rice', 'Milk'])
  })

  const headings = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)

  it('groups rows under Aisle headings in the Store order, unplaced Items under "No aisle"', () => {
    withStores([osher])
    renderWith([soap, milk, rice], [cleaning], [grocery])
    expect(headings()).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    expect(headings()).toEqual([aisleB, aisleA, 'No aisle'])
    expect(screen.getByRole('heading', { name: aisleA }).nextElementSibling?.textContent).toBe('Rice')
    expect(screen.getByRole('heading', { name: 'No aisle' }).nextElementSibling?.textContent).toBe('Soap')
  })

  const HINT = 'Add a Store and order its aisles in Settings → Shops'

  it('hints how to get Aisle headings while Sort by aisle is on and no Store places an Aisle', () => {
    withStores([{ ...osher, aisleOrder: [] }])
    renderWith([soap, rice, milk], [cleaning], [grocery])
    expect(screen.queryByText(HINT)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(screen.getByText(HINT)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('links the hint to Settings → Shops', () => {
    renderWith([soap, rice, milk], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(screen.getByRole('link', { name: HINT })).toHaveAttribute('href', '#/settings/shops')
  })

  it('still hints when only a Store the list does not sort by places an Aisle', () => {
    withStores([{ ...osher, aisleOrder: [] }, shufersal])
    renderWith([soap, rice, milk], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(headings()).toEqual(['No aisle'])
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('shows no hint while the Stores and Aisles have not loaded', () => {
    watchAisles.mockImplementation(() => vi.fn())
    watchStores.mockImplementation(() => vi.fn())
    renderWith([soap, rice, milk], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('shows no hint once a Store places an Aisle', () => {
    withStores([osher])
    renderWith([soap, rice, milk], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(screen.queryByText(HINT)).toBeNull()
    expect(headings()).toEqual([aisleB, aisleA, 'No aisle'])
  })

  it('sets each Aisle heading through SectionHeading, in the title-medium type role of the Item names or larger', () => {
    withStores([osher])
    renderWith([soap, milk, rice], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    for (const heading of screen.getAllByRole('heading', { level: 3 })) expect(heading).toHaveClass('ui-section-heading')
    expect(tokenValue('--md-sys-typescale-title-medium-size')).toBe(tokenValue('--md-sys-typescale-body-large-size'))
    expect(Number(tokenValue('--md-sys-typescale-title-medium-weight'))).toBeGreaterThanOrEqual(Number(tokenValue('--md-sys-typescale-body-large-weight')))
  })

  it('wraps each Aisle group in a section that the divider rule targets', () => {
    withStores([osher])
    renderWith([soap, milk, rice], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    const groups = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.parentElement)
    expect(groups).toHaveLength(3)
    for (const group of groups) expect(group).toHaveClass('shopping-list__aisle')
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__aisle + .shopping-list__aisle', 'border-top')).toBe('1px solid var(--md-sys-color-outline-variant)')
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__aisle + .shopping-list__aisle', 'padding-block-start')).toBe('var(--md-sys-spacing-2)')
  })

  it('renders no Aisle heading for a Shop with no Store', () => {
    renderWith([soap, rice, milk], [cleaning], [grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))
    expect(headings()).toEqual([])
  })

  it('lists a Recipe row, which has no Aisle, under one trailing "No aisle" heading even when every Item is placed', () => {
    watchRecipeIngredientShop.mockImplementation((_db: unknown, cb: (shopId: catalogue.ShopId) => void) => {
      cb(grocery.id)
      return vi.fn()
    })
    withStores([osher])
    recipes = fakeRecipes([{ id: recipesApi.recipeId('noodles'), title: 'Noodles', ingredients: [{ name: 'Sriracha' }], prepSteps: [], steps: [], wanted: true }])
    renderWith([rice, milk], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    expect(headings()).toEqual([aisleB, aisleA, 'No aisle'])
    expect(screen.getByRole('heading', { name: 'No aisle' }).nextElementSibling?.textContent).toContain('Sriracha')
  })
})

describe('ShoppingList optional Items', () => {
  const candles: ItemRecord = {
    id: core.itemId('candles'),
    name: 'Candles',
    state: 'out',
    categoryId: cleaning.id,
    necessity: 'optional',
    tagIds: [],
  }

  it('omits an optional Item no Wanted Recipe needs', () => {
    recipes = fakeRecipes([wantedRecipeNeeding('other'), wantedRecipeNeeding('candles', false)])
    renderWith([candles], [cleaning], [grocery])

    expect(screen.queryByText('Candles')).not.toBeInTheDocument()
    expect(screen.getByText('Only optional Items are left, and no Wanted Recipe needs them.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'You have enough of everything' })).toBeInTheDocument()
  })

  it('lists it once a Recipe linking it becomes Wanted, and drops it when that Recipe stops being Wanted', () => {
    renderWith([candles], [cleaning], [grocery])
    expect(screen.queryByText('Candles')).not.toBeInTheDocument()

    act(() => recipes.set([wantedRecipeNeeding('candles')]))
    expect(screen.getByText('Candles')).toBeInTheDocument()

    act(() => recipes.set([wantedRecipeNeeding('candles', false)]))
    expect(screen.queryByText('Candles')).not.toBeInTheDocument()
  })

  it('keeps it while another Wanted Recipe still needs it', () => {
    const other = { ...wantedRecipeNeeding('candles'), id: recipesApi.recipeId('dinner') }
    renderWith([candles], [cleaning], [grocery])
    act(() => recipes.set([wantedRecipeNeeding('candles'), other]))
    act(() => recipes.set([wantedRecipeNeeding('candles', false), other]))
    expect(screen.getByText('Candles')).toBeInTheDocument()
  })

  it('does not claim there is nothing to buy while the Recipes are still loading', () => {
    recipes = { watch: () => vi.fn(), set: vi.fn() }
    renderWith([candles], [cleaning], [grocery])

    expect(screen.queryByText('You have enough of everything')).not.toBeInTheDocument()
  })

  it('ticks a needed optional Item enough like any other', () => {
    recipes = fakeRecipes([wantedRecipeNeeding('candles')])
    renderWith([candles], [cleaning], [grocery])

    fireEvent.click(within(screen.getByText('Candles').closest('li')!).getByRole('checkbox'))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, candles, 'enough')
  })
})

describe('ShoppingList Recipe chips', () => {
  const flour: ItemRecord = { ...bandages, id: core.itemId('flour'), name: 'Flour', state: 'out', categoryId: cleaning.id }
  const salt: ItemRecord = { ...flour, id: core.itemId('salt'), name: 'Salt' }

  function recipeNeeding(title: string, itemId: core.ItemId, wanted = true): RecipeRecord {
    return {
      id: recipesApi.recipeId(title.toLowerCase()),
      title,
      ingredients: [{ name: 'Ingredient', itemId }],
      prepSteps: [],
      steps: [],
      ...(wanted ? { wanted: true } : {}),
    }
  }

  const recipesNeeding = (itemId: core.ItemId, ...titles: string[]) => titles.map((title) => recipeNeeding(title, itemId))
  const chipsOf = (name: string) => [...screen.getByText(name).closest('li')!.querySelectorAll('.shopping-list__recipe-chip')].map((chip) => chip.textContent)

  it.each(['essential', 'important', 'optional'] as const)('shows "for <Recipe title>" on a row a Wanted Recipe needs, at %s Necessity', (necessity) => {
    const item = { ...flour, necessity }
    recipes = fakeRecipes([recipeNeeding('Bread', item.id)])
    renderWith([item], [cleaning], [grocery])

    expect(chipsOf('Flour')).toEqual(['for Bread'])
  })

  it('renders no chips wrapper on a row without chips, and leads every row with its checkbox', () => {
    recipes = fakeRecipes([recipeNeeding('Bread', flour.id)])
    renderWith([flour, salt], [cleaning], [grocery])

    const rowOf = (name: string) => screen.getByText(name).closest('li')!
    expect(rowOf('Salt').querySelector('.shopping-list__recipe-chips')).toBeNull()
    for (const name of ['Flour', 'Salt']) {
      expect(rowOf(name).querySelector('.ui-list-row__leading')).toContainElement(screen.getByRole('checkbox', { name }))
      expect(rowOf(name).querySelector('.ui-list-row__trailing .ui-checkbox')).toBeNull()
      expect(rowOf(name)).not.toHaveClass('ui-list-row--stack-trailing')
    }
    expect(rowOf('Flour').querySelector('.ui-list-row__trailing .shopping-list__recipe-chips')).not.toBeNull()
  })

  it('stacks the chips under the name on the phone beside the leading checkbox', () => {
    const css = readFileSync('src/catalogue/ShoppingList.css', 'utf8')
    const scoped = String.raw`\.ui-list-row:has\(\.shopping-list__recipe-chips\)`
    expect(css).toMatch(/@media \(max-width: [^)]+\)/)
    expect(css).toMatch(new RegExp(String.raw`${scoped} > \.ui-list-row__trailing\s*{[^}]*display: contents`))
    expect(css).toMatch(new RegExp(String.raw`${scoped} \.shopping-list__recipe-chips\s*{[^}]*grid-column: 2`))
    expect(css).toMatch(new RegExp(String.raw`${scoped} > \.ui-list-row__leading\s*{[^}]*grid-column: 1`))
    expect(css).not.toMatch(/^\s*\.ui-list-row__trailing[^{]*{[^}]*display: contents/m)
  })

  it('shows no chip on a row no Wanted Recipe needs, and keeps its place in the group', () => {
    recipes = fakeRecipes([recipeNeeding('Bread', flour.id), recipeNeeding('Soup', salt.id, false)])
    renderWith([flour, salt], [cleaning], [grocery])

    expect(chipsOf('Salt')).toEqual([])
    expect(screen.getAllByRole('listitem').map((row) => row.querySelector('.ui-list-row__headline')?.textContent)).toEqual(['Flour', 'Salt'])
  })

  it('shows one chip per Recipe when two need it', () => {
    recipes = fakeRecipes(recipesNeeding(flour.id, 'Bread', 'Pie'))
    renderWith([flour], [cleaning], [grocery])

    expect(chipsOf('Flour')).toEqual(['for Bread', 'for Pie'])
  })

  it('collapses to "for <A> +2" when three need it, counting the Recipes besides the first', () => {
    recipes = fakeRecipes(recipesNeeding(flour.id, 'Bread', 'Pie', 'Cake'))
    renderWith([flour], [cleaning], [grocery])

    expect(chipsOf('Flour')).toEqual(['for Bread +2'])
  })

  it('collapses to "for <A> +3" when four need it', () => {
    recipes = fakeRecipes(recipesNeeding(flour.id, 'Bread', 'Pie', 'Cake', 'Scones'))
    renderWith([flour], [cleaning], [grocery])

    expect(chipsOf('Flour')).toEqual(['for Bread +3'])
  })

  it('keeps a chip for each of two Recipes sharing a title', () => {
    recipes = fakeRecipes([{ ...recipeNeeding('Bread', flour.id), id: recipesApi.recipeId('a') }, { ...recipeNeeding('Bread', flour.id), id: recipesApi.recipeId('b') }])
    renderWith([flour], [cleaning], [grocery])

    expect(chipsOf('Flour')).toEqual(['for Bread', 'for Bread'])
  })

  it('keeps chipped rows in aisle order while Sort by aisle is on', () => {
    const aisleA = catalogue.aisleId('a')
    const aisleB = catalogue.aisleId('b')
    const store: StoreRecord = { id: catalogue.storeId('shufersal'), name: 'Shufersal', shopId: grocery.id, aisleOrder: [aisleA, aisleB] }
    watchAisles.mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
      cb([aisleA, aisleB].map((id) => ({ id, name: id }) as AisleRecord))
      return vi.fn()
    })
    watchStores.mockImplementation((_db: unknown, cb: (stores: StoreRecord[]) => void) => {
      cb([store])
      return vi.fn()
    })
    const milk: ItemRecord = { ...flour, id: core.itemId('milk'), name: 'Milk', aisleId: aisleB }
    const rice: ItemRecord = { ...flour, id: core.itemId('rice'), name: 'Rice', aisleId: aisleA }
    recipes = fakeRecipes(recipesNeeding(milk.id, 'Bread'))
    renderWith([milk, rice], [cleaning], [grocery])

    fireEvent.click(screen.getByRole('button', { name: 'Sort by aisle' }))

    expect(screen.getAllByRole('listitem').map((row) => row.querySelector('.ui-list-row__headline')?.textContent)).toEqual(['Rice', 'Milk'])
    expect(chipsOf('Milk')).toEqual(['for Bread'])
    expect(chipsOf('Rice')).toEqual([])
  })
})

describe('ShoppingList Recipe rows', () => {
  afterEach(() => resetSnackbar())

  const sriracha = { name: 'Sriracha' }
  function recipeWith(ingredients: recipesApi.Recipe['ingredients'], { id = 'noodles', wanted = true, bought = [] }: { id?: string; wanted?: boolean; bought?: string[] } = {}): RecipeRecord {
    return { id: recipesApi.recipeId(id), title: 'Noodles', ingredients, prepSteps: [], steps: [], ...(wanted ? { wanted: true } : {}), ...(bought.length > 0 ? { boughtIngredients: Object.fromEntries(bought.map((name) => [name, true as const])) } : {}) }
  }
  function rowNames() {
    return screen.queryAllByRole('listitem').map((row) => row.querySelector('.ui-list-row__headline')?.textContent)
  }

  it('leads a Recipe row with its checkbox too', () => {
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])

    const row = screen.getByText('Sriracha').closest('li')!
    expect(row.querySelector('.ui-list-row__leading')).toContainElement(screen.getByRole('checkbox', { name: 'Sriracha' }))
  })

  it("draws each row tick with household-ui's Checkbox", () => {
    recipes = fakeRecipes([recipeWith([sriracha])])
    const flour: ItemRecord = { id: core.itemId('flour'), name: 'Flour', state: 'out', categoryId: cleaning.id, shopId: grocery.id, necessity: 'essential', tagIds: [] }
    renderWith([flour], [cleaning], [grocery])

    expect(screen.getByRole('checkbox', { name: 'Flour' })).toHaveClass('ui-checkbox__input')
    expect(screen.getByRole('checkbox', { name: 'Sriracha' })).toHaveClass('ui-checkbox__input')
  })

  it('shows an Unlinked Ingredient of a Wanted Recipe with its chip and no State flag, in a final "Not in the Catalogue" group when no Shop is set', () => {
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])

    const group = screen.getByRole('heading', { name: 'Not in the Catalogue' }).parentElement!
    const row = within(group).getByRole('listitem')
    expect(row.querySelector('.ui-list-row__headline')?.textContent).toBe('Sriracha')
    expect(row.querySelector('.shopping-list__recipe-chip')?.textContent).toBe('for Noodles')
    expect(row.querySelector('.shopping-list__recipe-chip')).toHaveClass('ui-state-layer')
    expect(row.textContent).not.toMatch(/running low|out/i)
    expect(screen.queryByText('You have enough of everything')).toBeNull()
  })

  it('puts them in the Shop for Recipe Ingredients\' group after its Items, and in a group of their own when no Item is pending there', () => {
    watchRecipeIngredientShop.mockImplementation((_db: unknown, cb: (shopId: catalogue.ShopId) => void) => {
      cb(grocery.id)
      return vi.fn()
    })
    const flour: ItemRecord = { id: core.itemId('flour'), name: 'Flour', state: 'out', categoryId: cleaning.id, shopId: grocery.id, necessity: 'essential', tagIds: [] }
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([flour], [cleaning], [pharmacy, grocery])

    expect(screen.queryByRole('heading', { name: 'Not in the Catalogue' })).toBeNull()
    expect(within(screen.getByRole('heading', { name: grocery.name }).parentElement!).getAllByRole('listitem').map((row) => row.querySelector('.ui-list-row__headline')?.textContent)).toEqual(['Flour', 'Sriracha'])
    expect(screen.queryByRole('heading', { name: pharmacy.name })).toBeNull()
  })

  it('ticking one marks it Bought through the client and Undo clears it', () => {
    recipes = fakeRecipes([recipeWith([{ name: 'Salt', assumed: true }, sriracha])])
    renderWith([], [], [])
    render(<SnackbarHost />)

    fireEvent.click(within(screen.getByText('Sriracha').closest('li')!).getByRole('checkbox'))

    expect(setIngredientBought).toHaveBeenCalledWith(fakeDb, 'noodles', 'Sriracha', true)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(setIngredientBought).toHaveBeenLastCalledWith(fakeDb, 'noodles', 'Sriracha', false)
  })

  it('lists no linked, Assumed or Bought Ingredient, and none of a Recipe that is not Wanted', () => {
    recipes = fakeRecipes([
      recipeWith([{ name: 'Candles', itemId: core.itemId('candles') }, { name: 'Salt', assumed: true }, { name: 'Honey' }], { bought: ['Honey'] }),
      recipeWith([sriracha], { id: 'other', wanted: false }),
    ])
    renderWith([], [], [])

    expect(rowNames()).toEqual([])
  })

  it('drops a ticked row once the Recipe comes back with it Bought', () => {
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])

    fireEvent.click(within(screen.getByText('Sriracha').closest('li')!).getByRole('checkbox'))
    act(() => recipes.set([recipeWith([sriracha], { bought: ['Sriracha'] })]))

    expect(rowNames()).toEqual([])
  })

  it("Undo names the Ingredient even after the Recipe's Ingredients moved", () => {
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])
    render(<SnackbarHost />)

    fireEvent.click(within(screen.getByText('Sriracha').closest('li')!).getByRole('checkbox'))
    act(() => recipes.set([recipeWith([{ name: 'Salt', assumed: true }, sriracha])]))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(setIngredientBought).toHaveBeenLastCalledWith(fakeDb, 'noodles', 'Sriracha', false)
  })

  it('shows no error while the tick waits on the server, as when offline', () => {
    setIngredientBought.mockReturnValue(new Promise(() => {}))
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])
    render(<SnackbarHost />)

    fireEvent.click(within(screen.getByText('Sriracha').closest('li')!).getByRole('checkbox'))

    expect(screen.getByText('Marked Sriracha bought')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers no row for an Unlinked Ingredient whose name the Recipe also gives to an Assumed or linked one', () => {
    recipes = fakeRecipes([recipeWith([{ name: 'Salt', assumed: true }, sriracha, { name: 'Salt' }, { name: 'Candles', itemId: core.itemId('candles') }, { name: 'Candles' }])])
    renderWith([], [], [])

    expect(rowNames()).toEqual(['Sriracha'])
  })

  it('sends Undo while the tick is still pending, as when offline, with no error', () => {
    setIngredientBought.mockReturnValue(new Promise(() => {}))
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])
    render(<SnackbarHost />)

    fireEvent.click(within(screen.getByText('Sriracha').closest('li')!).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(setIngredientBought).toHaveBeenCalledTimes(2)
    expect(setIngredientBought).toHaveBeenLastCalledWith(fakeDb, 'noodles', 'Sriracha', false)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows no "Not in the Catalogue" group until the Shop for Recipe Ingredients setting has loaded', () => {
    watchRecipeIngredientShop.mockImplementation(() => vi.fn())
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])

    expect(screen.queryByRole('heading', { name: 'Not in the Catalogue' })).toBeNull()
  })

  it('shows a failed Shop for Recipe Ingredients listener in its alert', async () => {
    let fail: (error: Error) => void = () => {}
    watchRecipeIngredientShop.mockImplementation((_db: unknown, _cb: unknown, onError: typeof fail) => {
      fail = onError
      return vi.fn()
    })
    recipes = fakeRecipes([recipeWith([sriracha])])
    renderWith([], [], [])
    expect(screen.queryByRole('alert')).toBeNull()

    await act(async () => fail(new Error('Missing or insufficient permissions')))

    expect(screen.getByRole('alert')).toHaveTextContent('Missing or insufficient permissions')
  })
})

describe('ShoppingList filter by Recipe', () => {
  afterEach(() => resetSnackbar())

  const candles: ItemRecord = { id: core.itemId('candles'), name: 'Candles', state: 'out', categoryId: cleaning.id, shopId: grocery.id, necessity: 'essential', tagIds: [] }
  const soap: ItemRecord = { id: core.itemId('soap'), name: 'Soap', state: 'out', categoryId: cleaning.id, shopId: pharmacy.id, necessity: 'essential', tagIds: [] }
  const party: RecipeRecord = { ...wantedRecipeNeeding('candles'), ingredients: [{ name: 'Candles', itemId: candles.id }, { name: 'Sriracha' }] }
  const wash: RecipeRecord = { id: recipesApi.recipeId('wash'), title: 'Wash', ingredients: [{ name: 'Soap', itemId: soap.id }, { name: 'Rags' }], prepSteps: [], steps: [], wanted: true }
  const rowNames = () => screen.queryAllByRole('listitem').map((row) => row.querySelector('.ui-list-row__headline')?.textContent)

  /** Presses the Recipe's chip and waits for the route, which holds the filter, to change and the list to follow. */
  const chooseRecipe = async (title: string) => {
    const hash = window.location.hash
    fireEvent.click(within(screen.getByRole('group', { name: 'Filter by Recipe' })).getByRole('button', { name: title }))
    await waitFor(() => expect(window.location.hash).not.toBe(hash))
    await act(() => nextTask())
  }

  function renderFiltered(hash = '#/list') {
    window.location.hash = hash
    watchRecipeIngredientShop.mockImplementation((_db: unknown, cb: (shopId: catalogue.ShopId) => void) => {
      cb(grocery.id)
      return vi.fn()
    })
    recipes = fakeRecipes([party, wash])
    return renderWith([candles, soap], [cleaning], [grocery, pharmacy])
  }

  it('narrows each Shop group to the Recipe\'s linked Items and its own Recipe rows, hiding empty groups, and restores the list when cleared', async () => {
    renderFiltered()
    expect(rowNames()).toEqual(['Candles', 'Sriracha', 'Rags', 'Soap'])

    await chooseRecipe('Wash')
    expect(rowNames()).toEqual(['Rags', 'Soap'])
    expect(screen.queryByRole('heading', { name: grocery.name })).not.toBeNull()

    await chooseRecipe('Wash')
    expect(rowNames()).toEqual(['Candles', 'Sriracha', 'Rags', 'Soap'])
  })

  it('still exports the Items the filter hides', async () => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    })
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderFiltered()
    await chooseRecipe('Wash')

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))
    fireEvent.input(screen.getByLabelText('Date'), { target: { value: '2026-03-05' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export' }))
    })

    expect(exportShoppingList).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ groupName: grocery.name, items: [candles] })]),
      expect.any(Map),
      '2026-03-05',
    )
  })

  it('hides a Shop group the Recipe has nothing in', async () => {
    renderFiltered()
    recipes.set([party, { ...wash, ingredients: [{ name: 'Soap', itemId: soap.id }] }])

    await chooseRecipe('Wash')

    expect(screen.queryByRole('heading', { name: grocery.name })).toBeNull()
    expect(rowNames()).toEqual(['Soap'])
  })

  it('leaves the filter off when its Recipe is deleted', async () => {
    renderFiltered()
    await chooseRecipe('Wash')
    act(() => recipes.set([party]))

    expect(rowNames()).toEqual(['Candles', 'Sriracha', 'Soap'])
  })

  it('writes the chosen Recipe to the route, keeping other queries, and keeps it across Back and a reload', async () => {
    const first = renderFiltered('#/list?x=1')
    await chooseRecipe('Wash')
    expect(window.location.hash).toBe('#/list?x=1&recipe=wash')

    window.location.hash = '#/items'
    await waitFor(() => expect(window.location.hash).toBe('#/items'))
    window.history.back()
    await waitFor(() => expect(window.location.hash).toBe('#/list?x=1&recipe=wash'))
    first.unmount()

    renderFiltered(window.location.hash)

    expect(rowNames()).toEqual(['Rags', 'Soap'])
  })

  it('says nothing on the list is for the Recipe when the filter matches nothing listed, not that every Item is enough', async () => {
    recipes = fakeRecipes([party, { ...wash, ingredients: [{ name: 'Soap', itemId: soap.id }] }])
    window.location.hash = '#/list?recipe=wash'
    renderWith([candles, { ...soap, state: 'enough' }], [cleaning], [grocery, pharmacy])

    expect(screen.getByText('Nothing on the list is for Wash.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'You have enough of everything' })).toBeNull()
  })

  it('offers Show the whole list when the Recipe has nothing on the list, and pressing it drops recipe= and shows the whole list', async () => {
    recipes = fakeRecipes([party, { ...wash, ingredients: [{ name: 'Soap', itemId: soap.id }] }])
    window.location.hash = '#/list?x=1&recipe=wash'
    renderWith([candles, { ...soap, state: 'enough' }], [cleaning], [grocery, pharmacy])

    expect(screen.getByText('Nothing on the list is for Wash.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show the whole list' }))

    await waitFor(() => expect(window.location.hash).toBe('#/list?x=1'))
    await waitFor(() => expect(screen.queryByText('Nothing on the list is for Wash.')).toBeNull())
    expect(rowNames()).toContain('Candles')
  })

  it('offers no Show the whole list when the Recipe has rows', () => {
    recipes = fakeRecipes([party, wash])
    window.location.hash = '#/list?recipe=wash'
    renderWith([candles, soap], [cleaning], [grocery, pharmacy])

    expect(rowNames()).toEqual(['Soap', 'Rags'])
    expect(screen.queryByRole('button', { name: 'Show the whole list' })).toBeNull()
  })

  describe('offers only Recipes with something on the list', () => {
    const chips = () => within(screen.getByRole('group', { name: 'Filter by Recipe' })).getAllByRole('button').map((chip) => chip.textContent)
    const dinner: RecipeRecord = { ...wash, id: recipesApi.recipeId('dinner'), title: 'Dinner', ingredients: [{ name: 'Pasta', assumed: true }] }
    const idle: RecipeRecord = { id: recipesApi.recipeId('idle'), title: 'Idle', ingredients: wash.ingredients, prepSteps: [], steps: [] }
    const washOnlySoap: RecipeRecord = { ...wash, ingredients: [{ name: 'Soap', itemId: soap.id }] }

    it('renders a chip for each Recipe with a row or a needed listed Item, and none for the rest', () => {
      window.location.hash = '#/list'
      recipes = fakeRecipes([party, wash, dinner, idle])
      renderWith([candles, soap], [cleaning], [grocery, pharmacy])

      expect(chips()).toEqual(['Party', 'Wash'])
    })

    it('shares the Sort by aisle chip\'s row', () => {
      window.location.hash = '#/list'
      recipes = fakeRecipes([party, wash])
      renderWith([candles, soap], [cleaning], [grocery, pharmacy])

      const row = screen.getByRole('button', { name: 'Sort by aisle' }).parentElement
      expect(row).toContainElement(screen.getByRole('group', { name: 'Filter by Recipe' }))
    })

    it('drops a chip once the last Item for its Recipe is ticked', () => {
      window.location.hash = '#/list'
      recipes = fakeRecipes([party, washOnlySoap])
      renderWith([candles, soap], [cleaning], [grocery, pharmacy])
      expect(chips()).toEqual(['Party', 'Wash'])

      const push = watchItems.mock.calls[0]![1] as (items: ItemRecord[]) => void
      act(() => push([candles, { ...soap, state: 'enough' }]))

      expect(chips()).toEqual(['Party'])
    })

    it('keeps the selected Recipe chip, pressed, when its last Item is ticked', () => {
      window.location.hash = '#/list?recipe=wash'
      recipes = fakeRecipes([party, washOnlySoap])
      renderWith([candles, soap], [cleaning], [grocery, pharmacy])

      const push = watchItems.mock.calls[0]![1] as (items: ItemRecord[]) => void
      act(() => push([candles, { ...soap, state: 'enough' }]))

      expect(within(screen.getByRole('group', { name: 'Filter by Recipe' })).getByRole('button', { name: 'Wash' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Nothing on the list is for Wash.')).toBeInTheDocument()
    })

    it('keeps a Recipe chosen in the hash with nothing on the list, pressed', () => {
      window.location.hash = '#/list?recipe=wash'
      recipes = fakeRecipes([party, washOnlySoap])
      renderWith([candles, { ...soap, state: 'enough' }], [cleaning], [grocery, pharmacy])

      expect(chips()).toEqual(['Party', 'Wash'])
      expect(within(screen.getByRole('group', { name: 'Filter by Recipe' })).getByRole('button', { name: 'Wash' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Nothing on the list is for Wash.')).toBeInTheDocument()
    })

    it('renders no Recipe filter row with no Wanted Recipes', () => {
      window.location.hash = '#/list'
      recipes = fakeRecipes([idle])
      renderWith([candles], [cleaning], [grocery])

      expect(screen.queryByRole('group', { name: 'Filter by Recipe' })).toBeNull()
    })
  })

  it('does not filter by a recipe id that names no live Recipe', () => {
    renderFiltered('#/list?recipe=gone')

    expect(rowNames()).toEqual(['Candles', 'Sriracha', 'Rags', 'Soap'])
  })
})

describe('ShoppingList "for <Recipe>" chip style', () => {
  const css = readFileSync('src/catalogue/ShoppingList.css', 'utf8')

  it('is an M3 assist chip: 32dp tall, 8dp corners, outlined, no fill, on a 48dp target, 8dp apart', () => {
    const chip = (property: string) => declaration('src/catalogue/ShoppingList.css', '.shopping-list__recipe-chip', property)
    expect(css).not.toMatch(/var\(--md-sys-color-(on-)?tertiary/)
    expect(chip('height')).toBe('2rem')
    expect(chip('border')).toBe('1px solid var(--md-sys-color-outline)')
    expect(chip('border-radius')).toBe('var(--md-sys-shape-corner-small)')
    expect(chip('color')).toBe('var(--md-sys-color-on-surface-variant)')
    expect(chip('background')).toBe('none')
    const target = (property: string) => declaration('src/catalogue/ShoppingList.css', '.shopping-list__recipe-chip::after', property)
    expect(target('position')).toBe('absolute')
    expect(target('top')).toBe('50%')
    expect(target('inset-inline-start')).toBe('0')
    expect(target('width')).toBe('100%')
    expect(target('height')).toBe('max(100%, 3rem)')
    expect(target('transform')).toBe('translateY(-50%)')
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__recipe-chips', 'gap')).toBe('var(--md-sys-spacing-2)')
  })

  it('sets the text in label-large: size, line height, weight and tracking', () => {
    const chip = /\.shopping-list__recipe-chip\s*{([^}]*)}/.exec(css)?.[1] ?? ''
    for (const token of ['size', 'line-height', 'weight', 'tracking']) expect(chip).toContain(`var(--md-sys-typescale-label-large-${token})`)
  })
})

describe('ShoppingList Sort by aisle chip', () => {

  it('keeps 8dp above the chip and 8dp below it, before the scan entry', () => {
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__chips', 'margin-block')).toBe('var(--md-sys-spacing-2)')
  })

  it('holds the Sort chip and the Recipe filter chips in one wrapping row, 8dp apart', () => {
    const row = (property: string) => declaration('src/catalogue/ShoppingList.css', '.shopping-list__chips', property)
    expect(row('display')).toBe('flex')
    expect(row('flex-wrap')).toBe('wrap')
    expect(row('gap')).toBe('var(--md-sys-spacing-2)')
  })

  it('lets the Recipe filter chips be direct items of that row', () => {
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__chips .recipe-filter', 'display')).toBe('contents')
  })

  it('is a pressed-state button, not a native checkbox', () => {
    renderWith([], [], [])
    const chip = screen.getByRole('button', { name: 'Sort by aisle' })
    expect(chip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('checkbox', { name: 'Sort by aisle' })).toBeNull()
  })
})

describe('ShoppingList "for <Recipe>" chip button', () => {
  afterEach(() => resetSnackbar())

  const flour: ItemRecord = { ...bandages, id: core.itemId('flour'), name: 'Flour', state: 'out', categoryId: cleaning.id }
  const bread: RecipeRecord = { id: recipesApi.recipeId('bread'), title: 'Banana bread', ingredients: [{ name: 'Flour', itemId: flour.id }, { name: 'Sriracha' }], prepSteps: [], steps: [], wanted: true }
  const listed = () => screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))

  it('narrows the list to its Recipe by writing recipe=<id> to the hash, from an Item row and from a Recipe row, and Back undoes it', async () => {
    const soapItem: ItemRecord = { ...flour, id: core.itemId('soap-bar'), name: 'Soap bar' }
    recipes = fakeRecipes([bread])
    renderWith([flour, soapItem], [cleaning], [grocery])
    const chipIn = (name: string) => within(screen.getByText(name).closest('li')!).getByRole('button', { name: 'Show only Items for Banana bread' })

    for (const name of ['Flour', 'Sriracha']) {
      await resetHash()
      expect(listed()).toContain('Soap bar')
      fireEvent.click(chipIn(name))
      await waitFor(() => expect(window.location.hash).toBe('#/list?recipe=bread'))
      await waitFor(() => expect(listed()).not.toContain('Soap bar'))
      expect(listed()).toContain('Sriracha')
      window.history.back()
      await waitFor(() => expect(window.location.hash).toBe('#/list'))
      await waitFor(() => expect(listed()).toContain('Soap bar'))
    }
  })

  it('ticks the row from its name, not the chip, and the checkbox keeps its Item name', async () => {
    recipes = fakeRecipes([bread])
    renderWith([flour], [cleaning], [grocery])
    await resetHash()

    expect(screen.getByText('Flour').closest('li')).not.toHaveClass('ui-list-row--stack-trailing')
    fireEvent.click(screen.getByText('Flour'))

    expect(window.location.hash).toBe('#/list')
    expect(screen.getByRole('checkbox', { name: 'Flour' })).toBeInTheDocument()
    expect(setItemState).toHaveBeenCalledWith(fakeDb, flour, 'enough')
  })

  it('names the collapsed chip for what it does: it leaves the other Recipes out', () => {
    const extra = (id: string): RecipeRecord => ({ ...bread, id: recipesApi.recipeId(id), title: id })
    recipes = fakeRecipes([bread, extra('a'), extra('b')])
    renderWith([flour], [cleaning], [grocery])

    expect(screen.getByRole('button', { name: 'Show only Items for Banana bread, leaving out 2 other Recipes' })).toBeInTheDocument()
  })
})

describe('ShoppingList empty state', () => {
  const css = readFileSync('src/catalogue/ShoppingList.css', 'utf8')

  it('centres the icon, headline and action in a column', () => {
    expect(css).toMatch(/\.shopping-list__empty\s*{[^}]*display: flex[^}]*flex-direction: column[^}]*align-items: center[^}]*text-align: center/)
  })

  it('hides the icon from assistive tech and shows no optional line when nothing is left', () => {
    renderWith([], [], [])
    expect(document.querySelector('.shopping-list__empty svg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByText(/Only optional Items/)).toBeNull()
  })

  it('sets the headline in headline-small, not the browser h2 default', () => {
    renderWith([], [], [])
    expect(screen.getByRole('heading', { name: 'You have enough of everything' })).toHaveClass('shopping-list__empty-headline')
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list__empty-headline', 'font-weight')).toBe('var(--md-sys-typescale-headline-small-weight)')
    expect(['400', '500']).toContain(tokenValue('--md-sys-typescale-headline-small-weight'))
    expect(tokenUsage('src/catalogue/ShoppingList.css').undefinedTokens).toEqual([])
  })

  it('"Go to Items" navigates to #/items', () => {
    renderWith([], [], [])
    fireEvent.click(screen.getByRole('button', { name: 'Go to Items' }))
    expect(window.location.hash).toBe('#/items')
  })
})

describe('ShoppingList reading the live catalogue', () => {
  it('opens no listener of its own, and shows its data at once on a return from another route', () => {
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([{ ...bandages, state: 'out' }])
      return vi.fn()
    })
    watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
      cb([medicine])
      return vi.fn()
    })
    watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
      cb([pharmacy])
      return vi.fn()
    })
    const watchRecipes = vi.spyOn(recipes, 'watch')
    const listeners = [watchItems, watchCategories, watchShops, watchTags, watchAisles, watchStores, watchRecipeIngredientShop, watchRecipes]
    const opened = () => listeners.map((listener) => listener.mock.calls.length)
    function Routes({ route }: { route: 'list' | 'elsewhere' }) {
      return (
        <LiveCatalogueProvider db={fakeDb} watchers={testWatchers}>
          {route === 'list' ? <ShoppingList db={fakeDb} /> : <p>Elsewhere</p>}
        </LiveCatalogueProvider>
      )
    }

    const { rerender } = render(<Routes route="elsewhere" />)
    const openedByLiveCatalogue = opened()
    rerender(<Routes route="list" />)
    expect(opened()).toEqual(openedByLiveCatalogue)
    expect(screen.queryByText('Bandages')).toBeInTheDocument()

    rerender(<Routes route="elsewhere" />)
    rerender(<Routes route="list" />)
    expect(opened()).toEqual(openedByLiveCatalogue)
    expect(screen.queryByText('Bandages')).toBeInTheDocument()
  })
})

describe('ShoppingList alert banner spacing', () => {
  it('keeps 8dp above the banner and 16dp below it, before the first section heading', () => {
    expect(declaration('src/catalogue/ShoppingList.css', '.shopping-list > .ui-alert-banner', 'margin-block')).toBe('var(--md-sys-spacing-2) var(--md-sys-spacing-4)')
  })
})
