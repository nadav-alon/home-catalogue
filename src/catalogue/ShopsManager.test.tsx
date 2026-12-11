import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue, core } from 'data-platform'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { actionLabels, keepEditing } from '../testing/dialog.ts'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { LiveCatalogueProvider, COLLECTIONS, type CatalogueWatchers } from './liveCatalogue.tsx'
import { ShopsManager, SHOP_DELETED_MESSAGE } from './ShopsManager.tsx'
import { type ShopRecord } from './shops.ts'
import type { CategoryRecord } from './categories.ts'
import type { ItemRecord } from './items.ts'
import type { StoreRecord } from './stores.ts'
import type { AisleRecord } from './aisles.ts'
import { bandages, grocery, medicine, pharmacy } from './testFixtures.ts'
import { readdirSync } from 'node:fs'
import { declaration, read, tokenUsage } from '../testing/css.ts'
import { stubModalDialog } from '../testing/dialog.ts'

const createShop = vi.fn()
const renameShop = vi.fn()
const deleteShop = vi.fn()
const restoreShop = vi.fn()
const watchShops = vi.fn()

vi.mock('./shops.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shops.ts')>()),
  createShop: (db: unknown, name: string) => createShop(db, name),
  renameShop: (db: unknown, shop: unknown, name: string) => renameShop(db, shop, name),
  deleteShop: (db: unknown, shop: unknown) => deleteShop(db, shop),
  restoreShop: (db: unknown, shop: unknown) => restoreShop(db, shop),
  watchShops: (db: unknown, cb: unknown) => watchShops(db, cb),
}))

const watchCategories = vi.fn()

vi.mock('./categories.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./categories.ts')>()),
  watchCategories: (db: unknown, cb: unknown) => watchCategories(db, cb),
}))

const watchItems = vi.fn()

vi.mock('./items.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./items.ts')>()),
  watchItems: (db: unknown, cb: unknown) => watchItems(db, cb),
}))

const createStore = vi.fn()
const renameStore = vi.fn()
const softDeleteStore = vi.fn()
const restoreStore = vi.fn()
const watchStores = vi.fn()

vi.mock('./stores.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./stores.ts')>()),
  createStore: (db: unknown, shopId: unknown, name: string) => createStore(db, shopId, name),
  renameStore: (db: unknown, store: unknown, name: string) => renameStore(db, store, name),
  softDeleteStore: (db: unknown, store: unknown) => softDeleteStore(db, store),
  setAisleOrder: (db: unknown, store: unknown, order: unknown) => setAisleOrder(db, store, order),
  restoreStore: (db: unknown, store: unknown) => restoreStore(db, store),
  watchStores: (db: unknown, cb: unknown) => watchStores(db, cb),
}))

const watchAisles = vi.fn()
const setAisleOrder = vi.fn()

vi.mock('./aisles.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./aisles.ts')>()),
  watchAisles: (db: unknown, cb: unknown) => watchAisles(db, cb),
}))

const osherAd: StoreRecord = { id: catalogue.storeId('osher-ad'), name: 'Osher Ad', shopId: grocery.id, aisleOrder: [] }

/** The live catalogue the Shops screen reads Categories and Items from: only those two listen, through the mocks above. */
const liveWatchers = Object.fromEntries(
  COLLECTIONS.map((name) => [name, () => () => {}]),
) as unknown as CatalogueWatchers
liveWatchers.categories = (db, cb) => watchCategories(db, cb)
liveWatchers.items = (db, cb) => watchItems(db, cb)

const fakeDb = { name: 'fake-db' } as unknown as Firestore
const unsubscribe = vi.fn()

afterEach(cleanup)

beforeEach(() => {
  stubModalDialog()
  createShop.mockReset().mockResolvedValue(catalogue.shopId('new-shop'))
  renameShop.mockReset().mockResolvedValue(undefined)
  deleteShop.mockReset().mockResolvedValue(undefined)
  restoreShop.mockReset().mockResolvedValue(undefined)
  resetSnackbar()
  watchShops.mockReset()
  watchCategories.mockReset().mockImplementation(() => unsubscribe)
  watchItems.mockReset().mockImplementation(() => unsubscribe)
  setAisleOrder.mockReset().mockResolvedValue(undefined)
  watchAisles.mockReset().mockImplementation(() => unsubscribe)
  createStore.mockReset().mockResolvedValue(catalogue.storeId('new-store'))
  renameStore.mockReset().mockResolvedValue(undefined)
  softDeleteStore.mockReset().mockResolvedValue(undefined)
  restoreStore.mockReset().mockResolvedValue(undefined)
  watchStores.mockReset().mockImplementation(() => unsubscribe)
  unsubscribe.mockClear()
})

