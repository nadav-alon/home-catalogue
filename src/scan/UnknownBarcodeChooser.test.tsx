import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { core } from 'data-platform'
import { UnknownBarcodeChooser } from './UnknownBarcodeChooser.tsx'
import { bandages } from '../catalogue/testFixtures.ts'
import type { BarcodeHolder } from '../catalogue/items.ts'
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

function renderChooser(holders: BarcodeHolder[] = []) {
  render(<UnknownBarcodeChooser barcode={barcode} items={[bandages]} holders={holders} onAttach={vi.fn()} onNewItem={vi.fn()} onClose={vi.fn()} />)
  return screen.getByRole('dialog')
}

describe('UnknownBarcodeChooser focus', () => {
  it('puts focus on the Find an Item field when the picker opens', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('searchbox', { name: 'Find an Item' }))
  })
})

describe('UnknownBarcodeChooser focus on Cancel of Move barcode', () => {
  it('returns focus to the Find an Item field when the Move barcode step is cancelled', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByText('Bandages'))
    expect(screen.getByRole('dialog', { name: 'Move barcode?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Find an Item' }))
  })
})

describe('UnknownBarcodeChooser focus on Back', () => {
  it('puts focus on Add to existing Item when Back leaves the picker', () => {
    const chooser = renderChooser()
    fireEvent.click(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
    fireEvent.click(within(chooser).getByRole('button', { name: 'Back' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
  })
})

describe('UnknownBarcodeChooser first step focus', () => {
  it('leaves focus on the dialog, not the body, when Move barcode from New Item is cancelled', () => {
    const chooser = renderChooser([{ id: core.itemId('other'), name: 'Other' }])
    fireEvent.click(within(chooser).getByRole('button', { name: 'New Item' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(within(chooser).getByRole('button', { name: 'Add to existing Item' }))
  })
})
