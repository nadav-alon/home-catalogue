import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue, core, recipes } from 'data-platform'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { ItemsManagerOnLiveCatalogue, watchers } from '../testing/itemsOnLiveCatalogue.tsx'
import { ItemsManager } from './ItemsManager.tsx'
import { LiveCatalogueProvider } from './liveCatalogue.tsx'
import type { ItemRecord } from './items.ts'
import type { CategoryRecord } from './categories.ts'
import type { ShopRecord } from './shops.ts'
import type { AisleRecord } from './aisles.ts'
import type { RecipeRecord } from './recipes.ts'
import { fakeRecipes } from './recipesFake.ts'
import type { TagRecord } from './tags.ts'
import { NO_ITEMS_FILTER, returnUrl, type AddItemHandoff, type ItemsFilter } from '../ui/route.ts'
import { setItemsFilter, useItemsFilter } from '../ui/useRoute.ts'
import { resetHash, untilHashChange, untilPopState } from '../testing/hash.ts'
import { bandages, bandagesWithBarcodes, cleaning, grocery, medicine, pharmacy } from './testFixtures.ts'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { choose } from '../testing/select.ts'
import { nextTask } from '../testing/nextTask.ts'
import { dialogField, addNewItem } from '../testing/addItem.ts'
import { resetPendingPop } from 'household-ui/testing/pendingPop.ts'
import { teardownDialogs } from 'household-ui/testing/dialog.ts'
import StorefrontIcon from '~icons/material-symbols/storefront'
import SellIcon from '~icons/material-symbols/sell'
import { declaration, mediaBlock, outsideMediaBlock, tokenUsage } from '../testing/css.ts'
import { stubModalDialog, keepEditing } from '../testing/dialog.ts'

const sheet = 'src/catalogue/ItemsManager.css'

const leaveTo = vi.fn()
vi.mock('../ui/useRoute.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../ui/useRoute.ts')>()),
  leaveTo: (url: unknown, id: unknown) => leaveTo(url, id),
}))

const watchItems = vi.fn()
const createItem = vi.fn()
const setItemState = vi.fn()
const updateItem = vi.fn()
const softDeleteItem = vi.fn()
const restoreItem = vi.fn()
const restoreItemWithEdit = vi.fn()
const attachBarcode = vi.fn()
const findDeletedItemByBarcode = vi.fn()
const findBarcodeHolders = vi.fn()
vi.mock('./items.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./items.ts')>()),
  watchItems: (db: unknown, cb: unknown) => watchItems(db, cb),
  createItem: (db: unknown, input: unknown) => createItem(db, input),
  setItemState: (db: unknown, item: unknown, state: unknown) => setItemState(db, item, state),
  updateItem: (db: unknown, previous: unknown, input: unknown, categories: unknown) =>
    updateItem(db, previous, input, categories),
  softDeleteItem: (db: unknown, item: unknown) => softDeleteItem(db, item),
  restoreItem: (db: unknown, item: unknown, categories: unknown, shops: unknown) => restoreItem(db, item, categories, shops),
  restoreItemWithEdit: (db: unknown, item: unknown, edit: unknown) => restoreItemWithEdit(db, item, edit),
  attachBarcode: (db: unknown, item: unknown, barcode: unknown, from: unknown) => attachBarcode(db, item, barcode, from),
  findBarcodeHolders: (db: unknown, items: unknown, barcode: unknown) => findBarcodeHolders(db, items, barcode),
  findDeletedItemByBarcode: (db: unknown, barcode: unknown) => findDeletedItemByBarcode(db, barcode),
}))

const watchCategories = vi.fn()
const createCategory = vi.fn()
vi.mock('./categories.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./categories.ts')>()),
  watchCategories: (db: unknown, cb: unknown) => watchCategories(db, cb),
  createCategory: (db: unknown, name: unknown, shopId: unknown) => createCategory(db, name, shopId),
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

const watchRecipes = vi.fn()
vi.mock('./recipes.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./recipes.ts')>()),
  watchRecipes: (db: unknown, cb: unknown) => watchRecipes(db, cb),
}))

const watchTags = vi.fn()
const createTag = vi.fn()
vi.mock('./tags.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tags.ts')>()),
  watchTags: (db: unknown, cb: unknown) => watchTags(db, cb),
  createTag: (db: unknown, name: unknown) => createTag(db, name),
}))

const linkIngredientsToItem = vi.fn()
vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  linkIngredientsToItem: (...args: unknown[]) => linkIngredientsToItem(...args),
}))

const fakeDb = { name: 'fake-db' } as unknown as Firestore


beforeEach(() => {
  stubModalDialog()
  watchItems.mockReset()
  leaveTo.mockReset()
  createItem.mockReset().mockResolvedValue(undefined)
  linkIngredientsToItem.mockReset().mockResolvedValue(undefined)
  setItemState.mockReset().mockResolvedValue(undefined)
  updateItem.mockReset().mockResolvedValue(undefined)
  softDeleteItem.mockReset().mockResolvedValue(undefined)
  restoreItem.mockReset().mockResolvedValue(undefined)
  restoreItemWithEdit.mockReset().mockResolvedValue(undefined)
  attachBarcode.mockReset().mockResolvedValue(undefined)
  findDeletedItemByBarcode.mockReset().mockResolvedValue(undefined)
  findBarcodeHolders.mockReset().mockResolvedValue([])
  watchCategories.mockReset()
  createCategory.mockReset()
  watchShops.mockReset()
  watchRecipes.mockReset().mockImplementation((_db: unknown, cb: (recipes: RecipeRecord[]) => void) => {
    cb([])
    return vi.fn()
  })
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
  localStorage.clear()
})

/** Records `history.back` calls and hash changes in the order they happen; call `stop` to detach. */
function recordHistoryOrder() {
  const order: string[] = []
  const back = history.back.bind(history)
  vi.spyOn(history, 'back').mockImplementation(() => {
    order.push('back')
    back()
  })
  const onHashChange = () => order.push(window.location.hash)
  window.addEventListener('hashchange', onHashChange)
  return { order, stop: () => window.removeEventListener('hashchange', onHashChange) }
}

/** The Items screen as the app mounts it: its filter read from, and written to, the URL hash. */
function RoutedItemsManager() {
  return <ItemsManagerOnLiveCatalogue db={fakeDb} filter={useItemsFilter()} onFilterChange={setItemsFilter} />
}

function renderWith(
  items: ItemRecord[] | undefined,
  categories: CategoryRecord[],
  shops: ShopRecord[],
  itemIds?: readonly core.ItemId[],
  onClearFilter?: (filter: ItemsFilter) => void,
  { tags, filter, handoff, routed }: { tags?: TagRecord[]; filter?: ItemsFilter; handoff?: AddItemHandoff; routed?: boolean } = {},
) {
  if (tags !== undefined) {
    watchTags.mockImplementation((_db: unknown, cb: (tags: TagRecord[]) => void) => {
      cb(tags)
      return vi.fn()
    })
  }
  let publishCategories: (categories: CategoryRecord[]) => void = () => {}
  let publishItems: (items: ItemRecord[]) => void = () => {}
  watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
    publishItems = cb
    if (items !== undefined) cb(items)
    return vi.fn()
  })
  watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
    publishCategories = cb
    cb(categories)
    return vi.fn()
  })
  let publishShops: (shops: ShopRecord[]) => void = () => {}
  watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
    publishShops = cb
    cb(shops)
    return vi.fn()
  })
  return {
    ...render(
      <TopAppBar title="Items">
        {routed ? (
          <RoutedItemsManager />
        ) : (
          <ItemsManagerOnLiveCatalogue db={fakeDb} itemIds={itemIds} onClearFilter={onClearFilter} filter={filter} handoff={handoff} />
        )}
      </TopAppBar>,
    ),
    publishCategories,
    publishItems,
    publishShops,
  }
}

const sweet: TagRecord = { id: catalogue.tagId('sweet'), name: 'sweet' }

function renderWithTags(tags: TagRecord[], items: ItemRecord[] = [bandages]) {
  let publishTags: (tags: TagRecord[]) => void = () => {}
  watchTags.mockImplementation((_db: unknown, cb: (tags: TagRecord[]) => void) => {
    publishTags = cb
    cb(tags)
    return vi.fn()
  })
  renderWith(items, [medicine], [pharmacy])
  return { publishTags }
}

/** The expand/collapse button in a Category's group heading, which the Category's filter chip shares its name with. */
function headingToggle(category: string) {
  return within(screen.getByRole('heading', { name: new RegExp(`^${category}`) })).getByRole('button')
}

afterEach(async () => {
  await teardownDialogs()
  vi.restoreAllMocks()
  resetPendingPop()
  resetHash()
  resetSnackbar()
})

