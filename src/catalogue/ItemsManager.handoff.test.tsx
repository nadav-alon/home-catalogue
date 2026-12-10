import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { core } from 'data-platform'
import { ItemsManagerOnLiveCatalogue } from '../testing/itemsOnLiveCatalogue.tsx'
import type { AddItemHandoff } from '../ui/route.ts'
import { useAddItemHandoff } from '../ui/useRoute.ts'
import { resetHash } from '../testing/hash.ts'
import { nextTask } from '../testing/nextTask.ts'
import { addNewItem } from '../testing/addItem.ts'
import { stubModalDialog } from '../testing/dialog.ts'
import { resetPendingPop } from 'household-ui/testing/pendingPop.ts'
import { medicine, pharmacy } from './testFixtures.ts'

// Everything the hand-off touches is real here — Dialog, its history entry, the router — except the data layer.
const createItem = vi.fn()
const findBarcodeHolders = vi.fn()
/** Delivers the Items to the screen; `undefined` until a test holds them back and then lets them through. */
let deliverItems: (() => void) | undefined
let holdItems = false
/** The order of the history pops and of leaving the app, to show a leave never precedes the pop that would cancel it. */
const events: string[] = []
const recordPop = () => events.push('popstate')
vi.mock('../ui/useRoute.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ui/useRoute.ts')>()
  return {
    ...actual,
    leaveTo: (...args: Parameters<typeof actual.leaveTo>) => {
      events.push('leave')
      actual.leaveTo(...args)
    },
  }
})
vi.mock('./items.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./items.ts')>()),
  watchItems: (_db: unknown, cb: (items: unknown[]) => void) => {
    if (holdItems) deliverItems = () => cb([])
    else cb([])
    return vi.fn()
  },
  createItem: (db: unknown, input: unknown) => createItem(db, input),
  findBarcodeHolders: (...args: unknown[]) => findBarcodeHolders(...args),
}))
vi.mock('./categories.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./categories.ts')>()),
  watchCategories: (_db: unknown, cb: (rows: unknown[]) => void) => {
    cb([medicine])
    return vi.fn()
  },
}))
vi.mock('./shops.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shops.ts')>()),
  watchShops: (_db: unknown, cb: (rows: unknown[]) => void) => {
    cb([pharmacy])
    return vi.fn()
  },
}))
vi.mock('./aisles.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./aisles.ts')>()),
  watchAisles: (_db: unknown, cb: (rows: unknown[]) => void) => {
    cb([])
    return vi.fn()
  },
}))
vi.mock('./recipes.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./recipes.ts')>()),
  watchRecipes: () => vi.fn(),
}))
vi.mock('./tags.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tags.ts')>()),
  watchTags: (_db: unknown, cb: (rows: unknown[]) => void) => {
    cb([])
    return vi.fn()
  },
}))

const fakeDb = {} as unknown as Firestore
const newId = core.itemId('new-item')
// jsdom only follows a same-document navigation. A save is expected to add the new id to the return URL, so its page already
// carries that id and the return URL a stale one: a return URL not given exactly that `itemId` would be another document.
const savedBack = `${window.location.origin}/?itemId=stale#/list`
const cancelledBack = `${window.location.origin}/#/list`

function Screen() {
  return <ItemsManagerOnLiveCatalogue db={fakeDb} handoff={useAddItemHandoff()} />
}

/** Mounts alongside the screen and records what `useAddItemHandoff` returns on each render. */
function Probe({ into }: { into: { current: AddItemHandoff | undefined } }) {
  into.current = useAddItemHandoff()
  return null
}

/** Follows a hand-off link: the catalogue is already open, then the link's hash is entered as a new history entry. */
async function followLink(hash: string, search = '') {
  history.replaceState(null, '', `/${search}#/items`)
  await nextTask()
  render(<Screen />)
  window.location.hash = hash
  await screen.findByRole('dialog', { name: 'Add Item' })
  // Wait for the dialog's own history entry.
  await waitFor(() => expect(history.state).toMatchObject({ 'ui-dialog': expect.any(String) }))
  events.length = 0
}