function renderWithShops(shops: ShopRecord[], { withSnackbar = false, stores = [] as StoreRecord[], categories = [] as CategoryRecord[], items = [] as ItemRecord[], itemsLoaded = true } = {}) {
  watchCategories.mockImplementation((_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
    cb(categories)
    return unsubscribe
  })
  watchItems.mockImplementation((_db: unknown, cb: (items: ItemRecord[]) => void) => {
    if (itemsLoaded) cb(items)
    return unsubscribe
  })
  watchStores.mockImplementation((_db: unknown, cb: (stores: StoreRecord[]) => void) => {
    cb(stores)
    return unsubscribe
  })
  watchShops.mockImplementation((_db: unknown, cb: (shops: ShopRecord[]) => void) => {
    cb(shops)
    return unsubscribe
  })
  return render(
    <>
      <TopAppBar title="Shops">
        <LiveCatalogueProvider db={fakeDb} watchers={liveWatchers}>
          <ShopsManager db={fakeDb} />
        </LiveCatalogueProvider>
      </TopAppBar>
      {withSnackbar && <SnackbarHost />}
    </>,
  )
}

/** Like renderWithShops, but `push` delivers a later watchShops update. */
function renderLive(shops: ShopRecord[], options: Parameters<typeof renderWithShops>[1] = {}) {
  const utils = renderWithShops(shops, options)
  const callback = watchShops.mock.calls[0][1] as (shops: ShopRecord[]) => void
  return { ...utils, push: callback }
}

function openEditor(shopName: string) {
  fireEvent.click(screen.getByRole('button', { name: shopName }))
}

function openStoreEditor(storeName: string) {
  fireEvent.click(screen.getByRole('button', { name: `${storeName} Store` }))
}