describe('ItemsManager', () => {
  it('opens no listener of its own', () => {
    render(<ItemsManager db={fakeDb} />)

    for (const watch of [watchItems, watchCategories, watchShops, watchTags, watchAisles, watchRecipes]) expect(watch).not.toHaveBeenCalled()
  })

  it('shows its data at once when returned to, without opening the listeners again', () => {
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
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
    function Router({ onItems }: { onItems: boolean }) {
      return (
        <LiveCatalogueProvider db={fakeDb} watchers={watchers}>
          {onItems ? <ItemsManager db={fakeDb} /> : <p>Elsewhere</p>}
        </LiveCatalogueProvider>
      )
    }
    const { rerender } = render(<Router onItems={true} />)
    expect(screen.getByText('Bandages')).toBeInTheDocument()

    // From here the listeners never deliver again, so what the remounted screen shows can only have come from the store.
    for (const watch of [watchItems, watchCategories, watchShops]) watch.mockImplementation(() => vi.fn())
    rerender(<Router onItems={false} />)
    rerender(<Router onItems={true} />)

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(watchItems).toHaveBeenCalledTimes(1)
  })

  it('leaves the title to the top app bar, with no heading of its own', () => {
    renderWith([bandages], [medicine], [pharmacy])

    const headings = screen.getAllByRole('heading', { name: 'Items' })
    expect(headings).toHaveLength(1)
    expect(screen.getByRole('banner')).toContainElement(headings[0])
  })

  it('shows exactly the Items whose ids are given, ignoring unknown ids', () => {
    const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }
    const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
    renderWith([bandages, soap, tape], [medicine, cleaning], [pharmacy, grocery], [soap.id, tape.id, core.itemId('gone')])

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('names a single filtered Item in a chip in place of the search box', () => {
    renderWith([bandages], [medicine], [pharmacy], [bandages.id])

    const chip = screen.getByText('Scanned: Bandages').parentElement!
    expect(within(chip).getByRole('button', { name: 'Clear scanned filter' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Search Items')).not.toBeInTheDocument()
  })

  it('counts several filtered Items in the chip, not counting unknown ids', () => {
    const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
    renderWith([bandages, tape], [medicine], [pharmacy], [bandages.id, tape.id, core.itemId('gone')])

    expect(screen.getByText('Scanned: 2 Items')).toBeInTheDocument()
  })

  it('ignores earlier search text once the Items are filtered by id', () => {
    const { rerender } = renderWith([bandages], [medicine], [pharmacy])
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'zzz' } })

    rerender(<ItemsManagerOnLiveCatalogue db={fakeDb} itemIds={[bandages.id]} />)

    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it('says no scanned Items were found when every id is unknown', () => {
    renderWith([bandages], [medicine], [pharmacy], [core.itemId('gone')])

    expect(screen.getByText('No scanned Items found.')).toBeInTheDocument()
    expect(screen.getByText('Scanned: no Items')).toBeInTheDocument()
    expect(screen.queryByText(/^No Items match/)).not.toBeInTheDocument()
  })

  it('calls onClearFilter when the chip is dismissed', () => {
    const onClearFilter = vi.fn()
    renderWith([bandages], [medicine], [pharmacy], [bandages.id], onClearFilter)

    fireEvent.click(screen.getByRole('button', { name: 'Clear scanned filter' }))

    expect(onClearFilter).toHaveBeenCalledOnce()
  })

  it('changes State on a filtered row', () => {
    const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery], [soap.id])

    fireEvent.click(within(screen.getByRole('group', { name: 'State for Dish soap' })).getByRole('button', { name: 'out' }))

    expect(setItemState).toHaveBeenCalledWith(fakeDb, soap, 'out')
  })

  it('groups Items by Category', () => {
    const soap: ItemRecord = {
      id: core.itemId('soap'),
      name: 'Dish soap',
      state: 'enough',
      categoryId: cleaning.id,
      necessity: 'important',
      tagIds: [],
    }
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    expect(screen.getByRole('heading', { name: 'Medicine' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cleaning' })).toBeInTheDocument()
    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('leaves out a Category with no Items', () => {
    renderWith([], [medicine, cleaning], [pharmacy, grocery])

    expect(screen.queryByRole('heading', { name: 'Medicine' })).not.toBeInTheDocument()
  })

  it("shows each Item's name, State, brand note and Necessity in its row", () => {
    const waterproofBandages: ItemRecord = { ...bandages, brandNote: 'the waterproof ones' }
    renderWith([waterproofBandages], [medicine], [pharmacy])

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('enough · the waterproof ones · essential')).toBeInTheDocument()
  })

  it('keeps an Item row to one line with an icon-only State control trailing', () => {
    renderWith([bandages], [medicine], [pharmacy])

    const row = screen.getByRole('listitem')
    expect(row.closest('.item-group__items')).not.toBeNull()
    expect(row).toHaveClass('ui-list-row--two-line')
    expect(row).not.toHaveClass('ui-list-row--stack-trailing')
    expect(row.querySelector('.ui-list-row__trailing .ui-segmented--icon-only')).not.toBeNull()
    expect(within(row).getByText('enough · essential')).toBeInTheDocument()
    for (const part of ['headline', 'supporting']) {
      expect(declaration(sheet, `.item-group__items .ui-list-row__${part}`, 'white-space')).toBe('nowrap')
      expect(declaration(sheet, `.item-group__items .ui-list-row__${part}`, 'text-overflow')).toBe('ellipsis')
      expect(declaration(sheet, `.item-group__items .ui-list-row__${part}`, 'overflow')).toBe('hidden')
    }
  })

  it('has no inline edit form on a row', () => {
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.queryByLabelText('Edit Bandages')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save Bandages' })).not.toBeInTheDocument()
  })

  it('lists Uncategorised last, after every Category', () => {
    const orphan: ItemRecord = {
      id: core.itemId('orphan'),
      name: 'Mystery item',
      state: 'enough',
      categoryId: catalogue.categoryId('deleted-category'),
      necessity: 'important',
      tagIds: [],
    }
    renderWith([orphan, bandages], [medicine], [pharmacy])

    const headings = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Medicine', 'Uncategorised'])
  })
})

describe('an Item whose Category is not in the local list', () => {
  const orphan: ItemRecord = {
    id: core.itemId('orphan'),
    name: 'Mystery item',
    state: 'enough',
    categoryId: catalogue.categoryId('deleted-category'),
    necessity: 'important',
    tagIds: [],
  }

  it('is grouped under "Uncategorised" instead of disappearing', () => {
    renderWith([orphan], [medicine], [pharmacy])

    expect(screen.getByRole('heading', { name: 'Uncategorised' })).toBeInTheDocument()
    expect(screen.getByText('Mystery item')).toBeInTheDocument()
  })
})

describe('adding an Item', () => {
  function openDialog() {
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
  }

  it('labels the FAB "Add Item" in visible text', () => {
    renderWith([], [medicine], [pharmacy])

    const fab = screen.getByRole('button', { name: 'Add Item' })
    expect(fab).toHaveTextContent('Add Item')
  })

  it('opens the dialog empty from the FAB', () => {
    renderWith([], [medicine], [pharmacy])

    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    openDialog()

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })

  it('offers every Category and Necessity, and every Shop as an override choice', () => {
    renderWith([], [medicine, cleaning], [pharmacy, grocery])
    openDialog()

    expect(screen.getByRole('option', { name: 'Medicine' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Cleaning' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'essential' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Pharmacy' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Grocery' })).toBeInTheDocument()
  })

  it('creates a new Item with the chosen Category, Necessity and an optional brand note', async () => {
    renderWith([], [medicine, cleaning], [pharmacy, grocery])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    fireEvent.input(screen.getByLabelText('Brand note'), { target: { value: 'the waterproof ones' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(createItem).toHaveBeenCalledWith(fakeDb, {
      name: 'Bandages',
      state: 'enough',
      brandNote: 'the waterproof ones',
      categoryId: medicine.id,
      necessity: 'essential',
      shopId: undefined,
      tagIds: [],
    })
  })

  it('offers every State in the Add Item dialog, defaulting to enough', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    const state = screen.getByLabelText('State')
    expect(state).toHaveValue('enough')
    expect(within(state).getAllByRole('option').map((option) => option.textContent)).toEqual(['enough', 'running low', 'out'])
  })

  it('creates a new Item at the chosen State', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    choose(screen.getByLabelText('State'), 'out')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ name: 'Bandages', state: 'out' }))
  })

  it('shows "Added <Item>" once a new Item is saved', async () => {
    renderWith([], [medicine], [pharmacy])
    render(<SnackbarHost />)
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bleach' } })
    addNewItem(createItem, core.itemId('bleach'), medicine.id)

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Added Bleach'))
  })

  it('shows no snackbar and saves nothing when validation refuses the save', async () => {
    renderWith([], [medicine], [pharmacy])
    render(<SnackbarHost />)
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await nextTask()

    expect(createItem).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('closes the dialog once the Item is saved', async () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('keeps the dialog open with the error and the typed values when saving fails', async () => {
    createItem.mockRejectedValue(new Error('Could not reach the database'))
    renderWith([], [medicine], [pharmacy])
    render(<SnackbarHost />)
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the database')
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Bandages')
    expect(dialogField('Category')).toHaveValue(medicine.id)
    expect(screen.getByLabelText('Necessity')).toHaveValue('essential')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('creates a new Item with a Shop override', async () => {
    renderWith([], [medicine, cleaning], [pharmacy, grocery])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    choose(screen.getByLabelText('Shop override'), grocery.id)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(createItem).toHaveBeenCalledWith(fakeDb, {
      name: 'Bandages',
      state: 'enough',
      brandNote: undefined,
      categoryId: medicine.id,
      necessity: 'essential',
      shopId: grocery.id,
      tagIds: [],
    })
  })

  it('refuses to add an Item with a blank name, without calling createItem', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
    expect(createItem).not.toHaveBeenCalled()
  })

  it('shows every invalid field at once, each on its own field', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByLabelText('Name')).toBeInvalid()
    expect(dialogField('Category')).toBeInvalid()
    expect(screen.getByLabelText('Necessity')).toBeInvalid()
    expect(screen.getByLabelText('Brand note')).toBeValid()
    expect(createItem).not.toHaveBeenCalled()
  })

  it('clears the name error once a name is typed, without saving again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })

    expect(screen.getByLabelText('Name')).toBeValid()
    expect(dialogField('Category')).toHaveAccessibleDescription('Choose a Category.')
  })

  it('refuses to add an Item without choosing a Category', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(dialogField('Category')).toHaveAccessibleDescription('Choose a Category.')
    expect(createItem).not.toHaveBeenCalled()
  })

  it('clears the Category error once a Category is chosen, without saving again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(dialogField('Category')).toHaveAccessibleDescription('Choose a Category.')
    choose(dialogField('Category'), medicine.id)

    expect(dialogField('Category')).toBeValid()
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
  })

  it('clears the Category error when "+ New Category" is picked, without saving again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(dialogField('Category')).toHaveAccessibleDescription('Choose a Category.')
    choose(dialogField('Category'), '+new')

    expect(dialogField('Category')).toBeValid()
    expect(screen.getByRole('button', { name: 'Create Category' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
  })

  it('clears the Necessity error once a Necessity is chosen, without saving again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByLabelText('Necessity')).toHaveAccessibleDescription('Choose a Necessity.')
    choose(screen.getByLabelText('Necessity'), 'essential')

    expect(screen.getByLabelText('Necessity')).toBeValid()
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
  })

  it('refuses to add an Item without choosing a Necessity', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bandages' } })
    choose(dialogField('Category'), medicine.id)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByLabelText('Necessity')).toHaveAccessibleDescription('Choose a Necessity.')
    expect(createItem).not.toHaveBeenCalled()
  })
})

describe('the Item dialog layout', () => {
  function openAddDialog() {
    renderWith([], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('confirms the desktop Add Item dialog with a text button', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    openAddDialog()
    const dialog = screen.getByRole('dialog', { name: 'Add Item' })

    expect(dialog).not.toHaveClass('ui-dialog--full-screen')
    expect(within(dialog.querySelector('form') as HTMLElement).getByRole('button', { name: 'Add' })).toHaveClass('ui-button--text')
  })

  it('is a full-screen dialog whose header Add submits the form below 600px', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    openAddDialog()
    const dialog = screen.getByRole('dialog', { name: 'Add Item' })

    expect(dialog).toHaveClass('ui-dialog--full-screen')
    const save = within(dialog.querySelector('.ui-dialog__header') as HTMLElement).getByRole('button', { name: 'Add' })
    expect(save).toHaveAttribute('type', 'submit')
    expect(save).toHaveAttribute('form', dialog.querySelector('form')?.id)
    fireEvent.click(save)
    expect(await screen.findByText('An Item needs a name.')).toBeInTheDocument()
  })

  it('keeps the new Category buttons outside any DialogActions main part, which the full-screen kit hides', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    openAddDialog()
    choose(within(screen.getByRole('dialog', { name: 'Add Item' })).getByLabelText('Category'), '+new')

    for (const name of ['Cancel new Category', 'Create Category']) {
      expect(screen.getByRole('button', { name }).closest('.ui-dialog-actions__main')).toBeNull()
    }
  })

  it('opens with focus in Name when adding', () => {
    openAddDialog()

    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
  })

  it('opens with focus in Name when editing', () => {
    renderWith([bandages], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: /^Bandages/ }))

    expect(screen.getByRole('dialog', { name: 'Edit Item' })).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
  })

  it('moves focus to the first invalid field when Add fails validation', () => {
    openAddDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(document.activeElement).toBe(within(screen.getByRole('dialog', { name: 'Add Item' })).getByLabelText('Category'))
  })

  it('keeps the actions row outside the scrolling form body in its stylesheet', () => {
    const sheet = 'src/catalogue/ItemDialog.css'

    expect(declaration(sheet, '.item-dialog[open]', 'flex-direction')).toBe('column')
    expect(declaration(sheet, '.item-dialog .item-form', 'flex')).toBe('1')
    expect(declaration(sheet, '.item-dialog .item-form', 'min-height')).toBe('0')
    expect(declaration(sheet, '.item-form__body', 'overflow-y')).toBe('auto')
    expect(declaration(sheet, '.item-form__body', 'flex')).toBe('1')
    expect(declaration(sheet, '.item-form__body', 'min-height')).toBe('0')
    expect(declaration(sheet, '.item-form__body', 'padding-block-start')).toBe('var(--md-sys-spacing-2)')
    expect(declaration(sheet, '.item-form', 'overflow-y')).toBeUndefined()
    expect(declaration(sheet, '.item-form', 'overflow')).toBeUndefined()
    openAddDialog()
    const form = screen.getByRole('dialog', { name: 'Add Item' }).querySelector('form') as HTMLElement
    const actions = form.querySelector('.ui-dialog-actions') as HTMLElement
    expect(form.querySelector('.item-form__body')).not.toContainElement(actions)
  })
})

describe('editing an Item', () => {
  const waterproofBandages: ItemRecord = { ...bandages, brandNote: 'the waterproof ones', shopId: grocery.id }

  function openRow(name: string) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
  }

  it('opens the dialog prefilled from the tapped row', () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])

    openRow('Bandages')

    expect(screen.getByRole('dialog', { name: 'Edit Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Bandages')
    expect(screen.getByLabelText('Brand note')).toHaveValue('the waterproof ones')
    expect(dialogField('Category')).toHaveValue(medicine.id)
    expect(screen.getByLabelText('Necessity')).toHaveValue('essential')
    expect(screen.getByLabelText('Shop override')).toHaveValue(grocery.id)
  })

  it('clears the name error once a name is typed, without saving again', () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])
    openRow('Bandages')

    fireEvent.input(screen.getByLabelText('Name'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('An Item needs a name.')
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })

    expect(screen.getByLabelText('Name')).toBeValid()
  })

  it('has no State field in the Edit Item dialog', () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])

    openRow('Bandages')

    expect(within(screen.getByRole('dialog', { name: 'Edit Item' })).queryByLabelText('State')).not.toBeInTheDocument()
  })

  it('shows no snackbar when an existing Item is edited', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    render(<SnackbarHost />)

    openRow('Bandages')
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('updates that Item on save, and closes', async () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])

    openRow('Bandages')
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    choose(screen.getByLabelText('Shop override'), '')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateItem).toHaveBeenCalledWith(fakeDb, waterproofBandages, {
      name: 'Plasters',
      brandNote: 'the waterproof ones',
      categoryId: medicine.id,
      necessity: 'essential',
      shopId: undefined,
      tagIds: [],
    }, expect.anything())
    expect(createItem).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('deletes that Item and closes the dialog at once, without waiting on the write', () => {
    softDeleteItem.mockReturnValue(new Promise(() => {}))
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(softDeleteItem).toHaveBeenCalledWith(fakeDb, waterproofBandages)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('offers Undo in a snackbar, which restores the deleted Item', () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])
    render(<SnackbarHost />)

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(screen.getByRole('status')).toHaveTextContent('Deleted Bandages')
    expect(restoreItem).not.toHaveBeenCalled()
    const hashBeforeUndo = window.location.hash
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(restoreItem).toHaveBeenCalledWith(fakeDb, waterproofBandages, [medicine, cleaning], [pharmacy, grocery])
    expect(window.location.hash).toBe(hashBeforeUndo)
  })

  it('hands Undo the Categories as they are when it is pressed, not when the Item was deleted', () => {
    const { publishCategories } = renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])
    render(<SnackbarHost />)

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    act(() => publishCategories([cleaning]))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(restoreItem).toHaveBeenCalledWith(fakeDb, waterproofBandages, [cleaning], [pharmacy, grocery])
  })

  it('hands Undo the Shops as they are when it is pressed, not when the Item was deleted', () => {
    const { publishShops } = renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])
    render(<SnackbarHost />)

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    act(() => publishShops([grocery]))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(restoreItem).toHaveBeenCalledWith(fakeDb, waterproofBandages, [medicine, cleaning], [grocery])
  })

  it('does not hand Undo a Category list that has not loaded as if every Category were deleted', () => {
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([waterproofBandages])
      return vi.fn()
    })
    watchCategories.mockImplementation(() => vi.fn())
    watchShops.mockImplementation(() => vi.fn())
    render(<ItemsManagerOnLiveCatalogue db={fakeDb} />)
    render(<SnackbarHost />)

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(restoreItem).toHaveBeenCalledWith(
      fakeDb,
      waterproofBandages,
      [{ id: waterproofBandages.categoryId }],
      [{ id: waterproofBandages.shopId }],
    )
  })

  it('offers no Delete when adding an Item', () => {
    renderWith([], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('updates from the Item as it is at save time when it changed while the dialog was open', () => {
    renderWith([waterproofBandages], [medicine, cleaning], [pharmacy, grocery])
    const pushItems = watchItems.mock.calls[0]![1] as (items: ItemRecord[]) => void

    openRow('Bandages')
    const movedElsewhere: ItemRecord = { ...waterproofBandages, categoryId: cleaning.id, shopId: undefined }
    act(() => pushItems([movedElsewhere]))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateItem).toHaveBeenCalledWith(fakeDb, movedElsewhere, expect.anything(), expect.anything())
  })

  it('sets the Barcodes heading through SectionHeading', () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    openRow('Bandages')

    expect(screen.getByRole('heading', { name: 'Barcodes', level: 3 })).toHaveClass('ui-section-heading')
  })

  it("lists the Item's barcodes as digits", () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    openRow('Bandages')

    const list = within(screen.getByRole('region', { name: 'Barcodes' })).getByRole('list')
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['12345678', '1234567890123'])
  })

  it('puts each remove button last in its row, after the value, in the classes the sheet styles', () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    openRow('Bandages')

    const rows = within(screen.getByRole('region', { name: 'Barcodes' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).toHaveClass('item-form__barcode')
      expect(row.firstElementChild).toHaveClass('item-form__barcode-value')
      expect(row.lastElementChild).toBe(within(row).getByRole('button', { name: /^Remove barcode / }))
    }
    const sheet = 'src/catalogue/ItemDialog.css'
    expect(declaration(sheet, '.item-form__barcode', 'justify-content')).toBe('space-between')
    expect(declaration(sheet, '.item-form__barcode-value', 'min-width')).toBe('0')
  })

  it('removes a barcode on save, leaving the others', async () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Remove barcode 12345678' }))
    expect(screen.queryByText('12345678')).not.toBeInTheDocument()
    expect(updateItem).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1))
    expect(updateItem).toHaveBeenCalledWith(
      fakeDb,
      bandagesWithBarcodes,
      expect.objectContaining({ removedBarcodes: [core.barcode('12345678')] }),
      expect.anything(),
    )
  })

  it('leaves the barcodes alone when the Item is saved without pressing ✕', async () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    openRow('Bandages')
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1))
    expect(updateItem.mock.calls[0]![2]).not.toHaveProperty('removedBarcodes')
  })

  it('lists a barcode attached to the Item while the dialog is open', () => {
    renderWith([bandages], [medicine], [pharmacy])
    const pushItems = watchItems.mock.calls[0]![1] as (items: ItemRecord[]) => void

    openRow('Bandages')
    expect(screen.queryByRole('region', { name: 'Barcodes' })).not.toBeInTheDocument()
    act(() => pushItems([bandagesWithBarcodes]))

    expect(screen.getByText('12345678')).toBeInTheDocument()
  })

  it('hides the barcodes section when the Item has none', () => {
    renderWith([bandages, { ...bandages, id: core.itemId('gauze'), name: 'Gauze', barcodes: [] }], [medicine], [pharmacy])

    openRow('Bandages')
    expect(screen.queryByRole('region', { name: 'Barcodes' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    openRow('Gauze')
    expect(screen.queryByRole('region', { name: 'Barcodes' })).not.toBeInTheDocument()
  })

  it('has no barcodes section when adding an Item', () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Barcodes' })).not.toBeInTheDocument()
  })

  it('does not open from the State buttons on the row', () => {
    renderWith([bandages], [medicine], [pharmacy])

    const group = screen.getByRole('group', { name: 'State for Bandages' })
    fireEvent.click(within(group).getByRole('button', { name: 'out' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens the FAB dialog empty again after an edit', () => {
    renderWith([bandages], [medicine], [pharmacy])

    openRow('Bandages')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })
})

/** Opens the Bandages Item's dialog from its row. */
function openBandages() {
  fireEvent.click(screen.getByRole('button', { name: 'Bandages enough · essential' }))
}

describe('leaving the Item dialog with unsaved edits', () => {
  async function fillAndLeave(leave: () => void) {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    await waitFor(() => expect(history.state).toHaveProperty('ui-dialog'))
    leave()
  }

  async function fillAndDiscard(leave: () => void) {
    await fillAndLeave(leave)
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }))
  }

  afterEach(() => history.replaceState(null, ''))

  it('spaces the fields vertically', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()

    const form = screen.getByLabelText('Name').closest('form')
    expect(form).toHaveClass('item-form')
    const { used, undefinedTokens } = tokenUsage('src/catalogue/ItemDialog.css')
    expect(used.length).toBeGreaterThan(0)
    expect(undefinedTokens).toEqual([])
  })

  it('puts Save last, with Delete apart from Cancel and Save', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()

    const dialog = screen.getByRole('dialog')
    const save = within(dialog).getByRole('button', { name: 'Save' })
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
    const del = within(dialog).getByRole('button', { name: 'Delete' })
    const buttons = within(dialog).getAllByRole('button')
    expect(buttons[buttons.length - 1]).toBe(save)
    expect(cancel.parentElement).toBe(save.parentElement)
    expect(del.parentElement).not.toBe(cancel.parentElement)
    expect(del.parentElement).toHaveClass('ui-dialog-actions__destructive')
  })

  it('spaces the New Category fields like the rest of the form', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    const option = screen.getByRole<HTMLOptionElement>('option', { name: '+ New Category' })
    choose(dialogField('Category'), option.value)

    expect(screen.getByLabelText('New Category name').closest('.item-form__group')).toBe(
      screen.getByLabelText('Default Shop').closest('.item-form__group'),
    )
  })

  it('discards the edit on Cancel once confirmed', async () => {
    await fillAndDiscard(() => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' })))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(updateItem).not.toHaveBeenCalled()
    expect(createItem).not.toHaveBeenCalled()
    await waitFor(() => expect(history.state?.['ui-dialog']).toBeUndefined())
  })

  it('returns exactly one step on the Back after Cancel', async () => {
    // jsdom delivers a hash change's popstate asynchronously; each must land before the dialog opens, or it is taken for a pop the dialog issued.
    await untilPopState(() => (window.location.hash = '#/start'))
    await untilPopState(() => (window.location.hash = '#/items'))
    await fillAndDiscard(() => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' })))
    await waitFor(() => expect(history.state?.['ui-dialog']).toBeUndefined())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(window.location.hash).toBe('#/items')

    history.back()

    await waitFor(() => expect(window.location.hash).toBe('#/start'))
  })

  it('discards the edit on back once confirmed', async () => {
    await fillAndDiscard(() => history.back())

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(updateItem).not.toHaveBeenCalled()
    expect(createItem).not.toHaveBeenCalled()
  })

  it('discards the edit on Escape once confirmed', async () => {
    await fillAndDiscard(() => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true })))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(updateItem).not.toHaveBeenCalled()
    expect(createItem).not.toHaveBeenCalled()
  })

  const leavers: Record<string, () => void> = {
    'Cancel': () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' })),
    back: () => history.back(),
    Escape: () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true })),
  }

  for (const [name, leave] of Object.entries(leavers)) {
    it(`asks on ${name} and keeps the edit on Keep editing`, async () => {
      await fillAndLeave(leave)

      expect(await screen.findByText('Discard changes?')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.getByLabelText('Name')).toHaveValue('Plasters')
    })
  }

  it('asks on a backdrop tap and keeps the edit on Keep editing', async () => {
    await fillAndLeave(() => {
      const dialog = screen.getByRole('dialog')
      dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 300, x: 100, y: 100, width: 200, height: 200, toJSON: () => ({}) })
      fireEvent.mouseDown(dialog, { clientX: 50, clientY: 200 })
      fireEvent.click(dialog, { clientX: 50, clientY: 200 })
    })

    keepEditing()
    expect(screen.getByLabelText('Name')).toHaveValue('Plasters')
  })

  it('closes at once from Cancel when no field differs from how it opened', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes at once when an edit is typed back to how the field opened', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: bandages.name } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
  })

  it('asks when an Add Item dialog has anything typed', () => {
    renderWith([bandages], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Soap' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    keepEditing()
  })

  it('counts text typed into the Tags field as an unsaved edit', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: 'sti' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    keepEditing()
  })

  it('counts an open "+ New Category" prompt as an unsaved edit', () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    choose(dialogField('Category'), '+new')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    keepEditing()
  })

  it('counts a removed barcode as an unsaved edit', () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])
    openBandages()
    fireEvent.click(screen.getByRole('button', { name: 'Remove barcode 12345678' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    keepEditing()
  })

  it('saves and deletes without asking', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    openBandages()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openBandages()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Discard changes?')).toBeNull()
  })

  it('keeps a removed barcode on Cancel', async () => {
    renderWith([bandagesWithBarcodes], [medicine], [pharmacy])
    openBandages()
    fireEvent.click(screen.getByRole('button', { name: 'Remove barcode 12345678' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openBandages()

    expect(updateItem).not.toHaveBeenCalled()
    expect(screen.getByText('12345678')).toBeInTheDocument()
  })

  it('reopens on the Item as saved, not as edited', async () => {
    await fillAndDiscard(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openBandages()

    expect(screen.getByLabelText('Name')).toHaveValue('Bandages')
  })
})

describe("changing an Item's State", () => {
  it('sets the State with one tap', () => {
    renderWith([bandages], [medicine], [pharmacy])

    const group = screen.getByRole('group', { name: 'State for Bandages' })
    fireEvent.click(within(group).getByRole('button', { name: 'running low' }))

    expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, 'running low')
  })

  it('acknowledges a State change with an Undo snackbar that restores the previous State', () => {
    renderWith([bandages], [medicine], [pharmacy])
    render(<SnackbarHost />)

    const group = screen.getByRole('group', { name: 'State for Bandages' })
    fireEvent.click(within(group).getByRole('button', { name: 'running low' }))

    expect(screen.getByRole('status')).toHaveTextContent('Marked Bandages running low')
    setItemState.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(setItemState).toHaveBeenCalledWith(fakeDb, bandages, bandages.state)
  })

  it("marks the Item's current State as pressed", () => {
    renderWith([bandages], [medicine], [pharmacy])

    const group = screen.getByRole('group', { name: 'State for Bandages' })
    expect(within(group).getByRole('button', { name: 'enough' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'running low' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('taps on the current State as a no-op', () => {
    renderWith([bandages], [medicine], [pharmacy])

    const group = screen.getByRole('group', { name: 'State for Bandages' })
    fireEvent.click(within(group).getByRole('button', { name: 'enough' }))

    expect(setItemState).not.toHaveBeenCalled()
  })
})

describe('searching Items', () => {
  const soap: ItemRecord = {
    id: core.itemId('soap'),
    name: 'Dish soap',
    state: 'enough',
    categoryId: cleaning.id,
    necessity: 'important',
    tagIds: [],
  }

  it('filters rows by name, ignoring case', () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'BAND' } })

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()
  })

  it('shows Items carrying a Tag whose name matches, plus Items whose names match', () => {
    const sweetener: ItemRecord = { ...soap, id: core.itemId('sweetener'), name: 'Sweetener' }
    const jam: ItemRecord = { ...soap, id: core.itemId('jam'), name: 'Jam', tagIds: [sweet.id] }
    renderWithTags([sweet], [bandages, soap, jam, sweetener])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: ' SWEET ' } })

    expect(screen.getByText('Jam')).toBeInTheDocument()
    expect(screen.getByText('Sweetener')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()
  })

  it('stops matching the name of a Tag once it is no longer live', () => {
    const jam: ItemRecord = { ...soap, id: core.itemId('jam'), name: 'Jam', tagIds: [sweet.id] }
    const { publishTags } = renderWithTags([sweet], [bandages, jam])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'sweet' } })
    expect(screen.getByText('Jam')).toBeInTheDocument()

    act(() => {
      publishTags([])
    })

    expect(screen.queryByText('Jam')).not.toBeInTheDocument()
  })

  it('hides a group left with no matching rows', () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'soap' } })

    expect(screen.queryByRole('heading', { name: 'Medicine' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cleaning' })).toBeInTheDocument()
  })

  it('hides the Uncategorised group when the search matches none of its Items', () => {
    const orphan: ItemRecord = {
      id: core.itemId('orphan'),
      name: 'Mystery item',
      state: 'enough',
      categoryId: catalogue.categoryId('deleted-category'),
      necessity: 'important',
      tagIds: [],
    }
    renderWith([bandages, orphan], [medicine], [pharmacy])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'band' } })

    expect(screen.getByRole('heading', { name: 'Medicine' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Uncategorised' })).not.toBeInTheDocument()
  })
})

