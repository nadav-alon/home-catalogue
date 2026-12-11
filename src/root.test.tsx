import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Root } from './root.tsx'
import {
  FIREBASE_CONFIG_STORAGE_KEY,
  firebaseWebConfig,
  getStoredFirebaseWebConfig,
  saveFirebaseWebConfig,
  type AuthUser,
} from 'data-platform/client'
import { householdTransferUrl } from './firebase/householdTransferUrl.ts'
import { uxWiring } from './firebase/uxMode.ts'
import { resetHash } from './testing/hash.ts'
import { answerResetDialog, stubModalDialog } from './testing/dialog.ts'

// These tests are about the Firebase config lifecycle, not auth, so the auth gate is
// stubbed as an already-signed-in member throughout.
/** Counts how many collection listeners the catalogue opened and how many were unsubscribed, per collection. */
const listenerCalls = vi.hoisted(() => {
  const opened: Record<string, number> = {}
  const closed: Record<string, number> = {}
  return {
    opened: (name: string, ..._args: unknown[]) => {
      opened[name] = (opened[name] ?? 0) + 1
      return () => {
        closed[name] = (closed[name] ?? 0) + 1
      }
    },
    counts: { opened, closed },
    reset: () => {
      for (const key of Object.keys(opened)) delete opened[key]
      for (const key of Object.keys(closed)) delete closed[key]
    },
  }
})
const member: AuthUser = { uid: 'owner-uid', email: 'owner@example.com' } as unknown as AuthUser
const onAuthChange = vi.fn()
const START_OVER = "Start over: reset this device's Firebase configuration"
const signOut = vi.fn()
const householdExists = vi.fn()
const isHouseholdMember = vi.fn()
const initFirebase = vi.fn()
const terminateFirebase = vi.fn()
vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  initFirebase: (...args: unknown[]) => initFirebase(...args),
  terminateFirebase: (client: unknown) => terminateFirebase(client),
  authClient: (app: unknown) => ({
    onAuthChange: (cb: (user: AuthUser | null) => void) => onAuthChange(app, cb),
    signIn: vi.fn(),
    signOut: () => signOut(app),
  }),
  householdExists: (db: unknown) => householdExists(db),
  isHouseholdMember: (db: unknown, uid: unknown) => isHouseholdMember(db, uid),
  watchRecipeIngredientShop: () => vi.fn(),
  setRecipeIngredientShop: vi.fn().mockResolvedValue(undefined),
  claimHousehold: vi.fn(),
  joinFromInvite: vi.fn().mockResolvedValue(false),
}))

vi.mock('./catalogue/stores.ts', () => ({
  watchStores: () => vi.fn(),
}))
vi.mock('./catalogue/shops.ts', () => ({
  watchShops: (...args: unknown[]) => listenerCalls.opened('Shops', ...args),
}))
vi.mock('./catalogue/aisles.ts', () => ({
  watchAisles: (...args: unknown[]) => listenerCalls.opened('Aisles', ...args),
}))
vi.mock('./catalogue/stores.ts', () => ({
  watchStores: () => vi.fn(),
}))
vi.mock('./catalogue/tags.ts', () => ({
  watchTags: (...args: unknown[]) => listenerCalls.opened('Tags', ...args),
}))
vi.mock('./catalogue/categories.ts', () => ({
  watchCategories: (...args: unknown[]) => listenerCalls.opened('Categories', ...args),
}))
vi.mock('./catalogue/recipes.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./catalogue/recipes.ts')>()),
  watchRecipes: (...args: unknown[]) => listenerCalls.opened('Recipes', ...args),
}))
vi.mock('./catalogue/items.ts', () => ({
  watchItems: (...args: unknown[]) => listenerCalls.opened('Items', ...args),
  createItem: vi.fn(),
  updateItem: vi.fn(),
}))

const readDeployedPlatform = vi.fn()
vi.mock('./platform/readDeployedPlatform.ts', () => ({
  readDeployedPlatform: (db: unknown) => readDeployedPlatform(db),
}))

const checkPlatform = vi.fn()
// Keep the real catalogue/core exports (the managers read catalogue during render); only
// checkPlatform is stubbed, so the platform-version tests control its result (a test may also
// delegate it to the real one).
vi.mock('data-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('data-platform')>()
  return {
    ...actual,
    core: { ...actual.core, checkPlatform: (deployed: unknown) => checkPlatform(deployed) },
  }
})

const validConfig = firebaseWebConfig({
  apiKey: 'AIzaSyDOCAbC123dEf456GhI789jKl012-MnO',
  authDomain: 'household.firebaseapp.com',
  projectId: 'household',
  storageBucket: 'household.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abcdef',
})

const REPLACE_TITLE = 'Replace the stored configuration?'

const fakeClient = { app: 'fake-app', db: 'fake-db' }