describe('ShopsManager', () => {
  it('leaves the title to the top app bar, with no heading of its own', () => {
    renderWithShops([])

    const headings = screen.getAllByRole('heading', { name: 'Shops' })
    expect(headings).toHaveLength(1)
    expect(screen.getByRole('banner')).toContainElement(headings[0])
  })

  it('has a back arrow in the top app bar’s leading slot that returns to Settings', () => {
    window.location.hash = '#/settings/shops'
    renderWithShops([])

    const banner = screen.getByRole('banner')
    const back = within(banner).getByRole('button', { name: 'Back to Settings' })
    const heading = within(banner).getByRole('heading', { level: 1 })
    expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(back)

    expect(window.location.hash).toBe('#/settings')
  })

  it('lists every Shop from watchShops', () => {
    renderWithShops([pharmacy, grocery])

    expect(screen.getByText('Pharmacy')).toBeInTheDocument()
    expect(screen.getByText('Grocery')).toBeInTheDocument()
  })

  it('adds a Shop through the FAB dialog and closes it', async () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: 'Hardware' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(createShop).toHaveBeenCalledWith(fakeDb, 'Hardware')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('labels the FAB "Add Shop" in visible text', () => {
    renderWithShops([pharmacy])

    expect(screen.getByRole('button', { name: 'Add Shop' })).toHaveTextContent('Add Shop')
  })

  it('cancels Add Shop without creating a Shop', async () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: 'Hardware' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(createShop).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('closes Add Shop from Cancel without creating a Shop', async () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(createShop).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('confirms Add Shop and Edit Shop with text buttons', () => {
    renderWithShops([pharmacy])

    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' })).toHaveClass('ui-button--text')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    openEditor('Pharmacy')
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' })).toHaveClass('ui-button--text')
  })

  it('orders the Add Shop actions Cancel, Add', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    const labels = actionLabels(screen.getByRole('dialog'))
    expect(labels).toEqual(['Cancel', 'Add'])
  })

  it('shows a message and keeps the input when adding fails', async () => {
    createShop.mockRejectedValueOnce(new Error('Could not add Shop'))
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: 'Hardware' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add Shop')
    expect(screen.getByLabelText('New Shop name')).toHaveValue('Hardware')
  })

  it('refuses to add a Shop with a blank name, without calling createShop', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByRole('alert')).toHaveTextContent('A Shop needs a name.')
    expect(screen.getByLabelText(/Shop name/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Shop name/)).toHaveAccessibleDescription('A Shop needs a name.')
    expect(createShop).not.toHaveBeenCalled()
  })

  it('refuses to rename a Shop to a blank name, without calling renameShop', () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent('A Shop needs a name.')
    expect(screen.getByLabelText(/Shop name/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Shop name/)).toHaveAccessibleDescription('A Shop needs a name.')
    expect(renameShop).not.toHaveBeenCalled()
  })

  it('renames a Shop', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Pharmacy & Health' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(renameShop).toHaveBeenCalledWith(fakeDb, pharmacy, 'Pharmacy & Health')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('cancels Edit Shop without renaming or deleting the Shop', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Changed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(renameShop).not.toHaveBeenCalled()
    expect(deleteShop).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('closes Edit Shop from Cancel without renaming or deleting the Shop', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(renameShop).not.toHaveBeenCalled()
    expect(deleteShop).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('orders the Edit Shop actions Delete, Cancel, Rename', () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    const labels = actionLabels(screen.getByRole('dialog'))
    expect(labels).toEqual(['Delete', 'Cancel', 'Save'])
  })

  it('sets Delete apart from Cancel and Rename in the Edit Shop dialog', () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    const dialog = screen.getByRole('dialog')
    const del = within(dialog).getByRole('button', { name: 'Delete' })
    expect(del.parentElement).toHaveClass('ui-dialog-actions__destructive')
    expect(within(dialog).getByRole('button', { name: 'Save' }).closest('.ui-dialog-actions')).toBe(
      del.closest('.ui-dialog-actions'),
    )
  })

  it('lays out the Add Shop actions in the shared action row', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    expect(screen.getByRole('button', { name: 'Add' }).closest('.ui-dialog-actions')).not.toBeNull()
  })

  it('deletes a Shop', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(deleteShop).toHaveBeenCalledWith(fakeDb, pharmacy)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('offers Undo in a snackbar after deleting, which restores the Shop', async () => {
    renderWithShops([pharmacy], { withSnackbar: true })
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    const status = screen.getByRole('status')
    await waitFor(() => expect(status).toHaveTextContent('Deleted Pharmacy'))
    fireEvent.click(within(status).getByRole('button', { name: 'Undo' }))
    expect(restoreShop).toHaveBeenCalledWith(fakeDb, pharmacy)
  })

  it('shows no snackbar when deletion fails', async () => {
    deleteShop.mockRejectedValueOnce(new Error('boom'))
    renderWithShops([pharmacy], { withSnackbar: true })
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await screen.findByRole('alert')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows a failure message when deletion fails', async () => {
    deleteShop.mockRejectedValueOnce(new Error('boom'))
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete Shop')
  })

  it('disables Delete for an in-use Shop and says why before any press', () => {
    renderWithShops([{ ...pharmacy, referenceCount: 1 }], { categories: [medicine] })
    openEditor('Pharmacy')

    const deleteButton = screen.getByRole('button', { name: 'Delete' })
    expect(deleteButton).toBeDisabled()
    expect(deleteButton).toHaveAccessibleDescription('Used by 1 Category, so it cannot be deleted.')
    expect(screen.getByText('Used by 1 Category, so it cannot be deleted.')).toBeVisible()
  })

  it('names only the Items that override the Shop when no Category uses it', () => {
    const override = { ...bandages, shopId: pharmacy.id }
    const other = { ...bandages, id: core.itemId('plasters'), shopId: pharmacy.id }
    renderWithShops([{ ...pharmacy, referenceCount: 2 }], { items: [override, other, { ...bandages, id: core.itemId('soap') }] })
    openEditor('Pharmacy')

    expect(screen.getByText('Used by 2 Items, so it cannot be deleted.')).toBeVisible()
  })

  it('names both Categories and Items when both use the Shop', () => {
    renderWithShops([{ ...pharmacy, referenceCount: 2 }], { categories: [medicine], items: [{ ...bandages, shopId: pharmacy.id }] })
    openEditor('Pharmacy')

    expect(screen.getByText('Used by 1 Category and 1 Item, so it cannot be deleted.')).toBeVisible()
  })

  it('keeps Delete enabled, with no in-use note, for an unused Shop', () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')

    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete' })).not.toHaveAccessibleDescription()
  })

  it('disables Delete and shows the in-use note when the open Shop becomes in use', () => {
    const { push } = renderLive([pharmacy], { categories: [medicine] })
    openEditor('Pharmacy')
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()

    act(() => push([{ ...pharmacy, referenceCount: 1 }]))

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(screen.getByText('Used by 1 Category, so it cannot be deleted.')).toBeVisible()
  })

  it('disables Delete but names nothing while the Items have not loaded', () => {
    renderWithShops([{ ...pharmacy, referenceCount: 3 }], { categories: [medicine], itemsLoaded: false })
    openEditor('Pharmacy')

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(screen.queryByText(/Used by/)).toBeNull()
  })

  it('names nothing when the loaded usage does not add up to the cached count', () => {
    renderWithShops([{ ...pharmacy, referenceCount: 3 }], { categories: [medicine] })
    openEditor('Pharmacy')

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    expect(screen.queryByText(/Used by/)).toBeNull()
  })

  it('enables Delete and removes the in-use note when the open Shop is freed', () => {
    const { push } = renderLive([{ ...pharmacy, referenceCount: 1 }])
    openEditor('Pharmacy')
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()

    act(() => push([{ ...pharmacy, referenceCount: 0 }]))

    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
    expect(screen.queryByText(/so it cannot be deleted/)).toBeNull()
  })

  it('hands the live record, not the one opened, to deleteShop once the Shop is freed', () => {
    const { push } = renderLive([{ ...pharmacy, referenceCount: 1 }])
    openEditor('Pharmacy')
    act(() => push([{ ...pharmacy, referenceCount: 0 }]))

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(deleteShop).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ referenceCount: 0 }))
  })

  it('hands the live record, not the one opened, to renameShop', () => {
    const { push } = renderLive([pharmacy])
    openEditor('Pharmacy')
    act(() => push([{ ...pharmacy, referenceCount: 3 }]))

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(renameShop).toHaveBeenCalledWith(fakeDb, expect.objectContaining({ referenceCount: 3 }), 'Pharmacy')
  })

  it('discards an unsaved draft name when the Shop is deleted elsewhere', async () => {
    const { push } = renderLive([pharmacy, grocery])
    openEditor('Pharmacy')
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Chemist' } })

    act(() => push([grocery]))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    act(() => push([pharmacy, grocery]))
    openEditor('Pharmacy')

    expect(screen.getByLabelText('Shop name')).toHaveValue('Pharmacy')
  })

  it('closes the dialog and says the Shop was deleted when it leaves the live list', async () => {
    const { push } = renderLive([pharmacy, grocery], { withSnackbar: true })
    openEditor('Pharmacy')

    act(() => push([grocery]))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('status')).toHaveTextContent(SHOP_DELETED_MESSAGE)
  })

  it('does not report a deletion the dialog made itself as deleted elsewhere', async () => {
    const { push } = renderLive([pharmacy], { withSnackbar: true })
    deleteShop.mockImplementationOnce(() => {
      act(() => push([]))
      return Promise.resolve()
    })
    openEditor('Pharmacy')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Deleted Pharmacy'))
    expect(screen.getByRole('status')).not.toHaveTextContent(SHOP_DELETED_MESSAGE)
  })

  it('opens the Edit Shop dialog when the row itself is tapped, with no separate Edit button', () => {
    renderWithShops([pharmacy])

    expect(screen.queryByRole('button', { name: 'Edit Pharmacy' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Pharmacy' }))

    expect(screen.getByRole('dialog', { name: 'Edit Shop' })).toBeInTheDocument()
  })

  it('starts each Add Shop opening blank, with no leftover error', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))
    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: 'Hard' } })

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))

    expect(screen.getByLabelText('New Shop name')).toHaveValue('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('clears a delete failure when another Shop is opened', async () => {
    deleteShop.mockRejectedValueOnce(new Error('boom'))
    renderWithShops([pharmacy, grocery])
    openEditor('Pharmacy')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await screen.findByRole('alert')

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    openEditor('Grocery')

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Shop name')).toHaveValue('Grocery')
  })

  it('unsubscribes from the Shops list on unmount', () => {
    const { unmount } = renderWithShops([])
    unmount()

    expect(unsubscribe).toHaveBeenCalled()
  })
})