describe('the empty state', () => {
  it('says so when there are no Items', () => {
    renderWith([], [medicine], [pharmacy])

    expect(screen.getByText('No Items yet.')).toBeInTheDocument()
  })

  it('says so when the search matches no Item', () => {
    renderWith([bandages], [medicine], [pharmacy])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'zzz' } })

    expect(screen.getByText('No Items match "zzz".')).toBeInTheDocument()
    expect(screen.queryByText('No Items yet.')).not.toBeInTheDocument()
  })

  it('is not shown before the first Items snapshot arrives', () => {
    watchItems.mockImplementation(() => vi.fn())
    watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
      cb([medicine])
      return vi.fn()
    })
    watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
      cb([pharmacy])
      return vi.fn()
    })
    render(<ItemsManagerOnLiveCatalogue db={fakeDb} />)

    expect(screen.queryByText(/^No Items/)).not.toBeInTheDocument()
  })

  it('is not shown while Items are listed', () => {
    renderWith([bandages], [medicine], [pharmacy])

    expect(screen.queryByText(/^No Items/)).not.toBeInTheDocument()
  })
})

describe('adding a Category from the Item dialog', () => {
  function openDialog() {
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
  }

  function chooseNewCategory() {
    const option = screen.getByRole<HTMLOptionElement>('option', { name: '+ New Category' })
    choose(dialogField('Category'), option.value)
  }

  it('lists "+ New Category" in the Category picker', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()

    expect(
      within(dialogField('Category')).getByRole('option', { name: '+ New Category' }),
    ).toBeInTheDocument()
  })

  it('asks for a name and a default Shop when "+ New Category" is chosen', () => {
    renderWith([], [medicine], [pharmacy, grocery])
    openDialog()
    expect(screen.queryByLabelText('New Category name')).not.toBeInTheDocument()

    chooseNewCategory()

    expect(screen.getByLabelText('New Category name')).toHaveValue('')
    expect(screen.getByLabelText('Default Shop')).toBeInTheDocument()
  })

  it('creates the Category and selects it, keeping what was typed in the dialog', async () => {
    const created: CategoryRecord = {
      ...cleaning,
      id: catalogue.categoryId('first-aid'),
      name: 'First aid',
      defaultShopId: pharmacy.id,
    }
    const { publishCategories } = renderWith([], [medicine], [pharmacy, grocery])
    createCategory.mockImplementation(() => {
      publishCategories([medicine, created])
      return Promise.resolve(created.id)
    })
    openDialog()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })

    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    await waitFor(() => expect(dialogField('Category')).toHaveValue(created.id))
    expect(createCategory).toHaveBeenCalledWith(fakeDb, 'First aid', pharmacy.id)
    expect(screen.getByLabelText('Name')).toHaveValue('Plasters')
    expect(screen.queryByLabelText('New Category name')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
  })

  it('lays the new Category actions out side by side like the dialog action row, Cancel before Create', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()

    const cancel = screen.getByRole('button', { name: 'Cancel new Category' })
    const create = screen.getByRole('button', { name: 'Create Category' })
    expect(cancel.parentElement).toHaveClass('item-form__prompt-actions')
    expect(create.parentElement).toBe(cancel.parentElement)
    expect(cancel.nextElementSibling).toBe(create)
  })

  it('shows "+ New Category" in the picker while the prompt is open and restores the previous selection when it is cancelled', () => {
    renderWith([], [medicine, cleaning], [pharmacy])
    openDialog()
    choose(dialogField('Category'), cleaning.id)

    chooseNewCategory()
    expect(dialogField('Category')).toHaveValue('+new')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel new Category' }))

    expect(dialogField('Category')).toHaveValue(cleaning.id)
    expect(screen.queryByLabelText('New Category name')).not.toBeInTheDocument()
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('closes the prompt when a real Category is chosen while it is open', () => {
    renderWith([], [medicine, cleaning], [pharmacy])
    openDialog()

    chooseNewCategory()
    choose(dialogField('Category'), medicine.id)

    expect(dialogField('Category')).toHaveValue(medicine.id)
    expect(screen.queryByLabelText('New Category name')).not.toBeInTheDocument()
  })

  it('keeps the typed draft when "+ New Category" is chosen again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })

    chooseNewCategory()

    expect(screen.getByLabelText('New Category name')).toHaveValue('First aid')
  })

  it('creates the Category on Enter in the name field instead of submitting the Item', async () => {
    const created: CategoryRecord = { ...cleaning, id: catalogue.categoryId('first-aid'), name: 'First aid' }
    const { publishCategories } = renderWith([], [medicine], [pharmacy])
    createCategory.mockImplementation(() => {
      publishCategories([medicine, created])
      return Promise.resolve(created.id)
    })
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)

    const notPrevented = fireEvent.keyDown(screen.getByLabelText('New Category name'), { key: 'Enter' })

    expect(notPrevented).toBe(false)
    await waitFor(() => expect(dialogField('Category')).toHaveValue(created.id))
    expect(createCategory).toHaveBeenCalledWith(fakeDb, 'First aid', pharmacy.id)
    expect(createItem).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
  })

  it('clears the Category error when the new Category is created after Add was pressed meanwhile', async () => {
    const created: CategoryRecord = { ...cleaning, id: catalogue.categoryId('first-aid'), name: 'First aid' }
    const { publishCategories } = renderWith([], [medicine], [pharmacy])
    let resolveCreate: (id: typeof created.id) => void = () => {}
    createCategory.mockReturnValue(new Promise<typeof created.id>((resolve) => (resolveCreate = resolve)))
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(dialogField('Category')).toHaveAccessibleDescription('Choose a Category.')
    act(() => publishCategories([medicine, created]))
    resolveCreate(created.id)

    await waitFor(() => expect(dialogField('Category')).toHaveValue(created.id))
    expect(dialogField('Category')).toBeValid()
  })

  it('ends on the new Category when the snapshot listing it arrives after createCategory resolves', async () => {
    const created: CategoryRecord = { ...cleaning, id: catalogue.categoryId('first-aid'), name: 'First aid' }
    const { publishCategories } = renderWith([], [medicine], [pharmacy])
    createCategory.mockResolvedValue(created.id)
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))
    await waitFor(() => expect(screen.queryByLabelText('New Category name')).not.toBeInTheDocument())

    act(() => publishCategories([medicine, created]))

    expect(dialogField('Category')).toHaveValue(created.id)
  })

  it('refuses a blank name on the name field, without calling createCategory', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)

    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    expect(screen.getByLabelText('New Category name')).toHaveAccessibleDescription('A Category needs a name.')
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('refuses a missing default Shop on the Shop field, without calling createCategory', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })

    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    expect(screen.getByLabelText('Default Shop')).toHaveAccessibleDescription('Choose a default Shop.')
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('clears the name error once a name is typed, without pressing Create Category again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))
    expect(screen.getByLabelText('New Category name')).toHaveAccessibleDescription('A Category needs a name.')

    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })

    expect(screen.getByLabelText('New Category name')).toBeValid()
    expect(screen.getByLabelText('New Category name')).not.toHaveAccessibleDescription('A Category needs a name.')
  })

  it('clears the Shop error once a Shop is chosen, without pressing Create Category again', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))
    expect(screen.getByLabelText('Default Shop')).toHaveAccessibleDescription('Choose a default Shop.')

    choose(screen.getByLabelText('Default Shop'), pharmacy.id)

    expect(screen.getByLabelText('Default Shop')).toBeValid()
    expect(screen.getByLabelText('Default Shop')).not.toHaveAccessibleDescription('Choose a default Shop.')
  })

  it('leaves the Shop error when only the name is edited', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'Medicine' } })

    expect(screen.getByLabelText('Default Shop')).toHaveAccessibleDescription('Choose a default Shop.')
  })

  it('leaves the name error when only the Shop is chosen', () => {
    renderWith([], [medicine], [pharmacy])
    openDialog()
    chooseNewCategory()
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    choose(screen.getByLabelText('Default Shop'), pharmacy.id)

    expect(screen.getByLabelText('New Category name')).toHaveAccessibleDescription('A Category needs a name.')
  })

  it('keeps a createCategory rejection while the fields are edited', async () => {
    renderWith([], [medicine], [pharmacy, grocery])
    createCategory.mockRejectedValue(new Error('Offline'))
    openDialog()
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)
    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline')

    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'Medicine' } })
    choose(screen.getByLabelText('Default Shop'), grocery.id)

    expect(screen.getByRole('alert')).toHaveTextContent('Offline')
  })

  it('shows a createCategory rejection and keeps the prompt and the Item fields', async () => {
    renderWith([], [medicine], [pharmacy])
    createCategory.mockRejectedValue(new Error('Offline'))
    openDialog()
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Plasters' } })
    chooseNewCategory()
    fireEvent.input(screen.getByLabelText('New Category name'), { target: { value: 'First aid' } })
    choose(screen.getByLabelText('Default Shop'), pharmacy.id)

    fireEvent.click(screen.getByRole('button', { name: 'Create Category' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
    expect(screen.getByLabelText('New Category name')).toHaveValue('First aid')
    expect(screen.getByLabelText('Default Shop')).toHaveValue(pharmacy.id)
    expect(screen.getByLabelText('Name')).toHaveValue('Plasters')
  })

  it('says a Shop is needed first when there are no Shops', () => {
    renderWith([], [medicine], [])
    openDialog()

    chooseNewCategory()

    expect(screen.getByText('Add a Shop in Settings before adding a Category.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Default Shop')).not.toBeInTheDocument()
  })
})

describe('an add-Item hand-off', () => {
  const back = returnUrl('https://example.test/recipes/', 'https://example.test')
  const newId = core.itemId('new-item')

  function renderHandoff(handoff: AddItemHandoff = { name: 'Flour', returnUrl: back }) {
    return renderWith([], [medicine], [pharmacy], undefined, undefined, { handoff })
  }

  async function saveHandedOff() {
    addNewItem(createItem, newId, medicine.id)
    await waitFor(() => expect(leaveTo).toHaveBeenCalled())
  }

  it('opens the add dialog with the name prefilled and the State out', () => {
    renderHandoff()

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Flour')
    expect(screen.getByLabelText('State')).toHaveValue('out')
  })

  it('lets the user change the State', async () => {
    renderHandoff()
    choose(screen.getByLabelText('State'), 'enough')
    createItem.mockResolvedValue(newId)
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ name: 'Flour', state: 'enough' })))
  })

  it('goes to the return URL with the new Item id after saving', async () => {
    renderHandoff()
    await saveHandedOff()

    expect(leaveTo).toHaveBeenCalledWith(back, newId)
  })

  it('goes to the return URL without an id when cancelled', async () => {
    renderHandoff()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(back, undefined))
  })

  it('is an ordinary add without a return URL', async () => {
    window.location.hash = '#/items?add=Flour'
    // The link's own navigation event lands before the dialog opens, as it does in a browser.
    await nextTask()
    renderHandoff({ name: 'Flour', returnUrl: undefined })
    addNewItem(createItem, newId, medicine.id)

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument())
    expect(leaveTo).not.toHaveBeenCalled()
    await waitFor(() => expect(window.location.hash).toBe('#/items'))
  })

  it('stays put when the save fails', async () => {
    createItem.mockRejectedValue(new Error('offline'))
    renderHandoff()
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(leaveTo).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
  })

  it('opens again for a later hand-off once the first is gone', async () => {
    const { rerender } = renderHandoff({ name: 'Flour', returnUrl: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument())
    const manager = (handoff: AddItemHandoff | undefined) => (
      <TopAppBar title="Items">
        <ItemsManagerOnLiveCatalogue db={fakeDb} handoff={handoff} />
      </TopAppBar>
    )
    rerender(manager(undefined))
    rerender(manager({ name: 'Sugar', returnUrl: undefined }))

    expect(await screen.findByLabelText('Name')).toHaveValue('Sugar')
  })

  it('does not reopen the dialog once closed', async () => {
    const { rerender } = renderHandoff({ name: 'Flour', returnUrl: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument())
    rerender(
      <TopAppBar title="Items">
        <ItemsManagerOnLiveCatalogue db={fakeDb} handoff={{ name: 'Flour', returnUrl: undefined }} />
      </TopAppBar>,
    )

    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
  })
})