/** Long enough for a navigation or history traversal the code under test wrongly issued later to have landed. */
const letStrayNavigationsLand = () => nextTask(20)

beforeEach(() => {
  stubModalDialog()
  createItem.mockReset()
  holdItems = false
  deliverItems = undefined
  findBarcodeHolders.mockReset().mockResolvedValue([])
  events.length = 0
  window.addEventListener('popstate', recordPop)
})

afterEach(async () => {
  window.removeEventListener('popstate', recordPop)
  cleanup()
  vi.restoreAllMocks()
  resetPendingPop()
  await resetHash()
})

const closeBySaving = () => addNewItem(createItem, newId, medicine.id)
const closeByCancelling = () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

const linkTo = (back: string) => `#/items?add=Flour&return=${encodeURIComponent(back)}`

/** Closes a dialog that was opened by a link without a return URL, and lets the dialog go and stray navigations land. */
async function closeHandoffWithoutReturn(close: () => void) {
  close()
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument())
  await letStrayNavigationsLand()
}

/** How a hand-off dialog is closed, the page its link was followed from, and where a link with a return URL leads. */
const ways = [
  { how: 'save', close: closeBySaving, page: `?itemId=${newId}`, back: savedBack },
  { how: 'cancel', close: closeByCancelling, page: '', back: cancelledBack },
]