describe('closing a Shop dialog over unsaved edits', () => {
  it('asks before Cancel discards a typed new Shop name, and stays open when Keep editing is chosen', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))
    fireEvent.input(screen.getByLabelText('New Shop name'), { target: { value: 'Hardware' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    keepEditing()
    expect(screen.getByLabelText('New Shop name')).toHaveValue('Hardware')
  })

  it('closes the Add dialog without asking while the name is empty', () => {
    renderWithShops([])
    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks before Cancel discards a changed Shop name, and stays open when Keep editing is chosen', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: grocery.name }))
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Market' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    keepEditing()
    expect(screen.getByLabelText('Shop name')).toHaveValue('Market')
  })

  it('closes the Edit dialog without asking while the name is as it opened', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: grocery.name }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('discards an edited name from Cancel once Discard is chosen', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: grocery.name }))
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Market' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks on Escape over an edit, and stays open when Keep editing is chosen', () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Market' } })
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))

    keepEditing()
    expect(screen.getByRole('dialog', { name: 'Edit Shop' })).toBeInTheDocument()
  })

  it('saves an edit without asking', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Market' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Discard changes?')).toBeNull()
  })

  it('deletes over an edit without asking', async () => {
    renderWithShops([pharmacy])
    openEditor('Pharmacy')
    fireEvent.input(screen.getByLabelText('Shop name'), { target: { value: 'Market' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Discard changes?')).toBeNull()
  })
})

describe('ShopsManager Stores', () => {
  it('lists each Shop’s Stores under it and no one else’s', () => {
    renderWithShops([pharmacy, grocery], { stores: [osherAd] })

    const groceryStores = screen.getByRole('list', { name: 'Stores of Grocery' })
    expect(within(groceryStores).getByText('Osher Ad')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Stores of Pharmacy' })).queryByText('Osher Ad')).toBeNull()
  })

  it('nests a Shop’s Stores list inside the Shop’s own list item, each Store marked as a Store', () => {
    renderWithShops([grocery], { stores: [osherAd] })

    const groceryStores = screen.getByRole('list', { name: 'Stores of Grocery' })
    const shopItem = groceryStores.parentElement
    expect(shopItem?.tagName).toBe('LI')
    expect(within(shopItem as HTMLElement).getByText('Grocery')).toBeInTheDocument()
    expect(within(groceryStores).getByText('Store')).toBeInTheDocument()
  })

  it('insets the nested Stores group by one 16dp step', () => {
    expect(declaration('src/catalogue/StoresManager.css', '.shop-stores', 'padding')).toBe('0 0 0 var(--md-sys-spacing-4)')
  })

  it('leaves the Add Store text button to the shared button style, with no app rule restyling it', () => {
    const stylesheets = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.css'))
    const rules = stylesheets.flatMap((file) =>
      [...read(`src/${file}`).replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+){([^{}]*)}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! })),
    )
    const reaching = rules.filter(({ selector }) => selector.includes('shop-stores__add'))

    expect(reaching.map(({ selector }) => selector)).toEqual(['.shop-stores__add'])
    const properties = [...reaching[0]!.body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])
    expect(properties).toEqual(['display', 'align-items', 'min-height'])
  })

  it('ends a Shop’s Stores group with its Add Store row, which opens Add Store', () => {
    renderWithShops([grocery], { stores: [osherAd] })

    const items = within(screen.getByRole('list', { name: 'Stores of Grocery' })).getAllByRole('listitem')
    const last = items[items.length - 1]
    expect(within(last).getByRole('button', { name: 'Add Store to Grocery' })).toHaveTextContent('Add Store')
    expect(last.querySelector('svg')).not.toBeNull()
    fireEvent.click(within(last).getByRole('button', { name: 'Add Store to Grocery' }))
    expect(screen.getByRole('dialog', { name: 'Add Store' })).toBeInTheDocument()
  })

  it('shows only the Add Store row in the group of a Shop with no Store', () => {
    renderWithShops([grocery])

    expect(within(screen.getByRole('list', { name: 'Stores of Grocery' })).getAllByRole('listitem')).toHaveLength(1)
  })

  it('adds a Store under its Shop', async () => {
    renderWithShops([pharmacy, grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))

    fireEvent.input(screen.getByLabelText('New Store name'), { target: { value: 'Osher Ad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(createStore).toHaveBeenCalledWith(fakeDb, grocery.id, 'Osher Ad')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('closes Add Store from Cancel without asking while the name is empty', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(createStore).not.toHaveBeenCalled()
  })

  it('asks before Cancel discards a typed Store name, keeps it on Keep editing, and closes on Discard', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))
    fireEvent.input(screen.getByLabelText('New Store name'), { target: { value: 'Osher Ad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    keepEditing()
    expect(screen.getByLabelText('New Store name')).toHaveValue('Osher Ad')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(createStore).not.toHaveBeenCalled()
  })

  it('refuses a blank Store name', () => {
    renderWithShops([grocery])
    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))

    fireEvent.input(screen.getByLabelText('New Store name'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    const field = screen.getByLabelText('New Store name')
    expect(field).toBeInvalid()
    expect(field).toHaveAccessibleDescription('A Store needs a name.')
    expect(within(screen.getByRole('dialog')).getAllByRole('alert')).toHaveLength(1)
    expect(createStore).not.toHaveBeenCalled()
  })

  it('confirms Add Store and Edit Store with text buttons', () => {
    renderWithShops([grocery], { stores: [osherAd] })

    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))
    expect(within(screen.getByRole('dialog', { name: 'Add Store' })).getByRole('button', { name: 'Add' })).toHaveClass('ui-button--text')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    openStoreEditor('Osher Ad')
    expect(within(screen.getByRole('dialog', { name: 'Edit Store' })).getByRole('button', { name: 'Save' })).toHaveClass('ui-button--text')
  })

  it('opens the Edit Store dialog when the Store row is tapped, leaving Aisles its own button', () => {
    renderWithShops([grocery], { stores: [osherAd] })

    expect(screen.queryByRole('button', { name: 'Edit Osher Ad' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Order aisles of Osher Ad' })).toBeInTheDocument()
    openStoreEditor('Osher Ad')

    expect(screen.getByRole('dialog', { name: 'Edit Store' })).toBeInTheDocument()
  })

  it('renames a Store', async () => {
    renderWithShops([grocery], { stores: [osherAd] })
    openStoreEditor('Osher Ad')

    fireEvent.input(screen.getByLabelText('Store name'), { target: { value: 'Osher Ad Dizengoff' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(renameStore).toHaveBeenCalledWith(fakeDb, osherAd, 'Osher Ad Dizengoff')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('soft-deletes a Store and restores it from the Undo', async () => {
    renderWithShops([grocery], { stores: [osherAd], withSnackbar: true })
    openStoreEditor('Osher Ad')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(softDeleteStore).toHaveBeenCalledWith(fakeDb, osherAd)
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))

    expect(restoreStore).toHaveBeenCalledWith(fakeDb, osherAd)
  })

  it('shows no Stores for a Shop that has left the live list', () => {
    renderWithShops([pharmacy], { stores: [osherAd] })

    expect(screen.queryByText('Osher Ad')).toBeNull()
  })
})

describe('ShopsManager aisle order', () => {
  const aisle = (id: string): AisleRecord => ({ id: catalogue.aisleId(id), name: id })
  const [dairy, bakery, produce] = ['Dairy', 'Bakery', 'Produce'].map(aisle)

  function openOrder(store: StoreRecord, aisles: AisleRecord[]) {
    watchAisles.mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
      cb(aisles)
      return unsubscribe
    })
    renderWithShops([grocery], { stores: [store] })
    fireEvent.click(screen.getByRole('button', { name: `Order aisles of ${store.name}` }))
    return within(screen.getByRole('dialog'))
  }

  function rowNames(dialog: ReturnType<typeof within>) {
    return dialog.getAllByRole('listitem').map((row: HTMLElement) => row.textContent?.replace(/Move .*/, '').trim())
  }

  it('closes from its Done without asking', () => {
    const dialog = openOrder(osherAd, [bakery, dairy])

    fireEvent.click(dialog.getByRole('button', { name: 'Done' }))

    expect(screen.queryByText('Discard changes?')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps every move made when Done closes it', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, [bakery, dairy])

    fireEvent.click(dialog.getByRole('button', { name: 'Move Bakery up' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Done' }))

    expect(setAisleOrder).toHaveBeenCalledTimes(1)
    expect(setAisleOrder).toHaveBeenCalledWith(fakeDb, expect.anything(), [bakery.id, dairy.id])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lists the saved order, then the unplaced Aisles under a heading', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [produce.id, dairy.id] }, [bakery, dairy, produce])

    expect(rowNames(dialog)).toEqual(['Produce', 'Dairy', 'Bakery'])
    expect(dialog.getByRole('heading', { name: 'Not yet placed' })).toBeInTheDocument()
    expect(dialog.queryByRole('listitem', { name: 'Not yet placed' })).toBeNull()
    expect(dialog.getByRole('listitem', { name: 'Bakery, not yet placed' })).toBeInTheDocument()
  })

  it('says under the title that changes save as you go', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [dairy])

    expect(dialog.getByText('Changes save as you go.')).toBeInTheDocument()
  })

  it('heads the placed list "In order" whenever it has an Aisle', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [dairy])

    expect(dialog.getByRole('heading', { name: 'In order' })).toBeInTheDocument()
  })

  it('has no "In order" heading when no Aisle is placed', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [] }, [bakery])

    expect(dialog.queryByRole('heading', { name: 'In order' })).toBeNull()
  })

  it('says how to place an Aisle while one is unplaced', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [] }, [bakery])

    expect(dialog.getByText('Move an aisle up to place it')).toBeInTheDocument()
  })

  it('does not say how to place an Aisle when none is unplaced', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [dairy])

    expect(dialog.queryByText('Move an aisle up to place it')).toBeNull()
  })

  it('sets the supporting text in body-medium', () => {
    const css = 'src/catalogue/StoresManager.css'

    for (const [property, token] of [
      ['font-size', 'size'],
      ['line-height', 'line-height'],
      ['font-weight', 'weight'],
      ['letter-spacing', 'tracking'],
    ]) {
      expect(declaration(css, '.aisle-order-support', property)).toBe(`var(--md-sys-typescale-body-medium-${token})`)
    }
  })

  it('saves the whole order when a row is dragged onto another', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id, produce.id] }, [bakery, dairy, produce])

    fireEvent.dragStart(dialog.getByRole('listitem', { name: 'Produce' }))
    fireEvent.drop(dialog.getByRole('listitem', { name: 'Dairy' }))

    expect(setAisleOrder).toHaveBeenCalledWith(fakeDb, { ...osherAd, aisleOrder: [dairy.id, bakery.id, produce.id] }, [produce.id, dairy.id, bakery.id])
  })

  it('gives every row a drag handle before the name and its move buttons in a trailing container', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, [bakery, dairy])

    for (const row of dialog.getAllByRole('listitem')) {
      const [handle, name, moves] = Array.from(row.children)
      expect(handle?.tagName.toLowerCase()).toBe('svg')
      expect(handle).toHaveAttribute('aria-hidden', 'true')
      expect(name).toHaveTextContent(/^(Dairy|Bakery)$/)
      expect(moves).toHaveClass('aisle-order-row__moves')
      expect(within(moves as HTMLElement).getAllByRole('button')).toHaveLength(2)
    }
  })

  it('pins the move buttons to a fixed-width column at the end of the row', () => {
    const css = 'src/catalogue/StoresManager.css'

    expect(declaration(css, '.aisle-order-row__moves', 'width')).toBe('6rem')
    expect(declaration(css, '.aisle-order-row__moves', 'flex')).toBe('none')
    expect(declaration(css, '.aisle-order-row__moves', 'justify-content')).toBe('flex-end')
    expect(declaration(css, '.aisle-order-row__name', 'flex')).toBe('1')
  })

  it('is styled only from defined tokens', () => {
    expect(tokenUsage('src/catalogue/StoresManager.css').undefinedTokens).toEqual([])
  })

  it('marks the dragged row and the row it is over while dragging, and clears both on drop', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id, produce.id] }, [bakery, dairy, produce])
    const produceRow = dialog.getByRole('listitem', { name: 'Produce' })
    const dairyRow = dialog.getByRole('listitem', { name: 'Dairy' })

    fireEvent.dragStart(produceRow)
    fireEvent.dragEnter(dairyRow)
    expect(produceRow).toHaveClass('aisle-order-row--dragging')
    expect(dairyRow).toHaveClass('aisle-order-row--drop-target')

    fireEvent.drop(dairyRow)
    expect(produceRow).not.toHaveClass('aisle-order-row--dragging')
    expect(dairyRow).not.toHaveClass('aisle-order-row--drop-target')
  })

  it('clears the marks when a drag ends without a drop', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, [bakery, dairy])
    const dairyRow = dialog.getByRole('listitem', { name: 'Dairy' })

    fireEvent.dragStart(dairyRow)
    fireEvent.dragEnd(dairyRow)

    expect(dairyRow).not.toHaveClass('aisle-order-row--dragging')
  })

  it('moves a row with its up and down buttons', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, [bakery, dairy, produce])

    fireEvent.click(dialog.getByRole('button', { name: 'Move Dairy down' }))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [bakery.id, dairy.id])
  })

  describe('focus after a move', () => {
    /** Delivers `stores` as the next watchStores report. */
    const pushStores = (stores: StoreRecord[]) => (watchStores.mock.calls[0][1] as (stores: StoreRecord[]) => void)(stores)

    it('does not refocus on a later order when the press failed to save', async () => {
      setAisleOrder.mockRejectedValueOnce(new Error('offline'))
      const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id, produce.id] }, [bakery, dairy, produce])
      fireEvent.click(dialog.getByRole('button', { name: 'Move Produce up' }))
      await act(async () => {})
      dialog.getByRole('button', { name: 'Move Dairy down' }).focus()
      act(() => pushStores([{ ...osherAd, aisleOrder: [dairy.id, produce.id, bakery.id] }]))

      expect(dialog.getByRole('button', { name: 'Move Dairy down' })).toHaveFocus()
    })

    it('stays on the down button when the row lands last among the placed ones', () => {
      const dialog = pressAndSave([dairy.id, produce.id, bakery.id], 'Move Produce down', [dairy.id, bakery.id, produce.id])

      expect(dialog.getByRole('button', { name: 'Move Produce down' })).toHaveFocus()
    })

    /** Opens the order dialog, presses `button`, then delivers the Store with the order that press saved. */
    function pressAndSave(order: catalogue.AisleId[], button: string, saved: catalogue.AisleId[]) {
      const dialog = openOrder({ ...osherAd, aisleOrder: order }, [bakery, dairy, produce])
      const pressed = dialog.getByRole('button', { name: button })
      pressed.focus()
      fireEvent.click(pressed)
      act(() => pushStores([{ ...osherAd, aisleOrder: saved }]))
      return dialog
    }

    it('stays on the same button of the moved row in its new position', () => {
      const dialog = pressAndSave([dairy.id, bakery.id, produce.id], 'Move Produce up', [dairy.id, produce.id, bakery.id])

      expect(dialog.getByRole('button', { name: 'Move Produce up' })).toHaveFocus()
    })

    it('moves to the down button when a lone Aisle is placed and its up button becomes disabled', () => {
      const dialog = openOrder({ ...osherAd, aisleOrder: [] }, [bakery])
      const pressed = dialog.getByRole('button', { name: 'Move Bakery up' })
      pressed.focus()
      fireEvent.click(pressed)
      act(() => pushStores([{ ...osherAd, aisleOrder: [bakery.id] }]))

      expect(dialog.getByRole('button', { name: 'Move Bakery up' })).toBeDisabled()
      expect(dialog.getByRole('button', { name: 'Move Bakery down' })).toHaveFocus()
    })

    it('stays on the moved row when placing the first unplaced Aisle among placed ones', () => {
      const dialog = openOrder({ ...osherAd, aisleOrder: [bakery.id] }, [bakery, dairy])
      const pressed = dialog.getByRole('button', { name: 'Move Dairy up' })
      pressed.focus()
      fireEvent.click(pressed)
      act(() => pushStores([{ ...osherAd, aisleOrder: [bakery.id, dairy.id] }]))

      expect(dialog.getByRole('button', { name: 'Move Dairy up' })).toHaveFocus()
    })

    it('moves to the other direction when the pressed button becomes disabled', () => {
      const dialog = pressAndSave([bakery.id, dairy.id, produce.id], 'Move Dairy up', [dairy.id, bakery.id, produce.id])

      expect(dialog.getByRole('button', { name: 'Move Dairy up' })).toBeDisabled()
      expect(dialog.getByRole('button', { name: 'Move Dairy down' })).toHaveFocus()
    })
  })

  it('places an unplaced Aisle when it is moved up', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [bakery, dairy, produce])

    fireEvent.click(dialog.getByRole('button', { name: 'Move Bakery up' }))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [dairy.id, bakery.id])
  })

  it('places the first Aisle of an empty order on its own with its move up button', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [] }, [bakery, dairy])

    fireEvent.click(dialog.getByRole('button', { name: 'Move Bakery up' }))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [bakery.id])
  })

  it('places an Aisle at the end of the order when it is dropped on the divider', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [bakery, dairy, produce])

    fireEvent.dragStart(dialog.getByRole('listitem', { name: 'Bakery, not yet placed' }))
    fireEvent.drop(dialog.getByText('Not yet placed'))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [dairy.id, bakery.id])
  })

  it('disables moving the first placed row up and the last unplaced row down', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id] }, [bakery, dairy])

    expect(dialog.getByRole('button', { name: 'Move Dairy up' })).toBeDisabled()
    expect(dialog.getByRole('button', { name: 'Move Bakery down' })).toBeDisabled()
  })

  it('takes the last placed Aisle back out when it is moved down', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, [bakery, dairy])

    fireEvent.click(dialog.getByRole('button', { name: 'Move Bakery down' }))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [dairy.id])
  })

  it('takes the only placed Aisle back out when every Aisle is placed', () => {
    const dialog = openOrder({ ...osherAd, aisleOrder: [bakery.id] }, [bakery])

    expect(dialog.getByRole('button', { name: 'Move Bakery down' })).toBeEnabled()
    fireEvent.click(dialog.getByRole('button', { name: 'Move Bakery down' }))

    expect(setAisleOrder).toHaveBeenLastCalledWith(fakeDb, expect.anything(), [])
  })

  it('keeps the orders of two Stores of one Shop apart', () => {
    watchAisles.mockImplementation((_db: unknown, cb: (aisles: AisleRecord[]) => void) => {
      cb([bakery, dairy])
      return unsubscribe
    })
    const rami: StoreRecord = { ...osherAd, id: catalogue.storeId('rami'), name: 'Rami Levy', aisleOrder: [bakery.id, dairy.id] }
    renderWithShops([grocery], { stores: [{ ...osherAd, aisleOrder: [dairy.id, bakery.id] }, rami] })

    fireEvent.click(screen.getByRole('button', { name: 'Order aisles of Rami Levy' }))
    expect(rowNames(within(screen.getByRole('dialog')))).toEqual(['Bakery', 'Dairy'])
  })

  it('focuses the Name field when Add Shop, Edit Shop, Add Store and Edit Store open', () => {
    renderWithShops([grocery], { stores: [osherAd] })

    fireEvent.click(screen.getByRole('button', { name: 'Add Shop' }))
    expect(document.activeElement).toBe(screen.getByLabelText('New Shop name'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    openEditor('Grocery')
    expect(document.activeElement).toBe(screen.getByLabelText('Shop name'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Add Store to Grocery' }))
    expect(document.activeElement).toBe(screen.getByLabelText('New Store name'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    openStoreEditor('Osher Ad')
    expect(document.activeElement).toBe(screen.getByLabelText('Store name'))
  })
})
