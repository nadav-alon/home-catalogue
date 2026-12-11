import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue } from 'data-platform'
import { RecipeIngredientShopPicker } from './RecipeIngredientShopPicker.tsx'
import { grocery, pharmacy } from '../catalogue/testFixtures.ts'
import type { ShopRecord } from '../catalogue/shops.ts'
import { declaration, tokenUsage } from '../testing/css.ts'

const db = {} as Firestore
const watchShops = vi.fn()
const watchRecipeIngredientShop = vi.fn()
const setRecipeIngredientShop = vi.fn()
const reportFailure = vi.fn()
const showSnackbar = vi.fn()

vi.mock('household-ui/ui/Snackbar.tsx', () => ({
  showSnackbar: (...args: unknown[]) => showSnackbar(...args),
}))

vi.mock('../catalogue/shops.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../catalogue/shops.ts')>()),
  watchShops: (...args: unknown[]) => watchShops(...args),
}))

vi.mock('data-platform/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/client')>()),
  watchRecipeIngredientShop: (...args: unknown[]) => watchRecipeIngredientShop(...args),
  setRecipeIngredientShop: (...args: unknown[]) => setRecipeIngredientShop(...args),
}))

vi.mock('../catalogue/writeRejections.ts', () => ({
  reportFailure: (...args: unknown[]) => reportFailure(...args),
}))

let emitShops: (shops: ShopRecord[]) => void
let emitShop: (shopId: catalogue.ShopId | undefined) => void

beforeEach(() => {
  watchShops.mockImplementation((_db: unknown, cb: typeof emitShops) => {
    emitShops = cb
    return vi.fn()
  })
  watchRecipeIngredientShop.mockImplementation((_db: unknown, cb: typeof emitShop) => {
    emitShop = cb
    return vi.fn()
  })
  setRecipeIngredientShop.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderPicker() {
  render(<RecipeIngredientShopPicker db={db} />)
  act(() => emitShops([grocery, pharmacy]))
  return screen.getByRole('combobox', { name: 'Shop for Recipe Ingredients' })
}

describe('RecipeIngredientShopPicker', () => {
  it('offers None and each Shop of the Household, with None chosen while unset', () => {
    const picker = renderPicker()

    expect([...(picker as HTMLSelectElement).options].map((option) => option.text)).toEqual([
      'None',
      'Grocery',
      'Pharmacy',
    ])
    expect(picker).toHaveValue('')
  })

  it('shows the current Shop live', () => {
    const picker = renderPicker()

    act(() => emitShop(pharmacy.id))
    expect(picker).toHaveValue(pharmacy.id)

    act(() => emitShop(undefined))
    expect(picker).toHaveValue('')
  })

  it('sets the chosen Shop through the client', () => {
    const picker = renderPicker()

    fireEvent.change(picker, { target: { value: grocery.id } })

    expect(setRecipeIngredientShop).toHaveBeenCalledWith(db, grocery.id)
  })

  it('clears the Shop when None is chosen', () => {
    const picker = renderPicker()
    act(() => emitShop(grocery.id))

    fireEvent.change(picker, { target: { value: '' } })

    expect(setRecipeIngredientShop).toHaveBeenCalledWith(db, undefined)
  })

  it('describes the picker with the supporting line', () => {
    const picker = renderPicker()

    const line = screen.getByText('Items a Wanted Recipe needs go on the list under this Shop.')
    expect(picker.getAttribute('aria-describedby')?.split(' ')).toContain(line.id)
  })

  it('sets the supporting line in body-small, inset 16dp, 4dp below the field', () => {
    const css = 'src/settings/RecipeIngredientShopPicker.css'
    const rule = '.recipe-ingredient-shop-picker__supporting'

    expect(declaration(css, rule, 'font-size')).toBe('var(--md-sys-typescale-body-small-size)')
    expect(declaration(css, rule, 'line-height')).toBe('var(--md-sys-typescale-body-small-line-height)')
    expect(declaration(css, rule, 'font-weight')).toBe('var(--md-sys-typescale-body-small-weight)')
    expect(declaration(css, rule, 'letter-spacing')).toBe('var(--md-sys-typescale-body-small-tracking)')
    expect(declaration(css, rule, 'margin')).toBe('var(--md-sys-spacing-1) 0 var(--md-sys-spacing-4)')
    expect(declaration(css, rule, 'padding-inline')).toBe('var(--md-sys-spacing-4)')
    expect(tokenUsage(css).undefinedTokens).toEqual([])
  })

  it('shows a Saved snackbar once the write succeeds', async () => {
    const picker = renderPicker()

    fireEvent.change(picker, { target: { value: grocery.id } })
    await act(async () => {})

    expect(showSnackbar).toHaveBeenCalledWith({ text: 'Saved' })
  })

  it('shows no Saved snackbar when the write is refused', async () => {
    setRecipeIngredientShop.mockRejectedValue(new Error('refused'))
    const picker = renderPicker()

    fireEvent.change(picker, { target: { value: grocery.id } })
    await act(async () => {})

    expect(showSnackbar).not.toHaveBeenCalled()
  })

  it('reports a refused write', async () => {
    const refusal = new Error('refused')
    setRecipeIngredientShop.mockRejectedValue(refusal)
    const picker = renderPicker()

    fireEvent.change(picker, { target: { value: grocery.id } })
    await act(async () => {})

    expect(reportFailure).toHaveBeenCalledWith('Could not set the Shop for Recipe Ingredients', refusal)
    expect(picker).toHaveValue('')
  })
})
