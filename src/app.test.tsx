import { act, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue, core } from 'data-platform'
import { App } from './app'
import { LiveCatalogueProvider } from './catalogue/liveCatalogue.tsx'
import type { ItemRecord } from './catalogue/items.ts'
import type { CategoryRecord } from './catalogue/categories.ts'
import { bandages, cleaning, medicine } from './catalogue/testFixtures.ts'
import { firebaseWebConfig } from 'data-platform/client'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { resetHash } from './testing/hash.ts'
import { stubModalDialog } from './testing/dialog.ts'
import { announceNewBuild, stubServiceWorker, unstubServiceWorker } from './testing/pwa.ts'
import { resetUpdateWatch } from 'household-ui/ui/updates.ts'
import { registerUpdates } from './registerUpdates.ts'
import { declaration, mediaBlock, read, tokenValue } from './testing/css.ts'

const email = core.email('owner@example.com')

vi.mock('virtual:pwa-register', async () => (await import('./testing/pwa.ts')).pwaRegisterModule)

const watchItemsCallbacks: ((items: ItemRecord[]) => void)[] = []
const watchItems = vi.fn((_db: unknown, cb: (items: ItemRecord[]) => void) => {
  watchItemsCallbacks.push(cb)
  return vi.fn()
})

const watchCategoriesCallbacks: ((categories: CategoryRecord[]) => void)[] = []

vi.mock('./catalogue/recipes.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/recipes.ts')>()),
  watchRecipes: () => vi.fn(),
}))
vi.mock('./catalogue/shops.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/shops.ts')>()),
  watchShops: () => vi.fn(),
}))
vi.mock('./catalogue/tags.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/tags.ts')>()),
  watchTags: () => vi.fn(),
}))
vi.mock('./catalogue/aisles.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/aisles.ts')>()),
  watchAisles: () => vi.fn(),
}))
vi.mock('./catalogue/recipes.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/recipes.ts')>()),
  watchRecipes: () => vi.fn(),
}))
vi.mock('./catalogue/stores.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/stores.ts')>()),
  watchStores: () => vi.fn(),
}))
vi.mock('./catalogue/categories.ts', () => ({
  watchCategories: (_db: unknown, cb: (categories: CategoryRecord[]) => void) => {
    watchCategoriesCallbacks.push(cb)
    return vi.fn()
  },
}))
vi.mock('./catalogue/items.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/items.ts')>()),
  watchItems: (db: unknown, cb: (items: ItemRecord[]) => void) => watchItems(db, cb),
  findDeletedItemByBarcode: async () => undefined,
  findBarcodeHolders: async () => [],
}))

vi.mock('./members/members.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./members/members.ts')>()),
  watchMembers: () => vi.fn(),
}))
vi.mock('./members/invites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./members/invites.ts')>()),
  watchInvites: () => vi.fn(),
}))
vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  authClient: () => ({ currentUid: () => undefined }),
  watchRecipeIngredientShop: () => vi.fn(),
}))

const fakeDb = { name: 'fake-db' } as unknown as Firestore

/** The App under the live catalogue that `root.tsx` mounts above it. */
function AppOnLiveCatalogue() {
  return (
    <LiveCatalogueProvider db={fakeDb}>
      <App platformGuard={null} db={fakeDb} config={config} email={email} onResetConfig={vi.fn()} onSignOut={vi.fn()} />
    </LiveCatalogueProvider>
  )
}

const config = firebaseWebConfig({
  apiKey: 'AIzaSyDOCAbC123dEf456GhI789jKl012-MnO',
  authDomain: 'household.firebaseapp.com',
  projectId: 'household',
  storageBucket: 'household.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abcdef',
})

beforeEach(stubModalDialog)

