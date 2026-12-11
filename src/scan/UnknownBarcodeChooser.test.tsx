import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { core } from 'data-platform'
import { UnknownBarcodeChooser } from './UnknownBarcodeChooser.tsx'
import { bandages } from '../catalogue/testFixtures.ts'
import type { BarcodeHolder, ItemRecord } from '../catalogue/items.ts'
import { stubModalDialog } from '../testing/dialog.ts'
import { teardownDialogs } from 'household-ui/testing/dialog.ts'

const barcode = core.barcode('4006381333931')

beforeEach(() => {
  stubModalDialog()
})

afterEach(async () => {
  cleanup()
  await teardownDialogs()
})

function renderChooser(holders: BarcodeHolder[] = [], items: ItemRecord[] = [bandages]) {
  render(<UnknownBarcodeChooser barcode={barcode} items={items} holders={holders} onAttach={vi.fn()} onNewItem={vi.fn()} onClose={vi.fn()} />)
  return screen.getByRole('dialog')
}

describe('UnknownBarcodeChooser focus', () => {
  it('puts focus on the Find an Item field when the picker opens', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('searchbox', { name: 'Find an Item' }))
  })

  it('returns focus to the Find an Item field when the Move barcode step is cancelled', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    expect(screen.getByRole('dialog', { name: 'Move barcode?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Find an Item' }))
  })

  it('puts focus on Add to existing Item when Back leaves the picker', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Back' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
  })

  it('returns focus to Add to existing Item when Move barcode from New Item is cancelled', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
  })

  it('puts focus on Cancel when a picked Item opens the Move barcode step', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('puts focus on Cancel when New Item opens the Move barcode step', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })
})

describe('UnknownBarcodeChooser search', () => {
  it('says no Item matches when the text matches none, and brings the list back when cleared', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    const field = within(chooser).getByRole('searchbox', { name: 'Find an Item' })
    fireEvent.input(field, { target: { value: 'zzz' } })
    expect(within(chooser).getByText('No Items match "zzz".')).toBeInTheDocument()
    expect(within(chooser).queryByText('Bandages')).not.toBeInTheDocument()
    fireEvent.input(field, { target: { value: '' } })
    expect(within(chooser).queryByText(/No Items match/)).not.toBeInTheDocument()
    expect(within(chooser).getByText('Bandages')).toBeInTheDocument()
  })

  it('searches through the kit SearchBar, whose themed Clear search button empties the field', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(within(chooser).queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
    const field = within(chooser).getByRole('searchbox', { name: 'Find an Item' })
    fireEvent.input(field, { target: { value: 'zzz' } })
    fireEvent.click(within(chooser).getByRole('button', { name: 'Clear search' }))
    expect(field).toHaveValue('')
    expect(within(chooser).getByText('Bandages')).toBeInTheDocument()
  })
})

describe('UnknownBarcodeChooser with no Items', () => {
  it('says nothing about a search until non-blank text is typed', () => {
    const chooser = renderChooser([], [])
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(within(chooser).queryByText(/No Items match/)).not.toBeInTheDocument()
    const field = within(chooser).getByRole('searchbox', { name: 'Find an Item' })
    fireEvent.input(field, { target: { value: '   ' } })
    expect(within(chooser).queryByText(/No Items match/)).not.toBeInTheDocument()
    fireEvent.input(field, { target: { value: 'zzz' } })
    expect(within(chooser).getByText('No Items match "zzz".')).toBeInTheDocument()
  })
})

describe('UnknownBarcodeChooser step one', () => {
  it('names the deleted Items the Barcode sits on, in plain words', () => {
    const chooser = renderChooser([{ id: core.itemId('s'), name: 'Sponges' }, { id: core.itemId('c'), name: 'Cloths' }])
    expect(within(chooser).getByText('No Item carries 4006381333931 now. It was on Sponges and Cloths, which are deleted.')).toBeInTheDocument()
    expect(within(chooser).queryByText(/live/)).not.toBeInTheDocument()
  })

  it('joins three or more deleted Items with a final "and"', () => {
    const chooser = renderChooser([{ id: core.itemId('s'), name: 'Sponges' }, { id: core.itemId('c'), name: 'Cloths' }, { id: core.itemId('r'), name: 'Rags' }])
    expect(within(chooser).getByText('No Item carries 4006381333931 now. It was on Sponges, Cloths, and Rags, which are deleted.')).toBeInTheDocument()
  })

  it('names a single deleted Item in the singular', () => {
    const chooser = renderChooser([{ id: core.itemId('s'), name: 'Sponges' }])
    expect(within(chooser).getByText('No Item carries 4006381333931 now. It was on Sponges, which is deleted.')).toBeInTheDocument()
  })

  it('reads as plain when no Item has ever carried the Barcode', () => {
    const chooser = renderChooser()
    expect(within(chooser).getByText('No Item carries 4006381333931.')).toBeInTheDocument()
  })
})

describe('UnknownBarcodeChooser layout', () => {
  const bodyActions = (chooser: HTMLElement) => chooser.querySelector('.unknown-barcode-dialog__body > .ui-dialog-actions')

  it("renders every step's actions row as a direct child of the fixed-height body, Back and Move included", () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    expect(bodyActions(chooser)).toContainElement(within(chooser).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(bodyActions(chooser)).toContainElement(within(chooser).getByRole('button', { name: 'Back' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    expect(bodyActions(chooser)).toContainElement(within(chooser).getByRole('button', { name: 'Move' }))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Cancel' }))
    expect(bodyActions(chooser)).toContainElement(within(chooser).getByRole('button', { name: 'Back' }))
  })
})

describe('UnknownBarcodeChooser layout', () => {
  it('sizes the first step to its content and fixes the height only for the picker', () => {
    const chooser = renderChooser()
    const body = () => chooser.querySelector('.unknown-barcode-dialog__body')
    expect(body()).not.toHaveClass('unknown-barcode-dialog__body--picking')
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(body()).toHaveClass('unknown-barcode-dialog__body--picking')
    fireEvent.click(within(chooser).getByRole('button', { name: 'Back' }))
    expect(body()).not.toHaveClass('unknown-barcode-dialog__body--picking')
  })
})