describe('a scanned barcode', () => {
  const track = { stop: vi.fn() }

  beforeEach(() => {
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = async () => [{ rawValue: '4006381333931' }]
      },
    )
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
    })
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

  function scan() {
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
  }

  const scanned = core.barcode('4006381333931')

  it('opens the filter for the one Item carrying it', async () => {
    renderWith([{ ...bandages, barcodes: [scanned] }], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
  })

  it('leaves one history entry for the filter, so one Back returns to the Items screen', async () => {
    window.location.hash = '#/items'
    renderWith([{ ...bandages, barcodes: [scanned] }], [medicine], [pharmacy])

    scan()
    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
    await new Promise((resolve) => setTimeout(resolve, 20))

    history.back()

    await waitFor(() => expect(window.location.hash).toBe('#/items'))
    expect(history.state?.['ui-dialog']).toBeUndefined()
  })

  it('opens the filter for every Item carrying it', async () => {
    const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape', barcodes: [scanned] }
    renderWith([{ ...bandages, barcodes: [scanned] }, tape], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages,tape'))
  })

  it('asks the Member to scan again while the Items have not loaded', async () => {
    const { publishItems } = renderWith(undefined, [medicine], [pharmacy])

    scan()

    expect(await screen.findByRole('status')).toHaveTextContent('Items are still loading')
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).toBeNull()
    expect(window.location.hash).toBe('')

    act(() => publishItems([bandages]))

    expect(screen.queryByRole('status')).toBeNull()
  })

  it('opens the chooser naming an unknown barcode, leaving the route alone', async () => {
    renderWith([bandages], [medicine], [pharmacy])

    scan()

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveTextContent('4006381333931')
    expect(window.location.hash).toBe('')
  })

  it('offers to bring back a deleted Item that holds the barcode, instead of the unknown chooser', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])

    scan()

    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })
    expect(offer).toHaveTextContent('Bandages was deleted. Restore it with its barcode?')
    expect(screen.queryByRole('dialog', { name: 'Unknown barcode' })).not.toBeInTheDocument()
    expect(findDeletedItemByBarcode).toHaveBeenCalledWith(fakeDb, '4006381333931')
  })

  it('lays the restore offer actions out in DialogActions, Not now before Restore', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    const notNow = within(offer).getByRole('button', { name: 'Not now' })
    const restore = within(offer).getByRole('button', { name: 'Restore' })
    expect(notNow.parentElement).toHaveClass('ui-dialog-actions__main')
    expect(restore.parentElement).toBe(notNow.parentElement)
    expect(notNow.nextElementSibling).toBe(restore)
  })

  it('restores the deleted Item on Restore, then opens its filter', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
    expect(restoreItem).toHaveBeenCalledWith(fakeDb, bandages, [medicine], [pharmacy])
  })

  it('reports a failed restore on Restore in the alert banner', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    restoreItem.mockRejectedValue(new Error('Restore refused'))
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Restore refused')
    expect(window.location.hash).toBe('')
  })

  it('reports a failed holder lookup on Not now in the alert banner', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    findBarcodeHolders.mockRejectedValue(new Error('Lookup refused'))
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Not now' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Lookup refused')
  })

  it('reports a failed deleted-Item lookup in the alert banner', async () => {
    findDeletedItemByBarcode.mockRejectedValue(new Error('Deleted lookup refused'))
    renderWith([], [medicine], [pharmacy])

    scan()

    expect(await screen.findByRole('alert')).toHaveTextContent('Deleted lookup refused')
  })

  it('falls back to a fixed message when the restore rejects with a non-Error', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    restoreItem.mockRejectedValue('nope')
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not restore Bandages')
  })

  it('falls back to a fixed message when the holder lookup rejects with a non-Error', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    findBarcodeHolders.mockRejectedValue('nope')
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Not now' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not look up the barcode')
  })

  it('opens with focus in Name when restoring', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [cleaning], [grocery])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })
    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Name'))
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
    expect(within(dialog).getByLabelText('Category')).toHaveValue('')
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    choose(within(dialog).getByLabelText('Category'), cleaning.id)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
    expect(restoreItemWithEdit).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ categoryId: cleaning.id }))
    expect(restoreItem).not.toHaveBeenCalled()
    expect(updateItem).not.toHaveBeenCalled()
  })

  it('issues the Item dialog\'s pop before pushing the restored Item\'s filter', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [cleaning], [grocery])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })
    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))
    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })
    choose(within(dialog).getByLabelText('Category'), cleaning.id)
    // Let the dialog's own history push land before recording.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const { order, stop } = recordHistoryOrder()

    try {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(order).toContain('#/items?item=bandages'))
    } finally {
      stop()
    }
    expect(order.indexOf('back')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('back')).toBeLessThan(order.indexOf('#/items?item=bandages'))
    expect(screen.queryByRole('dialog', { name: 'Restore Item' })).not.toBeInTheDocument()
    expect(window.location.hash).toBe('#/items?item=bandages')
  })

  it('opens the Item dialog on Restore when the deleted Item\'s Shop override is gone', async () => {
    findDeletedItemByBarcode.mockResolvedValue({ ...bandages, shopId: grocery.id })
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Restore' }))

    const dialog = await screen.findByRole('dialog', { name: 'Restore Item' })
    expect(within(dialog).getByLabelText('Shop override')).toHaveValue('')
    expect(restoreItem).not.toHaveBeenCalled()
    choose(within(dialog).getByLabelText('Shop override'), pharmacy.id)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
    expect(restoreItemWithEdit).toHaveBeenCalledWith(fakeDb, { ...bandages, shopId: grocery.id }, expect.objectContaining({ shopId: pharmacy.id }))
    expect(restoreItem).not.toHaveBeenCalled()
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
  })

  it('declines the restore offer on Escape, leaving the Item deleted and opening the unknown-barcode chooser', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent(offer, new Event('cancel', { cancelable: true }))

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveTextContent('4006381333931')
    expect(restoreItem).not.toHaveBeenCalled()
  })

  it('leaves the Item deleted on Not now and opens the unknown-barcode chooser', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    renderWith([], [medicine], [pharmacy])
    scan()
    const offer = await screen.findByRole('dialog', { name: 'Restore Bandages?' })

    fireEvent.click(within(offer).getByRole('button', { name: 'Not now' }))

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveTextContent('4006381333931')
    expect(restoreItem).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
  })

  it('does not look for a deleted Item when a live one carries the barcode', async () => {
    renderWith([{ ...bandages, barcodes: [scanned] }], [medicine], [pharmacy])

    scan()

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=bandages'))
    expect(findDeletedItemByBarcode).not.toHaveBeenCalled()
  })

  it('offers the two choices and a Cancel on its first step', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    const labels = within(chooser)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
    expect(labels).toEqual(['Add to existing Item', 'New Item', 'Cancel'])
  })

  it('closes the chooser from its Cancel, writing nothing', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(chooser).not.toHaveAttribute('open'))
    expect(createItem).not.toHaveBeenCalled()
    expect(updateItem).not.toHaveBeenCalled()
  })

  it('gives New Item and Add to existing Item the same button weight', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    const existing = within(chooser).getByRole('button', { name: 'Add to existing Item' })
    const added = within(chooser).getByRole('button', { name: 'New Item' })

    expect(existing).toHaveClass('ui-button--tonal')
    expect(added).toHaveClass('ui-button--tonal')
  })

  it('focuses Find an Item when the picker opens, and Back returns to the choices with the search cleared', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    const search = within(chooser).getByRole('searchbox', { name: 'Find an Item' })
    expect(document.activeElement).toBe(search)
    fireEvent.input(search, { target: { value: 'ban' } })
    fireEvent.click(within(chooser).getByRole('button', { name: 'Back' }))

    expect(within(chooser).getByRole('button', { name: 'New Item' })).toBeInTheDocument()
    expect(within(chooser).queryByRole('searchbox')).not.toBeInTheDocument()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(within(chooser).getByRole('searchbox', { name: 'Find an Item' })).toHaveValue('')
  })

  it('fixes the height of the picker step only and leaves a gap under the search field in its stylesheet', () => {
    const css = readFileSync('src/scan/UnknownBarcodeChooser.css', 'utf8')

    expect(css).toMatch(/\.unknown-barcode-dialog__body--picking\s*{[^}]*[^-]height:\s*\d/)
    expect(css).not.toMatch(/\.unknown-barcode-dialog__body\s*{[^}]*[^-]height:/)
    expect(css).toMatch(/\.unknown-barcode-dialog__search\s*{[^}]*margin-block-end:\s*var\(--md-sys-spacing-4\)/)
    expect(css).toMatch(/\.unknown-barcode-dialog__list\s*{[^}]*overflow-y:\s*auto/)
  })

  it('opts out of the full-screen dialog layout through its own class', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()

    expect(await screen.findByRole('dialog', { name: 'Unknown barcode' })).toHaveClass('unknown-barcode-dialog')
  })

  it('attaches the barcode to the Item picked from the chooser, then opens its filter', async () => {
    const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
    renderWith([bandages, tape], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.input(within(chooser).getByRole('searchbox', { name: 'Find an Item' }), { target: { value: 'tap' } })
    expect(within(chooser).queryByText('Bandages')).not.toBeInTheDocument()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Tape' }))

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=tape'))
    expect(attachBarcode).toHaveBeenCalledWith(fakeDb, tape, '4006381333931', [])
    await waitFor(() => expect(chooser).not.toHaveAttribute('open'))
  })

  it('reports a failed attach in the alert banner and keeps the chooser open', async () => {
    attachBarcode.mockRejectedValue(new Error('Could not add the barcode'))
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))

    expect(await screen.findByText('Could not add the barcode')).toHaveAttribute('role', 'alert')
    expect(chooser).toHaveAttribute('open')
    expect(window.location.hash).toBe('')
  })

  it('tells the Member the lists are still loading when Restore is pressed before Categories and Shops load', async () => {
    findDeletedItemByBarcode.mockResolvedValue(bandages)
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([])
      return vi.fn()
    })
    watchCategories.mockReturnValue(vi.fn())
    watchShops.mockReturnValue(vi.fn())
    render(
      <TopAppBar title="Items">
        <ItemsManagerOnLiveCatalogue db={fakeDb} />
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

  describe('a barcode still on another Item', () => {
    const oldTape = { id: core.itemId('old-tape'), name: 'Old tape' }

    async function pickTape() {
      const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
      findBarcodeHolders.mockResolvedValue([oldTape])
      renderWith([bandages, tape], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
      fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
      fireEvent.click(within(chooser).getByRole('button', { name: 'Tape' }))
      return { chooser, tape }
    }

    it('names the Item it is on and asks before moving it', async () => {
      const { chooser } = await pickTape()

      expect(chooser).toHaveTextContent('4006381333931 is on the deleted Item Old tape. Move it to Tape?')
      expect(attachBarcode).not.toHaveBeenCalled()
    })

    it('names a live holder by its name alone', async () => {
      const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
      // Not reachable in the app (a live carrier sends the scan to that Item); the fixture borrows the holder's id and stubs `findBarcodeHolders` only to drive the live-holder wording.
      const liveTape: ItemRecord = { ...bandages, id: oldTape.id, name: oldTape.name }
      findBarcodeHolders.mockResolvedValue([oldTape])
      renderWith([bandages, tape, liveTape], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
      fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
      fireEvent.click(within(chooser).getByRole('button', { name: 'Tape' }))

      expect(chooser).toHaveTextContent('4006381333931 is on Old tape. Move it to Tape?')
      expect(chooser).not.toHaveTextContent('deleted Item')
    })

    it('titles the step "Move barcode?" and ends its actions row with Move', async () => {
      const { chooser } = await pickTape()

      expect(screen.getByRole('dialog', { name: 'Move barcode?' })).toBe(chooser)
      const actions = chooser.querySelector('.ui-dialog-actions')
      expect(actions).not.toBeNull()
      expect(within(actions as HTMLElement).getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel', 'Move'])
    })

    it('moves it off that Item when confirmed', async () => {
      const { chooser, tape } = await pickTape()

      fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

      await waitFor(() => expect(attachBarcode).toHaveBeenCalledWith(fakeDb, tape, '4006381333931', [oldTape]))
    })

    it('confirms with a snackbar that the barcode moved to the Item', async () => {
      render(<SnackbarHost />)
      const { chooser, tape } = await pickTape()

      fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

      expect(await screen.findByRole('status')).toHaveTextContent(`Moved barcode to ${tape.name}`)
    })

    it('asks before moving it to a new Item, then creates that Item moving it off', async () => {
      findBarcodeHolders.mockResolvedValue([oldTape])
      renderWith([bandages], [medicine], [pharmacy])
      scan()
      const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

      fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
      expect(chooser).toHaveTextContent('4006381333931 is on the deleted Item Old tape. Move it to a new Item?')
      expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
      fireEvent.click(within(chooser).getByRole('button', { name: 'Move' }))

      const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
      fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Dish soap' } })
      choose(within(dialog).getByLabelText('Category'), medicine.id)
      choose(within(dialog).getByLabelText('Necessity'), 'essential')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

      await waitFor(() =>
        expect(createItem).toHaveBeenCalledWith(
          fakeDb,
          expect.objectContaining({ barcode: { value: '4006381333931', movedOff: [oldTape] } }),
        ),
      )
    })

    it('changes nothing when cancelled, leaving the Item list to pick again', async () => {
      const { chooser } = await pickTape()

      fireEvent.click(within(chooser).getByRole('button', { name: 'Cancel' }))

      expect(attachBarcode).not.toHaveBeenCalled()
      expect(within(chooser).getByRole('button', { name: 'Tape' })).toBeInTheDocument()
    })
  })

  it('shows the pending barcode read-only in the Item dialog opened from "New Item"', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))

    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    const barcode = within(dialog).getByRole('textbox', { name: 'Barcode' })
    expect(barcode).toHaveValue('4006381333931')
    expect(barcode).toHaveAttribute('readonly')
    expect(barcode).toHaveClass('ui-field__control')
    expect(within(dialog).queryByRole('button', { name: /Remove barcode/ })).not.toBeInTheDocument()
  })

  it('keeps Cancel and Save in the Item dialog\'s one action row, with Delete joining it when editing', async () => {
    renderWith([bandages], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    const addDialog = await screen.findByRole('dialog', { name: 'Add Item' })
    const addConfirm = within(addDialog).getByRole('button', { name: 'Cancel' }).parentElement
    expect(addConfirm?.parentElement).toHaveClass('ui-dialog-actions')
    expect(within(addDialog).getByRole('button', { name: 'Add' }).parentElement).toBe(addConfirm)
    fireEvent.click(within(addDialog).getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: /^Bandages/ }))
    const editDialog = await screen.findByRole('dialog', { name: 'Edit Item' })
    const editConfirm = within(editDialog).getByRole('button', { name: 'Cancel' }).parentElement
    const editRow = editConfirm?.parentElement
    expect(editRow).toHaveClass('ui-dialog-actions')
    expect(within(editDialog).getByRole('button', { name: 'Save' }).parentElement).toBe(editConfirm)
    expect(within(editDialog).getByRole('button', { name: 'Delete' }).parentElement?.parentElement).toBe(editRow)
  })

  it('shows no barcode in the Item dialog opened from the FAB', async () => {
    renderWith([bandages], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    expect(within(dialog).queryByRole('textbox', { name: 'Barcode' })).not.toBeInTheDocument()
  })

  it('issues the chooser\'s history pop before pushing the filter of the Item picked from it', async () => {
    const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
    renderWith([bandages, tape], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    // The scanner's pop is still in flight; the chooser pushes its entry once it lands.
    await new Promise((resolve) => setTimeout(resolve, 50))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))

    const { order, stop } = recordHistoryOrder()
    try {
      fireEvent.click(within(chooser).getByRole('button', { name: 'Tape' }))
      await waitFor(() => expect(order).toContain('#/items?item=tape'))
    } finally {
      stop()
    }

    expect(order.indexOf('back')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('back')).toBeLessThan(order.indexOf('#/items?item=tape'))
  })

  it('confirms with a snackbar that the barcode was added to the Item picked from the chooser', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    render(<SnackbarHost />)
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))

    fireEvent.click(within(chooser).getByRole('button', { name: bandages.name }))

    expect(await screen.findByRole('status')).toHaveTextContent(`Added barcode to ${bandages.name}`)
  })

  it('creates the Item carrying the barcode from "New Item"', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Dish soap' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        fakeDb,
        expect.objectContaining({ name: 'Dish soap', barcode: { value: '4006381333931', movedOff: [] } }),
      ),
    )
    expect(attachBarcode).not.toHaveBeenCalled()
  })

  it('creates the Item carrying both the barcode and the chosen State from "New Item"', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })

    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Dish soap' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    choose(within(dialog).getByLabelText('State'), 'out')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        fakeDb,
        expect.objectContaining({ name: 'Dish soap', barcode: { value: '4006381333931', movedOff: [] }, state: 'out' }),
      ),
    )
  })

  it('opens the new Item\'s scanned filter once the Item dialog opened from "New Item" is saved', async () => {
    createItem.mockResolvedValue(core.itemId('dish-soap'))
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Dish soap' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(window.location.hash).toBe('#/items?item=dish-soap'))
  })

  it('issues the Item dialog\'s pop before pushing the new Item\'s scanned filter', async () => {
    createItem.mockResolvedValue(core.itemId('dish-soap'))
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Dish soap' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    // Let the dialog's own history push land before recording.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const { order, stop } = recordHistoryOrder()

    try {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
      await waitFor(() => expect(order).toContain('#/items?item=dish-soap'))
    } finally {
      stop()
    }
    expect(order.indexOf('back')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('back')).toBeLessThan(order.indexOf('#/items?item=dish-soap'))
  })

  it('leaves the route alone when an Item is added from the FAB', async () => {
    createItem.mockResolvedValue(core.itemId('tape'))
    renderWith([bandages], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Tape' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
    expect(window.location.hash).toBe('')
  })

  it('writes nothing when the Item dialog opened from "New Item" is cancelled', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
    expect(createItem).not.toHaveBeenCalled()
    expect(attachBarcode).not.toHaveBeenCalled()
  })

  it('adds an Item from the FAB without the barcode once a scan was cancelled', async () => {
    renderWith([bandages], [medicine], [pharmacy])
    scan()
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Tape' } })
    choose(within(dialog).getByLabelText('Category'), medicine.id)
    choose(within(dialog).getByLabelText('Necessity'), 'essential')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(createItem.mock.calls[0]![1].barcode).toBeUndefined()
  })
})