describe('closing a dialog opened by an add-Item hand-off', () => {
  it.each(ways)('ends at the return URL after a $how, once the dialog has popped its own entry', async ({ close, page, back }) => {
    await followLink(linkTo(back), page)
    close()

    await waitFor(() => expect(window.location.hash).toBe('#/list'))
    await letStrayNavigationsLand()
    expect(window.location.hash).toBe('#/list')
    // Leaving before the pop has landed would let the pop cancel the navigation, as it does in a browser.
    expect(events.slice(0, 2)).toEqual(['popstate', 'leave'])
  })

  it.each(ways)('does not reopen when going back into the catalogue after a $how', async ({ close, page, back }) => {
    await followLink(linkTo(back), page)
    close()
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/list/))
    await letStrayNavigationsLand()
    window.history.back()
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/items/))
    await letStrayNavigationsLand()

    expect(events.slice(0, 2)).toEqual(['popstate', 'leave'])
    expect(window.location.hash).not.toContain('add=')
    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
  })

  it.each(ways)('drops the hand-off from the URL after a $how without a return URL, so a reload does not reopen it', async ({ close }) => {
    await followLink('#/items?add=Flour')
    await closeHandoffWithoutReturn(close)

    expect(window.location.hash).toBe('#/items')
    cleanup()
    render(<Screen />)
    await letStrayNavigationsLand()
    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
  })

  it.each(ways)('opens the dialog again when the same link is followed after a $how without a return URL', async ({ close }) => {
    await followLink('#/items?add=Flour')
    await closeHandoffWithoutReturn(close)

    window.location.hash = '#/items?add=Flour'
    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    expect(within(dialog).getByDisplayValue('Flour')).toBeInTheDocument()
  })

  it.each(ways)('stops reporting the hand-off after a $how without a return URL', async ({ close }) => {
    await followLink('#/items?add=Flour')
    const probe = { current: undefined as AddItemHandoff | undefined }
    render(<Probe into={probe} />)
    expect(probe.current).toBeDefined()
    close()
    await waitFor(() => expect(probe.current).toBeUndefined())
  })

  it('opens with the link\'s barcode on the new Item, and no name when the link carried none', async () => {
    await followLink(`#/items?barcode=4006381333931&return=${encodeURIComponent(savedBack)}`, `?itemId=${newId}`)
    const dialog = screen.getByRole('dialog', { name: 'Add Item' })
    expect(within(dialog).getByLabelText('Name')).toHaveValue('')
    fireEvent.input(within(dialog).getByLabelText('Name'), { target: { value: 'Aspirin' } })
    closeBySaving()

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(createItem.mock.calls[0]?.[1]).toMatchObject({ barcode: { value: '4006381333931' } })
    await waitFor(() => expect(window.location.hash).toBe('#/list'))
    expect(window.location.search).toBe(`?itemId=${newId}`)
  })

  it('keeps the link\'s name prefilled and carries its barcode onto the new Item', async () => {
    await followLink('#/items?add=Flour&barcode=4006381333931')
    const dialog = screen.getByRole('dialog', { name: 'Add Item' })
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Flour')
    closeBySaving()

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(createItem.mock.calls[0]?.[1]).toMatchObject({ name: 'Flour', barcode: { value: '4006381333931' } })
  })

  it.each([
    ['a live', 'Old tape'],
    ['a soft-deleted', 'Deleted tape'],
  ])('moves the link\'s barcode off %s Item that carries it', async (_kind, holderName) => {
    const holder = { id: core.itemId('holder'), name: holderName }
    findBarcodeHolders.mockResolvedValue([holder])
    await followLink('#/items?add=Flour&barcode=4006381333931')
    closeBySaving()

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(findBarcodeHolders).toHaveBeenCalledWith(fakeDb, [], '4006381333931')
    expect(createItem.mock.calls[0]?.[1]).toMatchObject({ barcode: { value: '4006381333931', movedOff: [holder] } })
  })

  it('moves the barcode off nothing when no Item carries it', async () => {
    await followLink('#/items?add=Flour&barcode=4006381333931')
    closeBySaving()

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(createItem.mock.calls[0]?.[1]).toMatchObject({ barcode: { value: '4006381333931', movedOff: [] } })
  })

  it('drops the hand-off and reports the failure when the barcode lookup rejects', async () => {
    findBarcodeHolders.mockRejectedValue(new Error('Lookup refused'))
    history.replaceState(null, '', '/#/items')
    await nextTask()
    render(<Screen />)
    window.location.hash = '#/items?add=Flour&barcode=4006381333931'

    expect(await screen.findByText('Lookup refused')).toBeInTheDocument()
    await waitFor(() => expect(window.location.hash).toBe('#/items'))
    await letStrayNavigationsLand()
    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
  })

  it('opens no dialog once the screen is gone before the lookup answers', async () => {
    let answer: (holders: unknown[]) => void = () => {}
    findBarcodeHolders.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    history.replaceState(null, '', '/#/items')
    await nextTask()
    const { unmount } = render(<Screen />)
    window.location.hash = '#/items?add=Flour&barcode=4006381333931'
    await waitFor(() => expect(findBarcodeHolders).toHaveBeenCalled())
    unmount()
    answer([])
    await letStrayNavigationsLand()

    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
  })

  it('looks the barcode up only once the Items have delivered', async () => {
    holdItems = true
    history.replaceState(null, '', '/#/items')
    await nextTask()
    render(<Screen />)
    window.location.hash = '#/items?add=Flour&barcode=4006381333931'
    await letStrayNavigationsLand()
    expect(findBarcodeHolders).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Add Item' })).not.toBeInTheDocument()
    act(() => deliverItems?.())

    expect(await screen.findByRole('dialog', { name: 'Add Item' })).toBeInTheDocument()
    expect(findBarcodeHolders).toHaveBeenCalledTimes(1)
  })

  it('opens without a barcode when the link carried an invalid one', async () => {
    await followLink('#/items?add=Flour&barcode=nope')
    closeBySaving()

    await waitFor(() => expect(createItem).toHaveBeenCalled())
    expect(createItem.mock.calls[0]?.[1]).toMatchObject({ barcode: undefined })
  })
})
