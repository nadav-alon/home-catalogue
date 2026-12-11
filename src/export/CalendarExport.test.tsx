import { fileURLToPath } from 'node:url'
import { act, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalogue, core, recipes } from 'data-platform'
import { declaration, tokenUsage } from '../testing/css.ts'
import { CalendarExport } from './CalendarExport.tsx'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { wantedRecipesByItem, type RecipeRecord } from '../catalogue/recipes.ts'
import { shoppingListGroups } from '../catalogue/shoppingListGroups.ts'
import type { ItemRecord } from '../catalogue/items.ts'
import type { CategoryRecord } from '../catalogue/categories.ts'
import type { ShopRecord } from '../catalogue/shops.ts'
import type { SortingStores } from '../catalogue/aisleSort.ts'
import type { StoreRecord } from '../catalogue/stores.ts'
import { bandages, cleaning, grocery, medicine, pharmacy } from '../catalogue/testFixtures.ts'
import type { ExportResult } from './exportShoppingList.ts'


const exportShoppingList = vi.fn()
vi.mock('./exportShoppingList.ts', () => ({
  exportShoppingList: (groups: unknown, neededBy: unknown, date: unknown) => exportShoppingList(groups, neededBy, date),
}))

const outBandages: ItemRecord = { ...bandages, state: 'out' }
const orphan: ItemRecord = {
  id: core.itemId('orphan'),
  name: 'Mystery item',
  state: 'out',
  categoryId: catalogue.categoryId('deleted-category'),
  necessity: 'important',
  tagIds: [],
}

/** jsdom has no modal dialog; stand in for the browser's open/close bookkeeping. */
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  })
  exportShoppingList.mockReset()
  resetSnackbar()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** Renders the export action; `rerender` swaps in new Items, keeping the Categories and Shops. */
function renderExport(
  items: ItemRecord[],
  categories: CategoryRecord[] = [medicine],
  shops: ShopRecord[] = [pharmacy],
  sortingStores: SortingStores = new Map(),
  recipes: RecipeRecord[] = [],
  recipeShopId: catalogue.ShopId | undefined = undefined,
) {
  const bar = (current: ItemRecord[]) => (
    <TopAppBar title="Shopping list">
      <CalendarExport groups={shoppingListGroups(current, categories, shops, sortingStores, recipes, recipeShopId)} recipesByItem={wantedRecipesByItem(recipes)} />
    </TopAppBar>
  )
  const view = render(bar(items))
  return { rerender: (current: ItemRecord[]) => view.rerender(bar(current)) }
}

function renderWith(items: ItemRecord[], categories: CategoryRecord[], shops: ShopRecord[], sortingStores: SortingStores = new Map(), recipes: RecipeRecord[] = [], recipeShopId?: catalogue.ShopId) {
  const view = renderExport(items, categories, shops, sortingStores, recipes, recipeShopId)
  fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))
  return view
}

async function submit(dateValue: string) {
  fireEvent.input(screen.getByLabelText('Date'), { target: { value: dateValue } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  })
}

/** Starts an export that stays in flight, then closes the dialog; `finish` lands its result. */
async function startExportThenClose() {
  let resolve: (result: ExportResult) => void = () => {}
  exportShoppingList.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  const view = renderWith([outBandages], [medicine], [pharmacy])
  await submit('2026-03-05')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  return { view, finish: (result: ExportResult) => act(async () => resolve(result)) }
}