describe('collapsing a Category', () => {
  const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }

  it('sets each group toggle in the title-medium type role', () => {
    for (const [property, token] of [
      ['font-size', 'size'],
      ['line-height', 'line-height'],
      ['font-weight', 'weight'],
      ['letter-spacing', 'tracking'],
    ]) {
      expect(declaration(sheet, '.item-group__toggle', property)).toBe(`var(--md-sys-typescale-title-medium-${token})`)
    }
  })

  it('starts every Category expanded, its heading a toggle button', () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    const toggle = within(screen.getByRole('heading', { name: 'Medicine' })).getByRole('button', { name: 'Medicine' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it("hides a Category's Items when its heading is pressed, and shows them when pressed again", () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    fireEvent.click(headingToggle('Medicine'))

    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()

    fireEvent.click(headingToggle('Medicine'))

    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it('collapses Uncategorised too', () => {
    const orphan: ItemRecord = { ...bandages, categoryId: catalogue.categoryId('gone') }
    renderWith([orphan], [medicine], [pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Uncategorised' }))

    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it("summarises a collapsed heading with its Items' running low and out counts", () => {
    const items = [
      { ...soap, id: core.itemId('a'), state: 'running low' as const },
      { ...soap, id: core.itemId('b'), state: 'running low' as const },
      { ...soap, id: core.itemId('c'), state: 'out' as const },
      { ...soap, id: core.itemId('d'), state: 'enough' as const },
    ]
    renderWith(items, [cleaning], [grocery])

    fireEvent.click(headingToggle('Cleaning'))

    expect(screen.getByRole('button', { name: 'Cleaning · 2 running low, 1 out' })).toBeInTheDocument()
  })

  it('counts only the States that occur, and adds nothing when every Item is enough', () => {
    renderWith([{ ...soap, state: 'out' }, { ...bandages, state: 'enough' }], [medicine, cleaning], [pharmacy, grocery])

    fireEvent.click(headingToggle('Cleaning'))
    fireEvent.click(headingToggle('Medicine'))

    expect(screen.getByRole('button', { name: 'Cleaning · 1 out' })).toBeInTheDocument()
    expect(headingToggle('Medicine')).toBeInTheDocument()
  })

  it('shows no summary while the Category is expanded', () => {
    renderWith([{ ...soap, state: 'out' }], [cleaning], [grocery])

    expect(headingToggle('Cleaning')).toBeInTheDocument()
  })

  it('shows the Items a search matches in a collapsed Category, and restores the collapse when cleared', () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])
    fireEvent.click(headingToggle('Medicine'))

    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: 'band' } })

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'true')

    fireEvent.input(search, { target: { value: '' } })

    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the Items a scan filter matches in a collapsed Category, and restores the collapse when cleared', () => {
    localStorage.setItem('home-catalogue:collapsed-categories', JSON.stringify([medicine.id]))
    const { rerender } = renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery], [bandages.id])

    expect(screen.getByText('Bandages')).toBeInTheDocument()

    rerender(<ItemsManagerOnLiveCatalogue db={fakeDb} itemIds={[]} />)

    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'false')
  })

  it('disables the heading toggles while a filter is active, keeping the remembered state', () => {
    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])
    fireEvent.click(headingToggle('Medicine'))
    const remembered = localStorage.getItem('home-catalogue:collapsed-categories')

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'band' } })

    expect(headingToggle('Medicine')).toBeDisabled()
    expect(localStorage.getItem('home-catalogue:collapsed-categories')).toBe(remembered)
  })

  it('remembers a collapsed Category across reloads, by Category id', () => {
    const first = renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])
    fireEvent.click(headingToggle('Medicine'))
    first.unmount()

    renderWith([bandages, soap], [medicine, cleaning], [pharmacy, grocery])

    expect(headingToggle('Medicine')).toHaveAttribute('aria-expanded', 'false')
    expect(headingToggle('Cleaning')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('remembers a collapsed Uncategorised group across reloads', () => {
    const orphan: ItemRecord = { ...bandages, categoryId: catalogue.categoryId('gone') }
    const first = renderWith([orphan], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Uncategorised' }))
    first.unmount()

    renderWith([orphan], [medicine], [pharmacy])

    expect(screen.getByRole('button', { name: 'Uncategorised' })).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('ItemsManager Category and Shop filter', () => {
  const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }
  const aspirin: ItemRecord = { ...bandages, id: core.itemId('aspirin'), name: 'Aspirin', shopId: grocery.id }

  function renderFiltered(
    { itemIds, ...filter }: { categoryId?: catalogue.CategoryId; shopId?: catalogue.ShopId; itemIds?: readonly core.ItemId[] },
    onFilterChange = vi.fn(),
    onClearFilter = vi.fn(),
  ) {
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([bandages, soap, aspirin])
      return vi.fn()
    })
    watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
      cb([medicine, cleaning])
      return vi.fn()
    })
    watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
      cb([pharmacy, grocery])
      return vi.fn()
    })
    render(<ItemsManagerOnLiveCatalogue db={fakeDb} itemIds={itemIds} filter={{ categoryId: filter.categoryId, shopId: filter.shopId, recipeId: undefined, tagIds: [] }} onFilterChange={onFilterChange} onClearFilter={onClearFilter} />)
    return onFilterChange
  }

  it('offers a chip for every Category and every Shop, none pressed', () => {
    renderFiltered({})

    const categories = within(screen.getByRole('group', { name: 'Category' }))
    const shops = within(screen.getByRole('group', { name: 'Shop' }))
    expect(categories.getByRole('button', { name: 'Medicine', pressed: false })).toBeInTheDocument()
    expect(categories.getByRole('button', { name: 'Cleaning', pressed: false })).toBeInTheDocument()
    expect(shops.getByRole('button', { name: 'Pharmacy', pressed: false })).toBeInTheDocument()
    expect(shops.getByRole('button', { name: 'Grocery', pressed: false })).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('shows only the pressed Category’s Items', () => {
    renderFiltered({ categoryId: cleaning.id })

    expect(screen.getByRole('button', { name: 'Cleaning', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('shows only the Items of the pressed Shop, from the Item or else its Category', () => {
    renderFiltered({ shopId: grocery.id })

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.getByText('Aspirin')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('narrows by Category and Shop together', () => {
    renderFiltered({ categoryId: medicine.id, shopId: grocery.id })

    expect(screen.getByText('Aspirin')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()
  })

  it('narrows the name search', () => {
    renderFiltered({ categoryId: medicine.id })

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'band' } })

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('Aspirin')).not.toBeInTheDocument()
  })

  it('narrows the scanned Items', () => {
    renderFiltered({ categoryId: medicine.id, itemIds: [bandages.id, soap.id] })

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()
  })

  it('shows every group’s Items though it was collapsed while a filter applies', () => {
    localStorage.setItem('home-catalogue:collapsed-categories', JSON.stringify([cleaning.id]))
    renderFiltered({ shopId: grocery.id })

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('says no Items match the filters when none do', () => {
    renderFiltered({ categoryId: cleaning.id, shopId: pharmacy.id })

    expect(screen.getByText('No Items match your filters.')).toBeInTheDocument()
  })

  it('names the search and the filters when a search matching elsewhere meets a Category filter', () => {
    renderFiltered({ categoryId: medicine.id })

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'soap' } })

    expect(screen.getByText('No Items match "soap" with these filters.')).toBeInTheDocument()
  })

  it('offers Clear search when only the search matches nothing, and pressing it brings the Items back', () => {
    renderWith([bandages], [medicine], [pharmacy])
    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: 'zzz' } })

    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    const emptyState = screen.getByText('No Items match "zzz".').parentElement!
    fireEvent.click(within(emptyState).getByRole('button', { name: 'Clear search' }))

    expect(search).toHaveValue('')
    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it('offers Add beside Clear search, opening Add Item with the trimmed search text as the Name', () => {
    renderWith([bandages], [medicine], [pharmacy])
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: '  zzz ' } })

    const emptyState = screen.getByText('No Items match "zzz".').parentElement!
    expect(within(emptyState).getByRole('button', { name: 'Clear search' })).toBeInTheDocument()
    fireEvent.click(within(emptyState).getByRole('button', { name: "Add 'zzz'" }))

    expect(screen.getByLabelText('Name')).toHaveValue('zzz')
  })

  it('offers Add when filters are active too, and not in the filters-only state', () => {
    renderFiltered({ categoryId: medicine.id })
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: '   ' } })
    expect(screen.queryByRole('button', { name: /^Add '/ })).not.toBeInTheDocument()

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'soap' } })
    expect(screen.getByRole('button', { name: "Add 'soap'" })).toBeInTheDocument()
  })

  it('prefills the Name and keeps the filtered Category when Add is pressed with filters active', () => {
    renderFiltered({ categoryId: medicine.id })
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: ' soap ' } })

    fireEvent.click(screen.getByRole('button', { name: "Add 'soap'" }))

    expect(screen.getByLabelText('Name')).toHaveValue('soap')
    expect(dialogField('Category')).toHaveValue(medicine.id)
  })

  it('lists the saved Item under the still-active search', async () => {
    const { publishItems } = renderWith([bandages], [medicine], [pharmacy])
    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: 'zzz' } })
    fireEvent.click(screen.getByRole('button', { name: "Add 'zzz'" }))
    addNewItem(createItem, core.itemId('zzz'), medicine.id)
    await waitFor(() => expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ name: 'zzz' })))

    act(() => publishItems([bandages, { ...bandages, id: core.itemId('zzz'), name: 'zzz' }]))

    expect(search).toHaveValue('zzz')
    expect(screen.getByText('zzz')).toBeInTheDocument()
    expect(screen.queryByText('No Items match "zzz".')).not.toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it("empties the search and restores the list from the SearchBar's clear button", () => {
    const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap' }
    renderWith([bandages, soap], [medicine], [pharmacy])
    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: 'band' } })
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(search).toHaveValue('')
    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('offers Clear search and filters that clears the search and every chip filter', () => {
    const onFilterChange = renderFiltered({ categoryId: cleaning.id, shopId: pharmacy.id })
    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: 'zzz' } })

    const emptyState = screen.getByText('No Items match "zzz" with these filters.').parentElement!
    expect(within(emptyState).queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
    expect(within(emptyState).queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    expect(within(emptyState).getByRole('button', { name: "Add 'zzz'" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }))

    expect(search).toHaveValue('')
    expect(onFilterChange).toHaveBeenCalledWith(NO_ITEMS_FILTER)
  })

  it('offers Clear filters that clears only the filters when no search is typed', () => {
    const onFilterChange = renderFiltered({ categoryId: cleaning.id, shopId: pharmacy.id })
    const search = screen.getByRole('searchbox', { name: 'Search Items' })
    fireEvent.input(search, { target: { value: '   ' } })

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(search).toHaveValue('   ')
    expect(onFilterChange).toHaveBeenCalledWith(NO_ITEMS_FILTER)
  })

  it('does not count a whitespace-only search as a search', () => {
    renderFiltered({ categoryId: cleaning.id, shopId: pharmacy.id })

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: '   ' } })

    expect(screen.getByText('No Items match your filters.')).toBeInTheDocument()
  })

  it('quotes the trimmed search', () => {
    renderWith([bandages], [medicine], [pharmacy])

    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'zzz ' } })

    expect(screen.getByText('No Items match "zzz".')).toBeInTheDocument()
  })

  it('reports the pressed Category, keeping the Shop', () => {
    const onFilterChange = renderFiltered({ shopId: grocery.id })

    fireEvent.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Cleaning' }))

    expect(onFilterChange).toHaveBeenCalledWith({ categoryId: cleaning.id, shopId: grocery.id, recipeId: undefined, tagIds: [] })
  })

  it('clears a Shop when its pressed chip is pressed again', () => {
    const onFilterChange = renderFiltered({ categoryId: medicine.id, shopId: grocery.id })

    fireEvent.click(screen.getByRole('button', { name: 'Grocery' }))

    expect(onFilterChange).toHaveBeenCalledWith({ categoryId: medicine.id, shopId: undefined, recipeId: undefined, tagIds: [] })
  })

  it('hands the live Category and Shop to onClearFilter, dropping one that no longer exists', () => {
    const onClearFilter = vi.fn()
    renderFiltered({ itemIds: [bandages.id], categoryId: medicine.id, shopId: catalogue.shopId('gone') }, vi.fn(), onClearFilter)

    fireEvent.click(screen.getByRole('button', { name: 'Clear scanned filter' }))

    expect(onClearFilter).toHaveBeenCalledWith({ categoryId: medicine.id, shopId: undefined, recipeId: undefined, tagIds: [] })
  })

  it('does not hide an Item whose Shop comes from its Category before the Categories have loaded', () => {
    watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
      cb([bandages])
      return vi.fn()
    })
    watchCategories.mockImplementation(() => vi.fn())
    watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
      cb([pharmacy, grocery])
      return vi.fn()
    })
    render(<ItemsManagerOnLiveCatalogue db={fakeDb} filter={{ ...NO_ITEMS_FILTER, shopId: pharmacy.id }} />)

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('No Items match your filters.')).not.toBeInTheDocument()
  })

  it('ignores a Category or Shop that no longer exists', () => {
    renderFiltered({ categoryId: catalogue.categoryId('gone'), shopId: catalogue.shopId('gone') })

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })
})