function hashOf(url: string): string {
  return url.slice(url.indexOf('#'))
}

/** Settings is chosen by the URL, so the hash is set before rendering: the router reads it on mount. */
function startOnSettings() {
  window.location.hash = '#/settings'
}

async function resetFromSettings() {
  fireEvent.click(await screen.findByRole('button', { name: 'Reset Firebase configuration' }))
  answerResetDialog('Reset')
}

function startSignedOut() {
  onAuthChange.mockImplementation((_app: unknown, cb: (user: AuthUser | null) => void) => {
    cb(null)
    return vi.fn()
  })
}

function startAsNonMember() {
  isHouseholdMember.mockResolvedValue(false)
}

/** The pre-sign-in cards offer Start over; `cardHeading` is the card each test expects to be showing. */
async function clickResetOn(cardHeading: string, confirmed: boolean) {
  await screen.findByRole('heading', { name: cardHeading })
  fireEvent.click(screen.getByRole('button', { name: START_OVER }))
  answerResetDialog(confirmed ? 'Reset' : 'Cancel')
}

afterEach(async () => {
  vi.restoreAllMocks()
  await resetHash()
})

beforeEach(() => {
  stubModalDialog()
  localStorage.clear()
  history.replaceState(null, '', '/')
  initFirebase.mockClear()
  initFirebase.mockReturnValue(fakeClient)
  terminateFirebase.mockClear()
  terminateFirebase.mockResolvedValue(undefined)
  listenerCalls.reset()
  onAuthChange.mockReset()
  onAuthChange.mockImplementation((_app: unknown, cb: (user: AuthUser | null) => void) => {
    cb(member)
    return vi.fn()
  })
  householdExists.mockReset().mockResolvedValue(true)
  isHouseholdMember.mockReset().mockResolvedValue(true)
  readDeployedPlatform.mockReset()
  readDeployedPlatform.mockResolvedValue('deployed-meta')
  checkPlatform.mockReset()
  checkPlatform.mockReturnValue('ok')
})