describe('CalendarExport', () => {
  it('exports a Recipe row in its own Not in the Catalogue event when no Shop for Recipe Ingredients is set', async () => {
    const party: RecipeRecord = { id: recipes.recipeId('party'), title: 'Party', ingredients: [{ name: 'Balloons' }], prepSteps: [], steps: [], wanted: true }
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([], [medicine], [pharmacy], new Map(), [party])

    await submit('2026-03-05')

    expect(exportShoppingList).toHaveBeenCalledWith([{ groupName: 'Not in the Catalogue', items: [], recipeRows: [{ recipe: party, position: 0, name: 'Balloons' }] }], new Map(), '2026-03-05')
  })

  it("exports a Shop's Items in the aisle order of the Store the list is sorted by", async () => {
    const aisleA = catalogue.aisleId('a')
    const aisleB = catalogue.aisleId('b')
    const store: StoreRecord = { id: catalogue.storeId('osher'), name: 'Osher Ad', shopId: grocery.id, aisleOrder: [aisleB, aisleA] }
    const rice: ItemRecord = { ...outBandages, id: core.itemId('rice'), name: 'Rice', categoryId: cleaning.id, aisleId: aisleA }
    const milk: ItemRecord = { ...outBandages, id: core.itemId('milk'), name: 'Milk', categoryId: cleaning.id, aisleId: aisleB }
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([milk, rice].reverse(), [cleaning], [grocery], new Map([[grocery.id, store]]))

    await submit('2026-03-05')

    expect(exportShoppingList).toHaveBeenCalledWith([{ groupName: grocery.name, items: [milk, rice], recipeRows: [] }], new Map(), '2026-03-05')
  })

  it('lays out the dialog actions in the shared action row', () => {
    renderWith([outBandages], [medicine], [pharmacy])

    const row = screen.getByRole('button', { name: 'Export' }).closest('.ui-dialog-actions')
    expect(row).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Cancel' }).closest('.ui-dialog-actions')).toBe(row)
    const buttons = within(row as HTMLElement).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual(['Cancel', 'Export'])
  })

  it('confirms Export with a text button, like Cancel', () => {
    renderWith([outBandages], [medicine], [pharmacy])

    expect(screen.getByRole('button', { name: 'Export' })).toHaveClass('ui-button--text')
  })

  it('renders the date input in the TextField style at the 56px (3.5rem) TextField height', () => {
    renderWith([outBandages], [medicine], [pharmacy])

    expect(screen.getByLabelText('Date')).toHaveClass('ui-field__control')
    expect(declaration(fileURLToPath(import.meta.resolve('household-ui/ui/Field.css')), '.ui-field__control', 'min-height')).toBe('3.5rem')
  })

  it('closes from Cancel', () => {
    renderWith([outBandages], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  describe('with the clock frozen', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 2, 5, 12))
    })

    it('preselects today when the dialog opens', () => {
      renderWith([outBandages], [medicine], [pharmacy])

      expect(screen.getByLabelText('Date')).toHaveValue('2026-03-05')
    })

    it('resets the date to today when the dialog is reopened', () => {
      renderWith([outBandages], [medicine], [pharmacy])
      fireEvent.input(screen.getByLabelText('Date'), { target: { value: '2026-03-09' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      vi.setSystemTime(new Date(2026, 2, 6, 12))

      fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

      expect(screen.getByLabelText('Date')).toHaveValue('2026-03-06')
    })

    it('exports with the default date without further input', async () => {
      exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
      renderWith([outBandages], [medicine], [pharmacy])

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Export' }))
      })

      expect(exportShoppingList).toHaveBeenCalledWith([{ groupName: pharmacy.name, items: [outBandages], recipeRows: [] }], new Map(), '2026-03-05')
    })
  })

  it('rejects submitting with the date cleared', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    fireEvent.input(screen.getByLabelText('Date'), { target: { value: '' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export' }))
    })

    const field = screen.getByLabelText('Date')
    expect(field).toBeInvalid()
    expect(field).toHaveAccessibleDescription('Choose a date to export to.')
    expect(screen.getAllByText('Choose a date to export to.')).toHaveLength(1)
    expect(document.querySelector('.calendar-export__error')).toBeNull()
    expect(exportShoppingList).not.toHaveBeenCalled()
  })

  const pharmacyLink = { groupName: 'Pharmacy', url: 'https://calendar.google.com/calendar/render?text=Pharmacy' }
  it.each([
    { outcome: 'popup-blocked', result: { status: 'popup-blocked' as const }, role: 'alert' },
    { outcome: 'cancelled', result: { status: 'cancelled' as const }, role: 'alert' },
    { outcome: 'exported', result: { status: 'exported' as const }, role: 'status' },
    { outcome: 'fallback', result: { status: 'fallback' as const, links: [pharmacyLink] }, role: 'status' },
  ])('shows the $outcome outcome in the form, directly before the actions holding the Export button', async ({ result, role }) => {
    exportShoppingList.mockResolvedValueOnce(result)
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')

    const message = screen.getByRole(role)
    const actions = screen.getByRole('button', { name: 'Export' }).closest('.ui-dialog-actions')
    expect(message.closest('form')).toBe(screen.getByLabelText('Date').closest('form'))
    expect(actions?.closest('form')).toBe(message.closest('form'))
    expect(message.nextElementSibling).toBe(actions)
    expect(screen.getByLabelText('Date').compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('clears an earlier outcome when submitting with the date cleared', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'cancelled' })
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')
    expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in was cancelled.')

    await submit('')

    expect(screen.queryByText('Google sign-in was cancelled.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Date')).toHaveAccessibleDescription('Choose a date to export to.')
  })

  it('clears the Date error on input', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('')
    expect(screen.getByLabelText('Date')).toBeInvalid()

    fireEvent.input(screen.getByLabelText('Date'), { target: { value: '2026-03-05' } })

    expect(screen.getByLabelText('Date')).not.toBeInvalid()
  })

  it('clears the Date error when the dialog is reopened', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.getByLabelText('Date')).not.toBeInvalid()
  })

  it('disables Export to Calendar while the Shopping list has nothing to buy', () => {
    renderExport([])

    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeDisabled()
  })

  it('keeps Export to Calendar enabled when every pending Item is listed under Unknown Shop', () => {
    renderExport([orphan])

    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeEnabled()
  })

  it('enables Export to Calendar as soon as the Shopping list has an Item to buy', () => {
    const view = renderExport([])
    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeDisabled()

    view.rerender([outBandages])

    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeEnabled()
  })

  it('rejects exporting while offline, without attempting the export', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await submit('2026-03-05')

    expect(screen.getByRole('alert')).toHaveTextContent('Exporting to Calendar needs a connection.')
    expect(exportShoppingList).not.toHaveBeenCalled()
  })

  it('says Export needs a connection, opening no dialog, when pressed offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    renderExport([outBandages])
    render(<SnackbarHost />)

    const button = screen.getByRole('button', { name: 'Export to Calendar' })
    expect(button).toBeEnabled()
    fireEvent.click(button)

    expect(screen.getByText('Export needs a connection')).toBeInTheDocument()
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled()
    expect(exportShoppingList).not.toHaveBeenCalled()
  })

  it('shows Export to Calendar as an icon button with no visible text', () => {
    renderExport([outBandages])

    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toHaveTextContent('')
    expect(screen.getByRole('button', { name: 'Export to Calendar' }).querySelector('svg')).not.toBeNull()
  })

  it('exports the pending Items grouped by Shop, on the chosen date', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    expect(exportShoppingList).toHaveBeenCalledWith([{ groupName: pharmacy.name, items: [outBandages], recipeRows: [] }], new Map(), '2026-03-05')
    expect(screen.getByRole('status')).toHaveTextContent('Exported to Calendar.')
  })

  it('notes pending Items with no resolved Shop are left out of the export', () => {
    renderWith([outBandages, orphan], [medicine], [pharmacy])

    expect(screen.getByText("1 pending Item with no Shop to export under won't be included in the export.")).toBeInTheDocument()
  })

  it('shows a deep link per Shop when the export falls back', async () => {
    exportShoppingList.mockResolvedValueOnce({
      status: 'fallback',
      links: [{ groupName: 'Pharmacy', url: 'https://calendar.google.com/calendar/render?text=Pharmacy' }],
    })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    const link = screen.getByRole('link', { name: 'Pharmacy' })
    expect(link).toHaveAttribute('href', 'https://calendar.google.com/calendar/render?text=Pharmacy')
  })

  it.each([
    ['cancelled', 'Google sign-in was cancelled.'],
    ['popup-blocked', 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.'],
  ] as const)('on %s shows its copy, no fallback links, and leaves Export available to retry', async (status, copy) => {
    exportShoppingList.mockResolvedValueOnce({ status })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    expect(screen.getByText(copy)).toBeInTheDocument()
    expect(screen.queryByText(/Couldn't reach Google Calendar/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Pharmacy' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  })

  it.each([
    ['cancelled', 'Google sign-in was cancelled.'],
    ['popup-blocked', 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.'],
  ] as const)('shows a fresh dialog when reopened after %s', async (status, copy) => {
    exportShoppingList.mockResolvedValueOnce({ status })
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')
    expect(screen.getByText(copy)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByText(copy)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  })

  it('shows no error when the dialog is reopened after an offline export attempt', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await submit('2026-03-05')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows no success status when the dialog is reopened after an export', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')
    expect(screen.getByText('Exported to Calendar.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByText('Exported to Calendar.')).not.toBeInTheDocument()
  })

  it('shows no fallback links when the dialog is reopened after a fallback', async () => {
    exportShoppingList.mockResolvedValueOnce({
      status: 'fallback',
      links: [{ groupName: 'Pharmacy', url: 'https://calendar.google.com/calendar/render?text=Pharmacy' }],
    })
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')
    expect(screen.getByRole('link', { name: 'Pharmacy' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByRole('link', { name: 'Pharmacy' })).not.toBeInTheDocument()
  })

  it('keeps Export disabled and starts no second export when reopened while an export is in flight', async () => {
    const { finish } = await startExportThenClose()

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))
    const exportButton = screen.getByRole('button', { name: 'Exporting…' })
    expect(exportButton).toBeDisabled()
    expect(screen.getByLabelText('Date')).toHaveValue('2026-03-05')
    fireEvent.submit(exportButton.closest('form')!)
    expect(exportShoppingList).toHaveBeenCalledTimes(1)

    await finish({ status: 'exported' })
    expect(screen.getByText('Exported to Calendar.')).toBeInTheDocument()
    expect(exportButton).toBeEnabled()
  })

  it('reopens the dialog on the result of an export started online when pressed after going offline', async () => {
    const { finish } = await startExportThenClose()
    await finish({ status: 'exported' })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByText('Export needs a connection')).not.toBeInTheDocument()
    expect(screen.getByText('Exported to Calendar.')).toBeInTheDocument()
  })

  it('reopens the dialog on an export still in flight when pressed after going offline', async () => {
    await startExportThenClose()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByText('Export needs a connection')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exporting…' })).toBeDisabled()
  })

  it('labels the Export button "Exporting…" while the export works, then restores it', async () => {
    const { finish } = await startExportThenClose()
    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))
    expect(screen.getByRole('button', { name: 'Exporting…' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()

    await finish({ status: 'exported' })
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  })

  it('keeps a result that landed while the dialog was closed reachable after the list empties', async () => {
    const { view, finish } = await startExportThenClose()
    view.rerender([])
    await finish({ status: 'exported' })

    const open = screen.getByRole('button', { name: 'Export to Calendar' })
    expect(open).toBeEnabled()
    fireEvent.click(open)
    expect(screen.getByText('Exported to Calendar.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Export to Calendar' })).toBeDisabled()
  })

  it('keeps fallback links that landed while the dialog was closed reachable after the list empties', async () => {
    const { view, finish } = await startExportThenClose()
    view.rerender([])
    await finish({ status: 'fallback' as const, links: [{ groupName: 'Pharmacy', url: 'https://calendar.google.com/calendar/render?text=Pharmacy' }] })

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.getByRole('link', { name: 'Pharmacy' })).toBeInTheDocument()
  })

  it('keeps the unseen fallback links when Export is pressed with an empty list', async () => {
    const { view, finish } = await startExportThenClose()
    view.rerender([])
    await finish({ status: 'fallback' as const, links: [{ groupName: 'Pharmacy', url: 'https://calendar.google.com/calendar/render?text=Pharmacy' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    const exportButton = screen.getByRole('button', { name: 'Export' })
    expect(exportButton).toBeDisabled()
    fireEvent.submit(exportButton.closest('form')!)

    expect(screen.getByRole('link', { name: 'Pharmacy' })).toBeInTheDocument()
    expect(screen.queryByText('No pending Items to export.')).not.toBeInTheDocument()
  })

  it('keeps the old status and date when reopened after a result landed while closed, with Items still pending', async () => {
    const { finish } = await startExportThenClose()
    await finish({ status: 'exported' })

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.getByText('Exported to Calendar.')).toBeInTheDocument()
    expect(screen.getByLabelText('Date')).toHaveValue('2026-03-05')
  })

  it('opens a fresh dialog with today\'s date once a result landed while closed has been seen', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 5, 15, 12))
    const { finish } = await startExportThenClose()
    await finish({ status: 'exported' })
    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.queryByText('Exported to Calendar.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Date')).toHaveValue('2026-06-15')
  })

  it('says pending Items need a Shop, not that nothing is pending, when none has a Shop to export under', async () => {
    const deletedShop: CategoryRecord = { ...medicine, defaultShopId: catalogue.shopId('deleted-shop') }
    renderWith([orphan, outBandages], [deletedShop], [pharmacy])

    await submit('2026-03-05')

    expect(screen.getByRole('alert')).toHaveTextContent('2 pending Items need a Shop before they can be exported.')
    expect(exportShoppingList).not.toHaveBeenCalled()
  })

  it("shows no won't-be-included note when nothing can be exported, leaving the alert to explain", async () => {
    renderWith([orphan], [medicine], [pharmacy])

    expect(screen.queryByText(/won't be included/)).not.toBeInTheDocument()
    await submit('2026-03-05')

    expect(screen.getByRole('alert')).toHaveTextContent('1 pending Item needs a Shop before it can be exported.')
    expect(screen.queryByText(/won't be included/)).not.toBeInTheDocument()
  })

  it("counts a pending Item whose Shop record was deleted in the won't-be-included note, and exports the rest", async () => {
    const deletedShopCategory: CategoryRecord = {
      ...medicine,
      id: catalogue.categoryId('deleted-shop-category'),
      defaultShopId: catalogue.shopId('deleted-shop'),
    }
    const strandedItem: ItemRecord = { ...orphan, id: core.itemId('stranded'), categoryId: deletedShopCategory.id }
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([outBandages, strandedItem], [medicine, deletedShopCategory], [pharmacy])

    expect(
      screen.getByText("1 pending Item with no Shop to export under won't be included in the export."),
    ).toBeInTheDocument()
    await submit('2026-03-05')

    expect(exportShoppingList).toHaveBeenCalledWith([{ groupName: pharmacy.name, items: [outBandages], recipeRows: [] }], new Map(), '2026-03-05')
  })

  it('uses the singular when one pending Item needs a Shop', async () => {
    renderWith([orphan], [medicine], [pharmacy])

    await submit('2026-03-05')

    expect(screen.getByRole('alert')).toHaveTextContent('1 pending Item needs a Shop before it can be exported.')
  })

  it('rejects exporting when the Items are marked enough while the dialog is open', async () => {
    const view = renderWith([outBandages], [medicine], [pharmacy])
    view.rerender([])

    await submit('2026-03-05')

    expect(screen.getByRole('alert')).toHaveTextContent('No pending Items to export.')
    expect(exportShoppingList).not.toHaveBeenCalled()
  })

  it('shows a blocked pop-up as an error alert', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'popup-blocked' })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Your browser blocked the Google sign-in window.')
    expect(alert).toHaveClass('calendar-export__error')
  })

  it('shows the offline message in the same error element', async () => {
    renderWith([outBandages], [medicine], [pharmacy])
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await submit('2026-03-05')

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Exporting to Calendar needs a connection.')
    expect(alert).toHaveClass('calendar-export__error')
  })

  it('keeps the exported message a plain status', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'exported' })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    const message = screen.getByRole('status')
    expect(message).toHaveTextContent('Exported to Calendar.')
    expect(message).not.toHaveClass('calendar-export__error')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a cancelled sign-in as an error line apart from the supporting text', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'cancelled' })
    renderWith([outBandages], [medicine], [pharmacy])

    await submit('2026-03-05')

    const message = screen.getByRole('alert')
    expect(message).toHaveTextContent('Google sign-in was cancelled.')
    expect(message).toHaveClass('calendar-export__signin-error')
    expect(message).not.toBe(screen.getByText(/Creates one Calendar event per Shop/))
    const file = 'src/export/CalendarExport.css'
    expect(declaration(file, '.calendar-export__signin-error', 'color')).toBe('var(--md-sys-color-error)')
    expect(declaration(file, '.calendar-export__signin-error', 'font-size')).toBe('var(--md-sys-typescale-body-medium-size)')
  })

  it('styles the error element on error-container from defined tokens', () => {
    const rule = '.calendar-export__error'
    const file = 'src/export/CalendarExport.css'
    expect(declaration(file, rule, 'background')).toBe('var(--md-sys-color-error-container)')
    expect(declaration(file, rule, 'color')).toBe('var(--md-sys-color-on-error-container)')
    expect(tokenUsage(file).undefinedTokens).toEqual([])
  })

  it('sets the supporting line in all four body-medium tokens', () => {
    const file = 'src/export/CalendarExport.css'
    const rule = '.calendar-export__supporting'
    for (const [property, token] of [
      ['font-size', 'size'],
      ['line-height', 'line-height'],
      ['font-weight', 'weight'],
      ['letter-spacing', 'tracking'],
    ]) {
      expect(declaration(file, rule, property)).toBe(`var(--md-sys-typescale-body-medium-${token})`)
    }
  })

  it('says what the export creates, before the Date field, whenever the dialog opens', () => {
    renderWith([outBandages], [medicine], [pharmacy])
    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    const line = screen.getByText('Creates one Calendar event per Shop on this date, listing what to buy there.')
    const date = screen.getByLabelText('Date')
    expect(line.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says what the export creates when the dialog is reopened after a blocked pop-up', async () => {
    exportShoppingList.mockResolvedValueOnce({ status: 'popup-blocked' })
    renderWith([outBandages], [medicine], [pharmacy])
    await submit('2026-03-05')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Export to Calendar' }))

    expect(screen.getByText('Creates one Calendar event per Shop on this date, listing what to buy there.')).toBeInTheDocument()
  })
})