describe('the Aisle and Tags suggestion list stylesheet', () => {
  const sheet = 'src/catalogue/SuggestField.css'
  const option = '.suggest-field__option'

  it("draws the list on the kit Menu's surface: extra-small corners, level 2 elevation, block padding, text colour", () => {
    expect(declaration(sheet, '.suggest-field__list', 'border-radius')).toBe('var(--md-sys-shape-corner-extra-small)')
    expect(declaration(sheet, '.suggest-field__list', 'box-shadow')).toBe('var(--md-sys-elevation-level2)')
    expect(declaration(sheet, '.suggest-field__list', 'padding-block')).toBe('var(--md-sys-spacing-2)')
    expect(declaration(sheet, '.suggest-field__list', 'color')).toBe('var(--md-sys-color-on-surface)')
    expect(tokenUsage(sheet).undefinedTokens).toEqual([])
  })

  it("sizes the options like the kit Menu's items: 3rem high, spacing-3 inline padding, label-large type", () => {
    expect(declaration(sheet, option, 'height')).toBe('3rem')
    expect(declaration(sheet, option, 'padding-inline')).toBe('var(--md-sys-spacing-3)')
    for (const [prop, part] of [['font-size', 'size'], ['line-height', 'line-height'], ['font-weight', 'weight'], ['letter-spacing', 'tracking']]) {
      expect(declaration(sheet, option, prop)).toBe(`var(--md-sys-typescale-label-large-${part})`)
    }
  })
})

describe('Tags in the Item dialog', () => {
  const cooking: TagRecord = { id: catalogue.tagId('cooking'), name: 'cooking' }

  function openEdit() {
    fireEvent.click(screen.getByText('Bandages'))
  }

  function addTag(name: string) {
    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: name } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
  }

  function save() {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  }

  function add() {
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  }

  it('creates a Tag for a new name and attaches it', async () => {
    const { publishTags } = renderWithTags([])
    createTag.mockImplementation(() => {
      publishTags([sweet])
      return Promise.resolve(sweet.id)
    })
    openEdit()

    addTag('  sweet ')

    expect(await screen.findByRole('button', { name: 'Remove Tag sweet' })).toBeInTheDocument()
    expect(createTag).toHaveBeenCalledWith(fakeDb, 'sweet')
    expect(screen.getByLabelText('Tags')).toHaveValue('')
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ tagIds: [sweet.id] }), expect.anything())
  })

  it('attaches the existing Tag when the name differs only by case, creating none', async () => {
    renderWithTags([sweet])
    openEdit()

    addTag('Sweet')

    expect(await screen.findByRole('button', { name: 'Remove Tag sweet' })).toBeInTheDocument()
    expect(createTag).not.toHaveBeenCalled()
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ tagIds: [sweet.id] }), expect.anything())
  })

  it('has no full-width Add Tag button, only the inline one, disabled while the field is empty', () => {
    renderWithTags([sweet])
    openEdit()

    expect(screen.getAllByRole('button', { name: 'Add Tag' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Add Tag' })).toBeDisabled()
    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: 's' } })
    expect(screen.getByRole('button', { name: 'Add Tag' })).toBeEnabled()
  })

  it('suggests existing Tags containing the text and attaches a chosen one without creating a Tag', async () => {
    const organic: TagRecord = { id: catalogue.tagId('organic'), name: 'Organic' }
    renderWithTags([sweet, organic])
    openEdit()

    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: 'org' } })
    expect(screen.queryByRole('option', { name: 'sweet' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Organic' }))

    expect(await screen.findByRole('button', { name: 'Remove Tag Organic' })).toBeInTheDocument()
    expect(createTag).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Tags')).toHaveValue('')
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ tagIds: [organic.id] }), expect.anything())
  })

  it('attaches the existing Tag on Enter for a name with a trailing space and other case', async () => {
    const organic: TagRecord = { id: catalogue.tagId('organic'), name: 'Organic' }
    renderWithTags([organic])
    openEdit()

    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: 'organic ' } })
    fireEvent.keyDown(screen.getByLabelText('Tags'), { key: 'Enter' })

    expect(await screen.findByRole('button', { name: 'Remove Tag Organic' })).toBeInTheDocument()
    expect(createTag).not.toHaveBeenCalled()
  })

  it('confirms a name with Enter without saving the Item', async () => {
    renderWithTags([sweet])
    openEdit()

    fireEvent.input(screen.getByLabelText('Tags'), { target: { value: 'sweet' } })
    fireEvent.keyDown(screen.getByLabelText('Tags'), { key: 'Enter' })

    expect(await screen.findByRole('button', { name: 'Remove Tag sweet' })).toBeInTheDocument()
    expect(updateItem).not.toHaveBeenCalled()
  })

  it('carries several Tags, and removing a chip detaches only that Tag', async () => {
    renderWithTags([sweet, cooking], [{ ...bandages, tagIds: [sweet.id, cooking.id] }])
    openEdit()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Tag sweet' }))

    expect(screen.queryByRole('button', { name: 'Remove Tag sweet' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Tag cooking' })).toBeInTheDocument()
    save()
    expect(updateItem).toHaveBeenCalledWith(
      fakeDb,
      expect.anything(),
      expect.objectContaining({ tagIds: [cooking.id] }),
      expect.anything(),
    )
  })

  it('shows no chip for a deleted Tag, and keeps its id on the Item', () => {
    renderWithTags([cooking], [{ ...bandages, tagIds: [sweet.id, cooking.id] }])
    openEdit()

    expect(screen.queryByText('sweet')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Tag cooking' })).toBeInTheDocument()
    save()
    expect(updateItem).toHaveBeenCalledWith(
      fakeDb,
      expect.anything(),
      expect.objectContaining({ tagIds: [sweet.id, cooking.id] }),
      expect.anything(),
    )
  })

  it('adds the Tags to a new Item', async () => {
    renderWithTags([sweet])
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Honey' } })
    choose(dialogField('Category'), medicine.id)
    choose(screen.getByLabelText('Necessity'), 'essential')

    addTag('sweet')
    await screen.findByRole('button', { name: 'Remove Tag sweet' })
    add()

    expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ tagIds: [sweet.id] }))
  })

  it('shows why a Tag could not be created', async () => {
    renderWithTags([])
    createTag.mockRejectedValue(new Error('Tag name must not be blank'))
    openEdit()

    addTag('x')

    expect(await screen.findByText('Tag name must not be blank')).toBeInTheDocument()
  })
})

describe('ItemsManager Tag filter', () => {
  const cooking: TagRecord = { id: catalogue.tagId('cooking'), name: 'cooking' }
  const sweet: TagRecord = { id: catalogue.tagId('sweet'), name: 'sweet' }
  const unused: TagRecord = { id: catalogue.tagId('unused'), name: 'unused' }
  const flour: ItemRecord = { ...bandages, id: core.itemId('flour'), name: 'Flour', categoryId: cleaning.id, tagIds: [cooking.id] }
  const honey: ItemRecord = { ...bandages, id: core.itemId('honey'), name: 'Honey', categoryId: cleaning.id, tagIds: [sweet.id] }
  const gauze: ItemRecord = { ...bandages, id: core.itemId('gauze'), name: 'Gauze', tagIds: [cooking.id] }
  const salt: ItemRecord = { ...flour, id: core.itemId('salt'), name: 'Salt', shopId: pharmacy.id }

  // The previous test's hash reset lands asynchronously; letting it settle keeps its `hashchange` from answering a press.
  beforeEach(resetHash)

  /** The Items screen as the app mounts it, at `hash`, so the pressed Tags are read back from the URL hash. */
  function renderTagged(items: ItemRecord[] | undefined, tags: TagRecord[] = [cooking, sweet, unused], hash = '#/items') {
    window.history.replaceState(null, '', hash)
    return renderWith(items, [medicine, cleaning], [pharmacy, grocery], undefined, undefined, { tags, routed: true })
  }

  const tagChips = () => within(screen.getByRole('group', { name: 'Tag' }))

  /** Presses a Tag chip and waits for the hash change it makes, which is what the chips are read back from. */
  async function pressTag(name: string) {
    await act(() => untilHashChange(() => fireEvent.click(tagChips().getByRole('button', { name }))))
  }

  it('offers only the Tags a live Item carries', () => {
    renderTagged([flour, honey], [cooking, sweet, unused])

    expect(tagChips().getByRole('button', { name: 'cooking', pressed: false })).toBeInTheDocument()
    expect(tagChips().getByRole('button', { name: 'sweet', pressed: false })).toBeInTheDocument()
    expect(tagChips().queryByRole('button', { name: 'unused' })).not.toBeInTheDocument()
  })

  it('does not offer a deleted Tag still carried by an Item', () => {
    renderTagged([flour], [sweet])

    expect(screen.queryByRole('button', { name: 'cooking' })).not.toBeInTheDocument()
  })

  it('shows only the Items tagged with the pressed Tag, across Categories', async () => {
    renderTagged([flour, honey, gauze, bandages])

    await pressTag('cooking')

    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.getByText('Gauze')).toBeInTheDocument()
    expect(screen.queryByText('Honey')).not.toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('shows every Item again when the pressed Tag is pressed again', async () => {
    renderTagged([flour, honey])

    await pressTag('cooking')
    await pressTag('cooking')

    expect(screen.getByText('Honey')).toBeInTheDocument()
  })

  it('shows the Items carrying any of the several pressed Tags', async () => {
    renderTagged([flour, honey, bandages])

    await pressTag('cooking')
    await pressTag('sweet')

    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.getByText('Honey')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('opens Add Item with the filtered Category selected', () => {
    renderTagged([gauze], undefined, '#/items?category=medicine')

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(dialogField('Category')).toHaveValue('medicine')
  })

  it('keeps Edit on the Item’s own Category while a Category filter is active', () => {
    renderTagged([gauze], undefined, '#/items?category=medicine')

    fireEvent.click(screen.getByText('Gauze'))

    expect(dialogField('Category')).toHaveValue('medicine')
  })

  it('opens Add Item with the Category empty when the filter names no live Category', () => {
    renderTagged([gauze], undefined, '#/items?category=gone')

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(dialogField('Category')).toHaveValue('')
  })

  it('opens Add Item with the Category empty when no Category is filtered', () => {
    renderTagged([gauze])

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))

    expect(dialogField('Category')).toHaveValue('')
  })

  it('narrows a pressed Tag by the Category filter', async () => {
    renderTagged([flour, honey, gauze], undefined, '#/items?category=medicine')

    await pressTag('cooking')

    expect(screen.getByText('Gauze')).toBeInTheDocument()
    expect(screen.queryByText('Flour')).not.toBeInTheDocument()
    expect(screen.queryByText('Honey')).not.toBeInTheDocument()
  })

  it('narrows a pressed Tag by the Shop filter, an Item taking its Shop from its Category or its own', async () => {
    renderTagged([flour, honey, gauze, salt], undefined, '#/items?shop=grocery')

    await pressTag('cooking')

    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.queryByText('Honey')).not.toBeInTheDocument()
    expect(screen.queryByText('Gauze')).not.toBeInTheDocument()
    expect(screen.queryByText('Salt')).not.toBeInTheDocument()
  })

  it('writes the pressed Tag ids to the hash, and removes one when it is pressed again', async () => {
    renderTagged([flour, honey])

    await pressTag('cooking')
    await pressTag('sweet')
    expect(window.location.hash).toBe('#/items?tag=cooking,sweet')

    await pressTag('cooking')
    expect(window.location.hash).toBe('#/items?tag=sweet')
  })

  it('opens with the Tag a tag query names pressed, filtering the Items by it', () => {
    renderTagged([flour, honey], undefined, '#/items?tag=cooking')

    expect(tagChips().getByRole('button', { name: 'cooking', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.queryByText('Honey')).not.toBeInTheDocument()
  })

  it('ignores a tag id that names no Tag', () => {
    renderTagged([flour, honey], undefined, '#/items?tag=nonesuch')

    expect(tagChips().getByRole('button', { name: 'cooking', pressed: false })).toBeInTheDocument()
    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.getByText('Honey')).toBeInTheDocument()
  })

  it('names the filters and offers Clear filters when a Tag and a Category match nothing together, and pressing it brings the Items back', async () => {
    renderTagged([flour, honey], undefined, '#/items?tag=sweet&category=medicine')

    expect(screen.getByText('No Items match your filters.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
    await act(() => untilHashChange(() => fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))))

    expect(window.location.hash).toBe('#/items')
    expect(screen.getByText('Flour')).toBeInTheDocument()
    expect(screen.getByText('Honey')).toBeInTheDocument()
  })

  it('is undone by Back like the Category filter: the Tag first, then the Category', async () => {
    renderTagged([flour, honey, gauze])
    const back = () => act(() => untilHashChange(() => window.history.back()))
    const categoryChips = () => within(screen.getByRole('group', { name: 'Category' }))
    await act(() => untilHashChange(() => fireEvent.click(categoryChips().getByRole('button', { name: medicine.name }))))
    await pressTag('cooking')

    await back()
    expect(categoryChips().getByRole('button', { name: medicine.name, pressed: true })).toBeInTheDocument()
    expect(tagChips().getByRole('button', { name: 'cooking', pressed: false })).toBeInTheDocument()

    await back()
    expect(categoryChips().getByRole('button', { name: medicine.name, pressed: false })).toBeInTheDocument()
  })

  it('keeps the tag in the hash when another filter is pressed before the Items load', async () => {
    renderTagged(undefined, undefined, '#/items?tag=cooking')

    await act(() => untilHashChange(() => fireEvent.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: medicine.name }))))

    expect(window.location.hash).toContain('tag=cooking')
  })

  it('presses a Tag again when it is offered again after no live Item carried it, its id still being in the hash', async () => {
    const { publishItems } = renderTagged([flour, honey])
    await pressTag('cooking')

    act(() => publishItems([honey]))
    act(() => publishItems([flour, honey]))

    expect(tagChips().getByRole('button', { name: 'cooking', pressed: true })).toBeInTheDocument()
    expect(screen.queryByText('Honey')).not.toBeInTheDocument()
  })
})

