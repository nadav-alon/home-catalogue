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