describe('Root', () => {
  it('shows the setup screen when no config is stored', () => {
    render(<Root />)

    expect(screen.getByRole('heading', { name: 'Set up' })).toBeInTheDocument()
    expect(initFirebase).not.toHaveBeenCalled()
  })

  it('initialises Firebase and shows the app once config is stored', async () => {
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    expect(initFirebase).toHaveBeenCalledWith(validConfig, { local: undefined })
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  it('moves a config stored under the old key to the platform-wide key on first load', async () => {
    localStorage.setItem('home-catalogue:firebase-config', JSON.stringify(validConfig))

    render(<Root />)

    expect(initFirebase).toHaveBeenCalledWith(validConfig, { local: undefined })
    expect(getStoredFirebaseWebConfig()).toEqual(validConfig)
    expect(localStorage.getItem('home-catalogue:firebase-config')).toBeNull()
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  it('shows the app after the setup screen submits a valid config', async () => {
    render(<Root />)

    fireEvent.input(screen.getByLabelText('Firebase web config'), {
      target: { value: JSON.stringify(validConfig) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(initFirebase).toHaveBeenCalledWith(validConfig, { local: undefined })
  })

  it('returns to the setup screen and clears storage when reset', async () => {
    saveFirebaseWebConfig(validConfig)
    startOnSettings()
    render(<Root />)

    await resetFromSettings()

    expect(await screen.findByRole('heading', { name: 'Set up' })).toBeInTheDocument()
    expect(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)).toBeNull()
    expect(terminateFirebase).toHaveBeenCalledWith(fakeClient)
  })

  it('tears down the previous client before initialising a new one after reset', async () => {
    saveFirebaseWebConfig(validConfig)
    startOnSettings()
    render(<Root />)

    await resetFromSettings()
    await screen.findByRole('heading', { name: 'Set up' })

    const otherConfig = firebaseWebConfig({ ...validConfig, projectId: 'other-household' })
    fireEvent.input(screen.getByLabelText('Firebase web config'), {
      target: { value: JSON.stringify(otherConfig) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(terminateFirebase).toHaveBeenCalledWith(fakeClient)
    expect(initFirebase).toHaveBeenLastCalledWith(otherConfig, { local: undefined })
  })

  it.each([
    ['signed-out', 'Sign in', startSignedOut],
    ['non-member', 'Not a member', startAsNonMember],
  ])('resets from the %s card: back to Setup, config cleared, client terminated', async (_card, heading, start) => {
    start()
    saveFirebaseWebConfig(validConfig)
    render(<Root />)

    await clickResetOn(heading, true)

    expect(await screen.findByRole('heading', { name: 'Set up' })).toBeInTheDocument()
    expect(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)).toBeNull()
    expect(terminateFirebase).toHaveBeenCalledWith(fakeClient)
  })

  it.each([
    ['signed-out', 'Sign in', startSignedOut],
    ['non-member', 'Not a member', startAsNonMember],
  ])('keeps the config and the %s card when the confirm is cancelled', async (_card, heading, start) => {
    start()
    saveFirebaseWebConfig(validConfig)
    render(<Root />)

    await clickResetOn(heading, false)

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(validConfig)
    expect(terminateFirebase).not.toHaveBeenCalled()
  })

  it('offers Reset to a member only in Settings, and signs out the connected client from Settings, and nowhere else', async () => {
    saveFirebaseWebConfig(validConfig)
    const { unmount } = render(<Root />)
    await screen.findByRole('navigation', { name: 'Main' })
    expect(screen.queryByRole('button', { name: /^Sign out/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reset Firebase configuration' })).toBeNull()
    unmount()

    startOnSettings()
    render(<Root />)
    fireEvent.click(await screen.findByRole('button', { name: /^Sign out/ }))

    expect(signOut).toHaveBeenCalledWith(fakeClient.app)
  })

  it('shows the signed-in email in Settings', async () => {
    saveFirebaseWebConfig(validConfig)
    startOnSettings()
    render(<Root />)

    expect(await screen.findByText('Signed in as owner@example.com')).toBeInTheDocument()
  })

  it('unsubscribes every catalogue listener when the member signs out', async () => {
    let report!: (user: AuthUser | null) => void
    onAuthChange.mockImplementation((_app: unknown, cb: (user: AuthUser | null) => void) => {
      report = cb
      cb(member)
      return vi.fn()
    })
    saveFirebaseWebConfig(validConfig)
    render(<Root />)
    await screen.findByRole('navigation', { name: 'Main' })
    const names = ['Items', 'Categories', 'Shops', 'Tags', 'Aisles', 'Recipes']
    await waitFor(() => {
      for (const name of names) expect(listenerCalls.counts.opened[name]).toBeGreaterThan(0)
    })

    act(() => report(null))

    await screen.findByRole('button', { name: 'Sign in with Google' })
    await waitFor(() => {
      for (const name of names) expect(listenerCalls.counts.closed[name]).toBe(listenerCalls.counts.opened[name])
    })
  })

  it('checks the deployed platform doc against the connected client', async () => {
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    await screen.findByRole('navigation', { name: 'Main' })
    await waitFor(() => expect(checkPlatform).toHaveBeenCalledWith('deployed-meta'))
    expect(readDeployedPlatform).toHaveBeenCalledWith(fakeClient.db)
  })

  it('does not read the platform version before sign-in', async () => {
    onAuthChange.mockImplementation((_app: unknown, cb: (user: AuthUser | null) => void) => {
      cb(null)
      return vi.fn()
    })
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    await screen.findByRole('heading', { name: 'Sign in' })
    expect(readDeployedPlatform).not.toHaveBeenCalled()
  })

  it('shows no banner once checkPlatform resolves ok', async () => {
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    await screen.findByRole('navigation', { name: 'Main' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('when the platform version read fails', () => {
    const unhandled = vi.fn()

    beforeEach(() => {
      unhandled.mockClear()
      process.on('unhandledRejection', unhandled)
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })

    afterEach(() => {
      vi.useRealTimers()
      process.off('unhandledRejection', unhandled)
    })

    it('keeps the app usable while the read keeps rejecting', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      readDeployedPlatform.mockRejectedValue(new Error('offline'))
      checkPlatform.mockReturnValue('outdated')
      saveFirebaseWebConfig(validConfig)

      render(<Root />)

      await screen.findByRole('navigation', { name: 'Main' })
      await vi.advanceTimersByTimeAsync(1000)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(checkPlatform).not.toHaveBeenCalled()
      expect(unhandled).not.toHaveBeenCalled()
    })

    it('settles once a retry succeeds', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      readDeployedPlatform.mockRejectedValueOnce(new Error('offline'))
      checkPlatform.mockReturnValue('outdated')
      saveFirebaseWebConfig(validConfig)

      render(<Root />)

      await screen.findByRole('navigation', { name: 'Main' })
      await vi.advanceTimersByTimeAsync(60000)
      expect(await screen.findByRole('alert')).toHaveTextContent('Ask whoever set up this Household to update it')
      expect(readDeployedPlatform).toHaveBeenCalledTimes(2)
      expect(checkPlatform).toHaveBeenCalledTimes(1)
      expect(unhandled).not.toHaveBeenCalled()
    })
  })

  it('shows a blocking banner once checkPlatform resolves outdated', async () => {
    checkPlatform.mockReturnValue('outdated')
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Ask whoever set up this Household to update it')
  })

  it.each(['outdated', 'missing', 'appOutdated'] as const)('places the %s platform banner in the content column, above the offline strip and below the app bar', async (check) => {
    checkPlatform.mockReturnValue(check)
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    const banner = await screen.findByRole('alert')
    const main = screen.getByRole('main')
    const strip = main.querySelector('.offline-strip')
    expect(banner.parentElement).toBe(main)
    expect(strip).not.toBeNull()
    expect(banner.compareDocumentPosition(strip as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(banner.closest('header')).toBeNull()
    expect(banner.closest('nav')).toBeNull()
  })

  it('shows a blocking banner once checkPlatform resolves missing', async () => {
    checkPlatform.mockReturnValue('missing')
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Ask whoever set up this Household to update it')
  })
})

describe('Root with a device transfer fragment in the URL', () => {
  it('saves a valid fragment, strips it from the URL, and proceeds to sign-in', async () => {
    onAuthChange.mockImplementation((_app: unknown, cb: (user: AuthUser | null) => void) => {
      cb(null)
      return vi.fn()
    })
    history.replaceState(null, '', '/' + hashOf(householdTransferUrl(validConfig)))

    render(<Root />)

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(validConfig)
    expect(location.hash).toBe('')
  })

  it('ignores a truncated fragment, showing the error on the setup screen, without saving', () => {
    const truncated = hashOf(householdTransferUrl(validConfig)).slice(0, -10)
    history.replaceState(null, '', '/' + truncated)

    render(<Root />)

    expect(screen.getByRole('heading', { name: 'Set up' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/truncated or corrupted/)
    expect(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)).toBeNull()
    expect(location.hash).toBe('')
  })

  it('asks before replacing a different stored config, and keeps the old one when declined', async () => {
    saveFirebaseWebConfig(validConfig)
    const otherConfig = firebaseWebConfig({ ...validConfig, projectId: 'other-household' })
    history.replaceState(null, '', '/' + hashOf(householdTransferUrl(otherConfig)))
    const confirmSpy = vi.spyOn(window, 'confirm')

    render(<Root />)

    expect(screen.getByRole('dialog', { name: REPLACE_TITLE })).toBeInTheDocument()
    expect(initFirebase).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(validConfig)
    fireEvent.click(within(screen.getByRole('dialog', { name: REPLACE_TITLE })).getByRole('button', { name: 'Cancel' }))

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(initFirebase).toHaveBeenCalledWith(validConfig, { local: undefined })
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(validConfig)
    expect(location.hash).toBe('')
  })

  it('replaces the stored config when the user confirms', async () => {
    saveFirebaseWebConfig(validConfig)
    const otherConfig = firebaseWebConfig({ ...validConfig, projectId: 'other-household' })
    history.replaceState(null, '', '/' + hashOf(householdTransferUrl(otherConfig)))
    const confirmSpy = vi.spyOn(window, 'confirm')

    render(<Root />)

    expect(screen.getByRole('dialog', { name: REPLACE_TITLE })).toBeInTheDocument()
    expect(initFirebase).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(validConfig)
    fireEvent.click(within(screen.getByRole('dialog', { name: REPLACE_TITLE })).getByRole('button', { name: 'Replace' }))

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(initFirebase).toHaveBeenCalledWith(otherConfig, { local: undefined })
    expect(JSON.parse(localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY)!)).toEqual(otherConfig)
  })

  it('treats a fragment matching the already-stored config as a no-op, without asking', async () => {
    saveFirebaseWebConfig(validConfig)
    history.replaceState(null, '', '/' + hashOf(householdTransferUrl(validConfig)))
    const confirmSpy = vi.spyOn(window, 'confirm')
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')

    render(<Root />)

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(initFirebase).toHaveBeenCalledWith(validConfig, { local: undefined })
    expect(setItemSpy).not.toHaveBeenCalled()
    expect(location.hash).toBe('')
  })
})

describe('Root in ux mode', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('skips setup and initialises Firebase from the demo config, ignoring a stored one', async () => {
    vi.stubEnv('MODE', 'ux')
    saveFirebaseWebConfig(validConfig)

    render(<Root />)

    expect(initFirebase).toHaveBeenCalledWith(uxWiring()!.config, { local: uxWiring()!.local })
    expect(screen.queryByRole('heading', { name: 'Set up' })).not.toBeInTheDocument()
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  it('shows no platform banner in ux mode when the deployed version is this release’s PLATFORM_VERSION', async () => {
    const actual = await vi.importActual<typeof import('data-platform')>('data-platform')
    vi.stubEnv('MODE', 'ux')
    const meta = { version: actual.core.PLATFORM_VERSION }
    readDeployedPlatform.mockResolvedValue(meta)
    checkPlatform.mockImplementation(actual.core.checkPlatform)

    render(<Root />)

    await waitFor(() => expect(checkPlatform).toHaveBeenCalledWith(meta))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