describe('Aisle in the Item dialog', () => {
  const frozen: AisleRecord = { id: catalogue.aisleId('frozen'), name: 'Frozen' }
  const dairy: AisleRecord = { id: catalogue.aisleId('dairy'), name: 'Dairy' }

  function renderWithAisles(aisles: AisleRecord[], items: ItemRecord[] = [bandages]) {
    let publishAisles: (aisles: AisleRecord[]) => void = () => {}
    watchAisles.mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
      publishAisles = cb
      cb(aisles)
      return vi.fn()
    })
    renderWith(items, [medicine], [pharmacy])
    return { publishAisles }
  }

  function openEdit() {
    fireEvent.click(screen.getByText('Bandages'))
  }

  function setAisle(name: string) {
    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: name } })
    fireEvent.click(screen.getByRole('button', { name: 'Set Aisle' }))
  }

  function save() {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  }

  it('shows an Item\'s live Aisle beside its Necessity, and none once the Aisle is deleted', () => {
    const { publishAisles } = renderWithAisles([frozen], [{ ...bandages, aisleId: frozen.id }])

    expect(screen.getByText(/essential · Frozen/)).toBeInTheDocument()

    act(() => publishAisles([]))

    expect(screen.queryByText(/Frozen/)).not.toBeInTheDocument()
    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it('creates an Aisle for a name matching none and sets it', async () => {
    const { publishAisles } = renderWithAisles([])
    createAisle.mockImplementation(() => {
      publishAisles([frozen])
      return Promise.resolve(frozen.id)
    })
    openEdit()

    setAisle('  Frozen ')

    await waitFor(() => expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen'))
    expect(createAisle).toHaveBeenCalledWith(fakeDb, 'Frozen')
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ aisleId: frozen.id }), expect.anything())
  })

  it('sets the existing Aisle whose name differs only by case, creating none', async () => {
    renderWithAisles([frozen])
    openEdit()

    setAisle('frozen')

    await waitFor(() => expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen'))
    expect(createAisle).not.toHaveBeenCalled()
  })

  it('has no full-width Set Aisle button; the inline one shows only once text is typed', () => {
    renderWithAisles([frozen])
    openEdit()

    expect(screen.queryByRole('button', { name: 'Set Aisle' })).not.toBeInTheDocument()
    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: 'Fro' } })
    expect(screen.getAllByRole('button', { name: 'Set Aisle' })).toHaveLength(1)
  })

  it('opens with the Item\'s Aisle name in the field and no chip', () => {
    renderWithAisles([frozen], [{ ...bandages, aisleId: frozen.id }])
    openEdit()

    expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen')
    expect(screen.queryByRole('button', { name: 'Clear Aisle Frozen' })).not.toBeInTheDocument()
  })

  it('suggests existing Aisles and sets a chosen one without creating an Aisle', async () => {
    renderWithAisles([frozen, dairy])
    openEdit()

    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: 'fro' } })
    expect(screen.queryByRole('option', { name: 'Dairy' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Frozen' }))

    expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen')
    expect(createAisle).not.toHaveBeenCalled()
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, bandages, expect.objectContaining({ aisleId: frozen.id }), expect.anything())
  })

  it('sets the existing Aisle on Enter for a name with a trailing space and other case', async () => {
    renderWithAisles([frozen])
    openEdit()

    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: 'frozen ' } })
    fireEvent.keyDown(screen.getByLabelText('Aisle'), { key: 'Enter' })

    await waitFor(() => expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen'))
    expect(createAisle).not.toHaveBeenCalled()
  })

  it('swaps the Aisle for another, an Item carrying exactly one', async () => {
    renderWithAisles([frozen, dairy], [{ ...bandages, aisleId: frozen.id }])
    openEdit()

    setAisle('Dairy')

    await waitFor(() => expect(screen.getByLabelText('Aisle')).toHaveValue('Dairy'))
    save()
    expect(updateItem).toHaveBeenCalledWith(fakeDb, expect.anything(), expect.objectContaining({ aisleId: dairy.id }), expect.anything())
  })

  it('clears the Aisle and saves null', () => {
    renderWithAisles([frozen], [{ ...bandages, aisleId: frozen.id }])
    openEdit()

    expect(screen.getByLabelText('Aisle')).toHaveValue('Frozen')
    fireEvent.click(screen.getByRole('button', { name: 'Clear Aisle' }))
    expect(screen.getByLabelText('Aisle')).toHaveValue('')
    save()

    expect(updateItem).toHaveBeenCalledWith(fakeDb, expect.anything(), expect.objectContaining({ aisleId: null }), expect.anything())
  })

  it('treats backspacing the Aisle to empty as clearing it', () => {
    renderWithAisles([frozen], [{ ...bandages, aisleId: frozen.id }])
    openEdit()

    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: '' } })
    save()

    expect(updateItem).toHaveBeenCalledWith(fakeDb, expect.anything(), expect.objectContaining({ aisleId: null }), expect.anything())
  })

  it('resolves Aisle text typed but never confirmed when saving', async () => {
    renderWithAisles([frozen, dairy])
    openEdit()

    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: 'dairy' } })
    save()

    await waitFor(() => expect(updateItem).toHaveBeenCalledWith(fakeDb, expect.anything(), expect.objectContaining({ aisleId: dairy.id }), expect.anything()))
  })

  it('chooses a suggestion from the keyboard with ArrowDown and Enter', () => {
    renderWithAisles([frozen, dairy])
    openEdit()

    const field = screen.getByLabelText('Aisle')
    fireEvent.input(field, { target: { value: 'r' } })
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(field).toHaveAttribute('aria-activedescendant', within(screen.getByRole('listbox', { name: 'Aisle suggestions' })).getByRole('option', { selected: true }).id)
    fireEvent.keyDown(field, { key: 'Enter' })

    expect(field).toHaveValue('Dairy')
    expect(createAisle).not.toHaveBeenCalled()
  })

  it('leaves the Aisle out of a save that did not touch it, so a deleted Aisle keeps its id', () => {
    renderWithAisles([], [{ ...bandages, aisleId: frozen.id }])
    openEdit()

    expect(screen.getByLabelText('Aisle')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /Clear Aisle/ })).not.toBeInTheDocument()
    save()

    expect(updateItem).toHaveBeenCalledWith(fakeDb, expect.anything(), expect.not.objectContaining({ aisleId: expect.anything() }), expect.anything())
  })

  it('counts text typed into the Aisle field as an unsaved edit', () => {
    renderWithAisles([])
    openEdit()

    fireEvent.input(screen.getByLabelText('Aisle'), { target: { value: 'fro' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    keepEditing()
  })
})

describe('the ItemsManager filter row', () => {
  const cooking: TagRecord = { id: catalogue.tagId('cooking'), name: 'cooking' }
  const renderAllKinds = () => renderWith([{ ...bandages, tagIds: [cooking.id] }], [medicine], [pharmacy], undefined, undefined, { tags: [cooking] })

  it('names the chips of each of the Category, Shop and Tag kinds by a group of that kind', () => {
    renderAllKinds()

    expect(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: medicine.name })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Shop' })).getByRole('button', { name: pharmacy.name })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Tag' })).getByRole('button', { name: 'cooking' })).toBeInTheDocument()
  })

  it('renders no Tag group while no Tag is offered', () => {
    const unused: TagRecord = { id: catalogue.tagId('unused'), name: 'unused' }
    renderWith([bandages], [medicine], [pharmacy], undefined, undefined, { tags: [unused] })

    expect(screen.queryByRole('group', { name: 'Tag' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Category' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Shop' })).toBeInTheDocument()
  })

  it('holds the Category, Shop, Tag and Recipe chips in one row', () => {
    watchRecipes.mockImplementation((_db: unknown, cb: (recipes: RecipeRecord[]) => void) => {
      cb([{ id: recipes.recipeId('first-aid'), title: 'First aid', ingredients: [], prepSteps: [], steps: [] }])
      return vi.fn()
    })
    renderAllKinds()

    const row = screen.getByRole('group', { name: 'Category' }).closest('.items-manager__chips')
    expect(row).not.toBeNull()
    for (const kind of ['Shop', 'Tag']) {
      expect(screen.getByRole('group', { name: kind }).closest('.items-manager__chips')).toBe(row)
    }
    expect(screen.getByRole('button', { name: 'Recipe' }).closest('.items-manager__chips')).toBe(row)
  })

  it('marks Shop and Tag chips each with their own icon, and Category chips with none', () => {
    renderAllKinds()

    const chipIn = (kind: 'Category' | 'Shop' | 'Tag') => within(screen.getByRole('group', { name: kind })).getByRole('button')
    const storefront = render(<StorefrontIcon />).container.querySelector('svg')
    expect(storefront).not.toBeNull()
    expect(chipIn('Shop').querySelector('svg')?.innerHTML).toBe(storefront?.innerHTML)
    expect(chipIn('Category').querySelector('svg')).toBeNull()
    const sell = render(<SellIcon />).container.querySelector('svg')
    expect(sell).not.toBeNull()
    expect(sell?.innerHTML).not.toBe(storefront?.innerHTML)
    expect(chipIn('Tag').querySelector('svg')?.innerHTML).toBe(sell?.innerHTML)
  })

  describe('the row fades where it scrolls', () => {
    const row = () => screen.getByRole('group', { name: 'Category' }).closest<HTMLElement>('.items-manager__chips')!
    const measured = (scrollWidth: number, clientWidth: number) => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth)
    }
    afterEach(() => vi.restoreAllMocks())

    it('fades only the end while the row is at its start and overflows', () => {
      measured(600, 300)
      renderAllKinds()

      expect(row()).not.toHaveAttribute('data-fade-start')
      expect(row()).toHaveAttribute('data-fade-end')
    })

    it('fades both edges mid-scroll and only the start at the end', () => {
      measured(600, 300)
      renderAllKinds()

      row().scrollLeft = 100
      fireEvent.scroll(row())
      expect(row()).toHaveAttribute('data-fade-start')
      expect(row()).toHaveAttribute('data-fade-end')

      row().scrollLeft = 300
      fireEvent.scroll(row())
      expect(row()).toHaveAttribute('data-fade-start')
      expect(row()).not.toHaveAttribute('data-fade-end')
    })

    it('fades nothing while the row fits', () => {
      measured(300, 300)
      renderAllKinds()

      expect(row()).not.toHaveAttribute('data-fade-start')
      expect(row()).not.toHaveAttribute('data-fade-end')
    })

    it('re-measures when the row or its chips resize, and stops observing on unmount', () => {
      const callbacks: Array<() => void> = []
      const disconnect = vi.fn()
      vi.stubGlobal('ResizeObserver', class {
        constructor(callback: () => void) {
          callbacks.push(callback)
        }
        observe() {}
        disconnect = disconnect
      })
      measured(300, 300)
      const { unmount } = renderAllKinds()
      expect(row()).not.toHaveAttribute('data-fade-end')

      measured(600, 300)
      callbacks.forEach((callback) => callback())
      expect(row()).toHaveAttribute('data-fade-end')

      unmount()
      expect(disconnect).toHaveBeenCalled()
      vi.unstubAllGlobals()
    })

    it('re-measures on a window resize and not after unmount', () => {
      measured(300, 300)
      const { unmount } = renderAllKinds()
      const chips = row()

      measured(600, 300)
      fireEvent(window, new Event('resize'))
      expect(chips).toHaveAttribute('data-fade-end')

      unmount()
      chips.removeAttribute('data-fade-end')
      fireEvent(window, new Event('resize'))
      expect(chips).not.toHaveAttribute('data-fade-end')
    })

    it('masks the faded edges in the stylesheet, both ends where the row is mid-scroll', () => {
      expect(declaration(sheet, '.items-manager__chips[data-fade-start]', 'mask-image')).toContain('transparent')
      expect(declaration(sheet, '.items-manager__chips[data-fade-end]', 'mask-image')).toContain('transparent')
      const both = declaration(sheet, '.items-manager__chips[data-fade-start][data-fade-end]', 'mask-image')
      expect(both?.match(/transparent/g)).toHaveLength(2)
    })
  })

  describe('the filter row stylesheet', () => {
    it('keeps the row on one horizontally scrolling line on a phone, wrapping from 600px', () => {
      const phone = outsideMediaBlock(sheet, '(min-width: 600px)')
      expect(phone).toMatch(/\.items-manager__chips\s*{[^}]*flex-wrap:\s*nowrap/)
      expect(phone).toMatch(/\.items-manager__chips\s*{[^}]*overflow-x:\s*auto/)
      expect(mediaBlock(sheet, '(min-width: 600px)')).toMatch(/flex-wrap:\s*wrap/)
    })

    it('leaves 8dp above and below the chips so the scrolling row does not clip their 48dp targets', () => {
      expect(declaration(sheet, '.items-manager__chips', 'padding-block')).toBe('var(--md-sys-spacing-2)')
      expect(declaration(sheet, '.items-manager__chips', 'gap')).toBe('var(--md-sys-spacing-2)')
    })

    it('gives a kind group no box of its own', () => {
      expect(declaration(sheet, '.items-manager__kind-group', 'display')).toBe('contents')
    })
  })
})

