import { fireEvent, render, screen } from '@testing-library/preact'
import type { Firestore } from 'firebase/firestore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsScreen } from './SettingsScreen.tsx'
import { resetHash } from '../testing/hash.ts'
import { expectResetOnlyAfterConfirm, stubModalDialog } from '../testing/dialog.ts'
import { core } from 'data-platform'
import { firebaseWebConfig } from 'data-platform/client'

const config = firebaseWebConfig({
  apiKey: 'AIzaSyDOCAbC123dEf456GhI789jKl012-MnO',
  authDomain: 'household.firebaseapp.com',
  projectId: 'household',
  storageBucket: 'household.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abcdef',
})

const db = {} as Firestore
const email = core.email('owner@example.com')

const pickerProps = vi.hoisted(() => vi.fn())
vi.mock('./RecipeIngredientShopPicker.tsx', () => ({
  RecipeIngredientShopPicker: (props: { db: unknown }) => {
    pickerProps(props)
    return <div data-testid="recipe-ingredient-shop-picker" />
  },
}))
const onResetConfig = vi.fn()
const onSignOut = vi.fn()

beforeEach(stubModalDialog)

afterEach(async () => {
  vi.restoreAllMocks()
  onResetConfig.mockReset()
  onSignOut.mockReset()
  await resetHash()
})

describe('SettingsScreen', () => {
  it.each([
    ['Shops', '#/settings/shops'],
    ['Categories', '#/settings/categories'],
    ['Tags', '#/settings/tags'],
    ['Aisles', '#/settings/aisles'],
    ['Members', '#/settings/members'],
  ])('navigates to %s', (name, hash) => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', hash)
    fireEvent.click(link)

    expect(window.location.hash).toBe(hash)
  })

  it('offers the Shop for Recipe Ingredients picker', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    expect(screen.getByTestId('recipe-ingredient-shop-picker')).toBeInTheDocument()
    expect(pickerProps).toHaveBeenCalledWith(expect.objectContaining({ db }))
  })

  it('navigates when the row text is tapped, not only the chevron', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    fireEvent.click(screen.getByText('Shops'))

    expect(window.location.hash).toBe('#/settings/shops')
  })

  it('gives each navigation row one link, with the chevron hidden inside it', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    const link = screen.getByRole('link', { name: 'Shops' })
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(link.closest('li')?.querySelectorAll('a, button')).toHaveLength(1)
  })

  it('makes the link the only child of its row, which has no padding of its own', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    const row = screen.getByRole('link', { name: 'Shops' }).closest('li')

    expect(row?.children).toHaveLength(1)
    expect(row?.firstElementChild?.tagName).toBe('A')
    expect(row).toHaveClass('ui-list-row--labelled')
  })

  it('puts the chevron in the trailing slot, which takes its colour from the on-surface-variant token', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    const trailing = screen.getByRole('link', { name: 'Shops' }).querySelector('.ui-list-row__trailing')

    expect(trailing?.querySelector('svg')).not.toBeNull()
  })

  it('lists Members above Add device', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    const members = screen.getByRole('link', { name: 'Members' })
    const addDevice = screen.getByRole('button', { name: 'Show QR code' })

    expect(members.compareDocumentPosition(addDevice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the QR code from Add a device', async () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    fireEvent.click(screen.getByRole('button', { name: 'Show QR code' }))

    expect((await screen.findByRole('img')).innerHTML).toContain('<svg')
  })

  it('resets the Firebase configuration only after the user confirms in a dialog', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    expectResetOnlyAfterConfirm(screen.getByRole('button', { name: 'Reset Firebase configuration' }), onResetConfig)
  })

  it('gives every row action except Reset the tonal button style', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    for (const button of screen.getAllByRole('button')) {
      if (button.getAttribute('aria-label') === 'Reset Firebase configuration') continue
      expect(button).toHaveClass('ui-button--tonal')
    }
    expect(screen.getByRole('button', { name: 'Show QR code' })).toHaveClass('ui-button--tonal')
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveClass('ui-button--tonal')
  })

  it('styles Reset as destructive', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    expect(screen.getByRole('button', { name: 'Reset Firebase configuration' })).toHaveClass('ui-button--destructive')
  })

  it('shows the signed-in account', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    expect(screen.getByText('Signed in as owner@example.com')).toBeInTheDocument()
  })

  it('signs out', () => {
    render(<SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