afterEach(() => {
  resetUpdateWatch()
  unstubServiceWorker()
  resetSnackbar()
  resetHash()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function goTo(hash: string) {
  await act(async () => {
    window.location.hash = hash
    await new Promise((resolve) => setTimeout(resolve))
  })
}

describe('App', () => {
  it('shows the Shopping list screen by default, titled in the top app bar, with the main navigation', () => {
    render(<AppOnLiveCatalogue />)

    expect(screen.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.queryByRole('searchbox', { name: 'Search Items' })).toBeNull()
  })

  it('shows a snackbar over any screen', () => {
    render(<AppOnLiveCatalogue />)

    act(() => showSnackbar({ text: 'Deleted Bandages', action: { label: 'Undo', onAction: vi.fn() } }))

    expect(screen.getByText('Deleted Bandages')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('tells the user on any screen when a new version is available', () => {
    stubServiceWorker()
    registerUpdates()
    render(<AppOnLiveCatalogue />)

    act(() => announceNewBuild())

    expect(within(screen.getByRole('main')).getByText('A new version is available.')).toBeInTheDocument()
  })

  it('stands the update notice 8dp above the offline strip when both show', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    stubServiceWorker()
    registerUpdates()
    render(<AppOnLiveCatalogue />)

    act(() => announceNewBuild())

    const notice = within(screen.getByRole('main')).getByText('A new version is available.').closest('[role="alert"]')
    const strip = screen.getByText(/^Offline\./).closest('.offline-strip')
    expect(notice?.nextElementSibling).toBe(strip)
    expect(notice).toHaveClass('ui-alert-banner')
    expect(declaration('src/app.css', '.app-content main .ui-alert-banner + .offline-strip:not(:empty)', 'margin-block-start')).toBe('var(--md-sys-spacing-2)')
    expect(tokenValue('--md-sys-spacing-2')).toBe('0.5rem')
  })

  it('stands the update notice 8dp above the platform banner when both show', () => {
    stubServiceWorker()
    registerUpdates()
    render(<AppOnLiveCatalogue />)

    act(() => announceNewBuild())

    expect(declaration('src/app.css', '.app-content main .ui-alert-banner + .platform-banner', 'margin-block-start')).toBe('var(--md-sys-spacing-2)')
  })

  it('leaves a lone update notice where it is: the empty offline strip beside it does not take the 8dp rule', () => {
    stubServiceWorker()
    registerUpdates()
    render(<AppOnLiveCatalogue />)

    act(() => announceNewBuild())

    const notice = within(screen.getByRole('main')).getByText('A new version is available.').closest('[role="alert"]')
    expect(notice?.nextElementSibling).toHaveClass('offline-strip')
    expect(notice?.nextElementSibling).toBeEmptyDOMElement()
    expect(notice?.nextElementSibling?.matches('.ui-alert-banner + .offline-strip:not(:empty)')).toBe(false)
  })

  it('puts Calendar Export in the top app bar on the Shopping list screen', () => {
    render(<AppOnLiveCatalogue />)

    const bar = screen.getByRole('banner')
    expect(within(bar).getByRole('button', { name: 'Export to Calendar' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Export to Calendar' })).toBeNull()
    expect(within(bar).getAllByRole('heading')).toHaveLength(1)
    expect(within(bar).queryByLabelText('Date')).toBeNull()
  })

  it('shows the Items screen on #/items', () => {
    window.location.hash = '#/items'
    render(<AppOnLiveCatalogue />)

    expect(screen.getByRole('heading', { level: 1, name: 'Items' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export to Calendar' })).toBeNull()
  })

  it('filters the Items screen to the Items named in the hash', async () => {
    window.location.hash = '#/items?item=bandages'
    render(<AppOnLiveCatalogue />)
    await act(async () => {
      const other: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
      for (const cb of watchItemsCallbacks) cb([bandages, other])
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Items' })).toBeInTheDocument()
    expect(screen.getByText('Bandages')).toBeInTheDocument()
    expect(screen.queryByText('Tape')).toBeNull()
  })

  it('returns to every Item and the search box when the scanned chip is dismissed', async () => {
    window.location.hash = '#/items?item=bandages'
    render(<AppOnLiveCatalogue />)
    await act(async () => {
      const other: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
      for (const cb of watchItemsCallbacks) cb([bandages, other])
    })

    await act(async () => {
      screen.getByRole('button', { name: 'Clear scanned filter' }).click()
      await new Promise((resolve) => setTimeout(resolve))
    })

    expect(window.location.hash).toBe('#/items')
    expect(screen.getByText('Tape')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search Items' })).toBeInTheDocument()
  })

  it('goes back to the scanned view after the chip is dismissed', async () => {
    window.location.hash = '#/items?item=bandages'
    render(<AppOnLiveCatalogue />)
    await act(async () => {
      const other: ItemRecord = { ...bandages, id: core.itemId('tape'), name: 'Tape' }
      for (const cb of watchItemsCallbacks) cb([bandages, other])
    })
    await act(async () => {
      screen.getByRole('button', { name: 'Clear scanned filter' }).click()
      await new Promise((resolve) => setTimeout(resolve))
    })

    await act(async () => {
      window.history.back()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(window.location.hash).toBe('#/items?item=bandages')
    expect(screen.getByRole('button', { name: 'Clear scanned filter' })).toBeInTheDocument()
    expect(screen.queryByText('Tape')).toBeNull()
  })

  it('keeps the Category filter in the hash when a Category chip is pressed, and when the scanned chip is dismissed', async () => {
    window.location.hash = '#/items'
    render(<AppOnLiveCatalogue />)
    await act(async () => {
      const soap: ItemRecord = { ...bandages, id: core.itemId('soap'), name: 'Dish soap', categoryId: cleaning.id }
      for (const cb of watchItemsCallbacks) cb([bandages, soap])
      for (const cb of watchCategoriesCallbacks) cb([medicine, cleaning])
    })

    await act(async () => {
      within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Cleaning' }).click()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(window.location.hash).toBe('#/items?category=cleaning')
    expect(screen.getByText('Dish soap')).toBeInTheDocument()
    expect(screen.queryByText('Bandages')).toBeNull()

    window.location.hash = '#/items?item=soap&category=cleaning'
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    await act(async () => {
      screen.getByRole('button', { name: 'Clear scanned filter' }).click()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })

    expect(window.location.hash).toBe('#/items?category=cleaning')
  })

  it('puts the scan icon in the top app bar on the Items screen when BarcodeDetector exists', () => {
    vi.stubGlobal('BarcodeDetector', class {})
    window.location.hash = '#/items'
    render(<AppOnLiveCatalogue />)

    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Scan barcode' })).toBeInTheDocument()
  })

  it('still has the scan icon on the Items screen without BarcodeDetector', () => {
    window.location.hash = '#/items'
    render(<AppOnLiveCatalogue />)

    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Scan barcode' })).toBeInTheDocument()
  })

  it('shows the Settings screen with device transfer and links to Shops and Categories, and follows the route', async () => {
    render(<AppOnLiveCatalogue />)
    await goTo('#/settings')

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add a device/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Shops' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Categories' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Shop' })).toBeNull()
  })

  it('shows one management screen on each Settings sub-route', async () => {
    render(<AppOnLiveCatalogue />)
    await goTo('#/settings/shops')
    expect(screen.getByRole('heading', { level: 1, name: 'Shops' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Category' })).toBeNull()

    await goTo('#/settings/categories')
    expect(screen.getByRole('heading', { level: 1, name: 'Categories' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Shop' })).toBeNull()

    await goTo('#/settings/tags')
    expect(screen.getByRole('heading', { level: 1, name: 'Tags' })).toBeInTheDocument()

    await goTo('#/settings/aisles')
    expect(screen.getByRole('heading', { level: 1, name: 'Aisles' })).toBeInTheDocument()
  })

  it('titles the Members screen with the top app bar heading alone', async () => {
    render(<AppOnLiveCatalogue />)
    await goTo('#/settings/members')

    const headings = screen.getAllByRole('heading', { name: 'Members' })
    expect(headings).toHaveLength(1)
    expect(headings[0].tagName).toBe('H1')
    expect(screen.getByRole('banner')).toContainElement(headings[0])
  })

  it('returns from the Shops sub-page to Settings with the back arrow', async () => {
    render(<AppOnLiveCatalogue />)
    await goTo('#/settings/shops')

    await act(async () => {
      screen.getByRole('button', { name: 'Back to Settings' }).click()
      await new Promise((resolve) => setTimeout(resolve))
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })

  it('shows the AlertBanner on the Shopping list screen only',async () => {
    render(<AppOnLiveCatalogue />)
    const items: ItemRecord[] = [
      {
        id: core.itemId('bandages'),
        name: 'Bandages',
        state: 'out',
        categoryId: catalogue.categoryId('medicine'),
        necessity: catalogue.necessitySchema.parse('essential'),
        tagIds: [],
      },
    ]
    act(() => watchItemsCallbacks.forEach((cb) => cb(items)))
    expect(screen.getByRole('alert')).toHaveTextContent('1 urgent Item')

    await goTo('#/items')
    expect(screen.queryByText(/urgent Item/)).toBeNull()

    await goTo('#/settings')
    expect(screen.queryByText(/urgent Item/)).toBeNull()
  })

  it('shows a now-level AlertBanner when a watched Item is now', () => {
    render(<AppOnLiveCatalogue />)

    const items: ItemRecord[] = [
      {
        id: core.itemId('bandages'),
        name: 'Bandages',
        state: 'out',
        categoryId: catalogue.categoryId('medicine'),
        necessity: catalogue.necessitySchema.parse('essential'),
        tagIds: [],
      },
    ]
    act(() => watchItemsCallbacks.forEach((cb) => cb(items)))

    expect(screen.getByRole('alert')).toHaveTextContent('1')
  })

  it('labels the Item dialog opened from the unknown barcode chooser and duplicates no id', async () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = async () => [{ rawValue: '4006381333931' }]
      },
    )
    const mediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [] }) },
    })
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {})
    onTestFinished(() => {
      play.mockRestore()
      if (mediaDevices) Object.defineProperty(navigator, 'mediaDevices', mediaDevices)
      else Reflect.deleteProperty(navigator, 'mediaDevices')
    })
    window.location.hash = '#/items'
    render(<AppOnLiveCatalogue />)
    await act(async () => watchItemsCallbacks.forEach((cb) => cb([bandages])))

    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    const chooser = await screen.findByRole('dialog', { name: 'Unknown barcode' })
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))

    const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
    for (const label of ['Name', 'Brand note', 'Category', 'Necessity', 'State', 'Shop override', 'Barcode']) {
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument()
    }
    expect(screen.getByRole('searchbox', { name: 'Search Items' })).toBeInTheDocument()
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id)
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
  })

  describe('desktop content column', () => {
    it("holds the top bar's title and actions to the content column", () => {
      window.location.hash = '#/items'
      const { container } = render(<AppOnLiveCatalogue />)
      expect(container.querySelector('.shell-top-bar')).toHaveAttribute('data-content-width')
    })

    it('widens the column margins to 24dp from 840px, with the top bar following', () => {
      const expanded = mediaBlock('src/app.css', '(min-width: 840px)')
      expect(expanded).toMatch(/\.app-content main\s*\{[^}]*padding-inline:\s*var\(--md-sys-spacing-6\)/)
      expect(expanded).toMatch(/--shell-top-bar-column-inset:[^;]*var\(--md-sys-spacing-6\)/)
    })

    it("centres the column, as the kit's content-width top bar assumes, with no start-aligned opt-in", () => {
      expect(read('index.html')).not.toMatch(/shell-content-start/)
      expect(declaration('src/app.css', '.app-content main', 'max-width')).toBe('var(--shell-content-width)')
      expect(declaration('src/app.css', '.app-content main', 'margin')).toBe('0 auto')
      expect(read('src/app.css')).not.toContain('--shell-column-start')
      expect(mediaBlock('src/app.css', '(min-width: 600px)')).toMatch(/padding-inline-start:\s*var\(--shell-rail-width\)/)
    })
  })
})