describe('ItemsManager Recipe filter', () => {
  const tape: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
  const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }
  const recipe = (id: string, title: string, ingredients: recipes.Recipe['ingredients']): RecipeRecord => ({
    id: recipes.recipeId(id),
    title,
    ingredients,
    prepSteps: [],
    steps: [],
  })
  const firstAid = recipe('first-aid', 'First aid', [{ name: 'Bandages', itemId: bandages.id }])
  const cleanUp = recipe('clean-up', 'Clean up', [
    { name: 'Soap', itemId: soap.id },
    { name: 'Tape', itemId: tape.id },
  ])

  function renderWithRecipes(initial: RecipeRecord[]) {
    const fake = fakeRecipes(initial)
    watchRecipes.mockImplementation((db: Firestore, cb: (recipes: RecipeRecord[]) => void) => fake.watch(db, cb))
    renderWith([bandages, tape, soap], [medicine, cleaning], [pharmacy, grocery], undefined, undefined, { routed: true })
    return fake
  }
  const recipeChip = (name: string) => screen.getByRole('button', { name })
  /** Opens the picker with the "Recipe" chip, taps the Recipe in its "Recipes" list, and waits for the hash change that makes, which is what the chips are read back from. */
  async function pressRecipe(name: string) {
    fireEvent.click(recipeChip('Recipe'))
    await act(() => untilHashChange(() => fireEvent.click(within(screen.getByRole('menu', { name: 'Recipes' })).getByRole('menuitem', { name }))))
  }
  /** Opens the menu from the chip of the chosen Recipe and taps its "None" entry, which clears the filter. */
  async function clearRecipe(name: string) {
    fireEvent.click(recipeChip(name))
    await act(() => untilHashChange(() => fireEvent.click(within(screen.getByRole('menu', { name: 'Recipes' })).getByRole('menuitemradio', { name: 'None' }))))
  }

  it('renders no Recipe chip while there are no Recipes', () => {
    renderWithRecipes([])

    expect(screen.queryByRole('button', { name: 'Recipe' })).not.toBeInTheDocument()
  })

  it('collapses the Recipes behind one unpressed Recipe chip, however many there are', () => {
    renderWithRecipes(Array.from({ length: 8 }, (_, n) => recipe(`r${n}`, `Recipe ${n}`, [])))

    expect(screen.getByRole('button', { name: 'Recipe', pressed: false })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Recipe 0' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menu', { name: 'Recipes' })).not.toBeInTheDocument()
  })

  it('draws the Recipe chip with a trailing dropdown arrow, which the filter toggles beside it lack', () => {
    renderWithRecipes([firstAid, cleanUp])

    expect(recipeChip('Recipe').querySelector('svg')).not.toBeNull()
    expect(recipeChip('Recipe')).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('leaves the list un-narrowed while no Recipe is chosen', () => {
    renderWithRecipes([firstAid, cleanUp])

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.getByText('Bandages')).toBeInTheDocument()
  })

  it('is undone by Back: the hash loses recipe= and the chip reads Recipe again, unpressed', async () => {
    renderWithRecipes([firstAid, cleanUp])
    await act(() => untilHashChange(() => fireEvent.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: medicine.name }))))
    await pressRecipe('Clean up')
    expect(window.location.hash).toContain('recipe=clean-up')
    expect(screen.getByRole('button', { name: 'Clean up', pressed: true })).toBeInTheDocument()

    window.history.back()

    await waitFor(() => expect(window.location.hash).not.toContain('recipe='))
    expect(screen.getByRole('button', { name: 'Recipe', pressed: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: medicine.name, pressed: true })).toBeInTheDocument()
  })

  it('closes the open menu on Escape, leaving the filter unchanged and focus on the chip', () => {
    renderWithRecipes([firstAid, cleanUp])

    fireEvent.click(recipeChip('Recipe'))
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Recipes' }), { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Recipes' })).not.toBeInTheDocument()
    expect(recipeChip('Recipe')).toHaveFocus()
    expect(window.location.hash).not.toContain('recipe=')
  })

  it('closes the open menu on a tap outside it', () => {
    renderWithRecipes([firstAid, cleanUp])

    fireEvent.click(recipeChip('Recipe'))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu', { name: 'Recipes' })).not.toBeInTheDocument()
  })

  it('lists every live Recipe by title in the menu the chip opens, out of the flow of the content', () => {
    renderWithRecipes([firstAid, cleanUp])

    fireEvent.click(recipeChip('Recipe'))

    const menu = screen.getByRole('menu', { name: 'Recipes' })
    expect(menu.closest('.ui-menu-anchor')).not.toBeNull()
    const picker = within(menu)
    expect(picker.getByRole('menuitem', { name: 'First aid' })).toBeInTheDocument()
    expect(picker.getByRole('menuitem', { name: 'Clean up' })).toBeInTheDocument()
  })

  it("narrows the Items to those the chosen Recipe's Ingredients link", async () => {
    renderWithRecipes([firstAid, cleanUp])

    await pressRecipe('Clean up')

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('combines with the Category chips', async () => {
    window.location.hash = '#/items?category=cleaning'
    renderWithRecipes([firstAid, cleanUp])

    await pressRecipe('Clean up')

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.queryByText('Tape')).not.toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('combines with the search', async () => {
    renderWithRecipes([firstAid, cleanUp])

    await pressRecipe('Clean up')
    fireEvent.input(screen.getByRole('searchbox', { name: 'Search Items' }), { target: { value: 'tape' } })

    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.queryByText('Dish soap')).not.toBeInTheDocument()
  })

  it('follows a relinked Ingredient without a reload', async () => {
    const fake = renderWithRecipes([firstAid])
    await pressRecipe('First aid')
    expect(screen.queryByText('Tape')).not.toBeInTheDocument()

    act(() => fake.set([recipe('first-aid', 'First aid', [{ name: 'Tape', itemId: tape.id }])]))

    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('restores the list when None is chosen from the menu the chosen Recipe chip opens', async () => {
    renderWithRecipes([firstAid])
    await pressRecipe('First aid')

    await clearRecipe('First aid')

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
  })

  it('reopens the menu from the chosen chip with None on top, the chosen Recipe checked, and switches Recipe in one pick', async () => {
    renderWithRecipes([firstAid, cleanUp])
    await pressRecipe('First aid')

    fireEvent.click(recipeChip('First aid'))
    expect(window.location.hash).toContain('recipe=first-aid')
    const items = within(screen.getByRole('menu', { name: 'Recipes' })).getAllByRole('menuitemradio')
    expect(items.map((item) => item.textContent)).toEqual(['None', 'First aid', 'Clean up'])
    expect(items[1]).toHaveAttribute('aria-checked', 'true')
    expect(items[2]).toHaveAttribute('aria-checked', 'false')
    await act(() => untilHashChange(() => fireEvent.click(items[2]!)))

    expect(window.location.hash).toContain('recipe=clean-up')
    expect(screen.getByRole('button', { name: 'Clean up', pressed: true })).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('stops filtering once the chosen Recipe is deleted', async () => {
    const fake = renderWithRecipes([firstAid])
    await pressRecipe('First aid')

    act(() => fake.set([]))

    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('filters again when the chosen Recipe is restored, as a deleted Category or Shop does', async () => {
    const fake = renderWithRecipes([firstAid])
    await pressRecipe('First aid')
    act(() => fake.set([]))
    expect(screen.getByText('Tape')).toBeInTheDocument()

    act(() => fake.set([firstAid]))

    expect(screen.getByRole('button', { name: 'First aid', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('Tape')).not.toBeInTheDocument()
  })

  it('writes the chosen Recipe to the hash as recipe=<id>, beside the Category and Shop', async () => {
    window.location.hash = '#/items?category=cleaning'
    renderWithRecipes([firstAid, cleanUp])

    await pressRecipe('Clean up')

    expect(window.location.hash).toBe('#/items?category=cleaning&recipe=clean-up')
  })

  it('names the filters and offers Clear filters when a Recipe and a Category match nothing together, and pressing it brings the Items back', async () => {
    window.location.hash = '#/items?recipe=first-aid&category=cleaning'
    renderWithRecipes([firstAid, cleanUp])

    expect(screen.getByText('No Items match your filters.')).toBeInTheDocument()
    await act(() => untilHashChange(() => fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))))

    expect(window.location.hash).toBe('#/items')
    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
  })

  it('keeps the chosen Recipe when the Scanned chip is dismissed', () => {
    const onClearFilter = vi.fn()
    watchRecipes.mockImplementation((_db: unknown, cb: (recipes: RecipeRecord[]) => void) => {
      cb([cleanUp])
      return vi.fn()
    })
    renderWith([bandages, tape, soap], [medicine, cleaning], [pharmacy, grocery], [tape.id], onClearFilter, {
      filter: { ...NO_ITEMS_FILTER, recipeId: cleanUp.id },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Clear scanned filter' }))

    expect(onClearFilter).toHaveBeenCalledWith({ ...NO_ITEMS_FILTER, recipeId: cleanUp.id })
  })

  it('keeps the chosen Recipe when a Category chip is pressed', async () => {
    window.location.hash = '#/items?recipe=clean-up'
    renderWithRecipes([firstAid, cleanUp])

    fireEvent.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Cleaning' }))

    await vi.waitFor(() => expect(window.location.hash).toBe('#/items?recipe=clean-up&category=cleaning'))
  })

  it('filters by a Recipe the hash already names, as after a reload', async () => {
    window.location.hash = '#/items?recipe=clean-up'
    renderWithRecipes([firstAid, cleanUp])

    expect(screen.getByRole('button', { name: 'Clean up', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).not.toBeInTheDocument()
  })

  it('ignores a Recipe in the hash that names no live Recipe', async () => {
    window.location.hash = '#/items?recipe=gone'
    renderWithRecipes([firstAid, cleanUp])

    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.getByText('Tape')).toBeInTheDocument()
  })

  it('names a duplicated Unlinked Ingredient once, with one Add button', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Salt' }, { name: 'Salt' }])])

    await pressRecipe('Curry')

    expect(screen.getByText('1 Ingredient not in the Catalogue')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add Salt to Catalogue' })).toHaveLength(1)
  })

  it('names the chosen Recipe’s Unlinked Ingredients, not its Assumed or linked ones', async () => {
    renderWithRecipes([
      recipe('curry', 'Curry', [
        { name: 'Tape', itemId: tape.id },
        { name: 'Salt', assumed: true },
        { name: 'Sriracha' },
        { name: 'Honey' },
      ]),
    ])
    expect(screen.queryByText(/not in the Catalogue/)).not.toBeInTheDocument()

    await pressRecipe('Curry')

    expect(screen.getByText('2 Ingredients not in the Catalogue')).toBeInTheDocument()
  })

  it('says nothing when every Ingredient is in the Catalogue', async () => {
    renderWithRecipes([firstAid])

    await pressRecipe('First aid')

    expect(screen.queryByText(/not in the Catalogue/)).not.toBeInTheDocument()
  })

  it('gives each Unlinked Ingredient a row with its name and its own household-ui Add button', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Sriracha' }, { name: 'Honey' }])])
    await pressRecipe('Curry')

    const rows = within(screen.getByRole('status')).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    for (const [row, name] of [[rows[0]!, 'Sriracha'], [rows[1]!, 'Honey']] as const) {
      expect(within(row).getByText(name)).toBeInTheDocument()
      const button = within(row).getByRole('button', { name: `Add ${name} to Catalogue` })
      expect(button).toHaveTextContent('Add to Catalogue')
      expect(button).toHaveClass('ui-button')
    }
  })

  it('opens the add-Item dialog prefilled with the Unlinked Ingredient’s name', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Sriracha' }, { name: 'Honey' }])])
    await pressRecipe('Curry')

    fireEvent.click(screen.getByRole('button', { name: 'Add Honey to Catalogue' }))

    expect(screen.getByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Honey')
  })

  it('saves the Item added from an Unlinked Ingredient as out', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Honey' }])])
    await pressRecipe('Curry')

    fireEvent.click(screen.getByRole('button', { name: 'Add Honey to Catalogue' }))
    expect(screen.getByLabelText('State')).toHaveValue('out')
    addNewItem(createItem, core.itemId('honey-item'), 'cleaning')

    expect(createItem).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ name: 'Honey', state: 'out' }))
  })

  it('keeps the Item and says it was not linked when the link fails', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Sriracha' }])])
    render(<SnackbarHost />)
    await pressRecipe('Curry')
    linkIngredientsToItem.mockRejectedValue(new Error('changed'))

    fireEvent.click(screen.getByRole('button', { name: 'Add Sriracha to Catalogue' }))
    addNewItem(createItem, core.itemId('sriracha-item'), 'cleaning')

    expect(await screen.findByText('Added to the Catalogue, but not linked to Curry')).toBeInTheDocument()
    expect(screen.queryByText('Added Sriracha')).not.toBeInTheDocument()
    expect(createItem).toHaveBeenCalledTimes(1)
  })

  it('links the Ingredient to the Item added from its note, and the note drops it at once', async () => {
    const fake = renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Honey' }, { name: 'Sriracha' }])])
    await pressRecipe('Curry')
    const newId = core.itemId('sriracha-item')
    linkIngredientsToItem.mockImplementation(async () => {
      fake.set([recipe('curry', 'Curry', [{ name: 'Honey' }, { name: 'Sriracha', itemId: newId }])])
    })

    fireEvent.click(screen.getByRole('button', { name: 'Add Sriracha to Catalogue' }))
    addNewItem(createItem, newId, 'cleaning')

    await waitFor(() =>
      expect(linkIngredientsToItem).toHaveBeenCalledWith(fakeDb, 'curry', [{ position: 1, name: 'Sriracha' }], newId),
    )
    await waitFor(() => expect(screen.getByText('1 Ingredient not in the Catalogue')).toBeInTheDocument())
  })

  it('links every same-named Ingredient with one call, even when it never settles, as offline', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Salt' }, { name: 'Salt' }])])
    render(<SnackbarHost />)
    await pressRecipe('Curry')
    const newId = core.itemId('salt-item')
    linkIngredientsToItem.mockReturnValue(new Promise(() => {}))

    fireEvent.click(screen.getByRole('button', { name: 'Add Salt to Catalogue' }))
    addNewItem(createItem, newId, 'cleaning')

    await waitFor(() => expect(linkIngredientsToItem).toHaveBeenCalledTimes(1))
    expect(linkIngredientsToItem).toHaveBeenCalledWith(
      fakeDb,
      'curry',
      [
        { position: 0, name: 'Salt' },
        { position: 1, name: 'Salt' },
      ],
      newId,
    )
    expect(screen.queryByText(/not linked/)).not.toBeInTheDocument()
  })

  it('says it was not linked when a link rejects long after it was made', async () => {
    renderWithRecipes([recipe('curry', 'Curry', [{ name: 'Sriracha' }])])
    render(<SnackbarHost />)
    await pressRecipe('Curry')
    linkIngredientsToItem.mockReturnValue(new Promise((_, reject) => setTimeout(() => reject(new Error('denied')), 300)))

    fireEvent.click(screen.getByRole('button', { name: 'Add Sriracha to Catalogue' }))
    addNewItem(createItem, core.itemId('sriracha-item'), 'cleaning')

    expect(await screen.findByText('Added to the Catalogue, but not linked to Curry', {}, { timeout: 2000 })).toBeInTheDocument()
  })

  describe('the unlinked Ingredients banner stylesheet', () => {
    const banner = '.items-manager__unlinked'

    it('sits on a container role with its on-colour and a shape corner', () => {
      expect(declaration(sheet, banner, 'background')).toBe('var(--md-sys-color-secondary-container)')
      expect(declaration(sheet, banner, 'color')).toBe('var(--md-sys-color-on-secondary-container)')
      expect(declaration(sheet, banner, 'border-radius')).toBe('var(--md-sys-shape-corner-large)')
      expect(declaration(sheet, banner, 'padding')).toBe('var(--md-sys-spacing-2) var(--md-sys-spacing-4)')
    })

    it('keeps clear of the chip rows above and the Item groups below', () => {
      expect(declaration(sheet, banner, 'margin-block')).toBe('var(--md-sys-spacing-4)')
    })

    it('uses only defined tokens', () => {
      expect(tokenUsage(sheet).undefinedTokens).toEqual([])
    })
  })
})
