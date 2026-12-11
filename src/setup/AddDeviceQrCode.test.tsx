import { fireEvent, render, screen } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { AddDeviceQrCode } from './AddDeviceQrCode.tsx'
import { declaration, tokenUsage } from '../testing/css.ts'
import { firebaseWebConfig } from 'data-platform/client'

const config = firebaseWebConfig({
  apiKey: 'AIzaSyDOCAbC123dEf456GhI789jKl012-MnO',
  authDomain: 'household.firebaseapp.com',
  projectId: 'household',
  storageBucket: 'household.appspot.com',
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abcdef',
})

describe('AddDeviceQrCode', () => {
  const renderRow = () => render(<ul><AddDeviceQrCode config={config} /></ul>)

  it('is a row whose whole text is the toggle, with the QR code hidden until used', () => {
    renderRow()

    const row = screen.getByRole('button', { name: /Add a device/ })
    expect(row).toHaveClass('ui-list-row__activate')
    expect(row).toHaveTextContent('Show QR code')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows a QR code once the row is used', async () => {
    renderRow()

    fireEvent.click(screen.getByRole('button', { name: /Add a device/ }))

    const qrCode = await screen.findByRole('img')
    expect(qrCode.innerHTML).toContain('<svg')
  })

  it('offers Hide QR code once shown, and hides the code again', async () => {
    renderRow()

    fireEvent.click(screen.getByRole('button', { name: /Show QR code/ }))
    await screen.findByRole('img')
    expect(screen.queryByRole('button', { name: /Show QR code/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Hide QR code/ }))

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Show QR code/ })).toBeInTheDocument()
  })

  it('puts 16dp above and below the QR block once shown', async () => {
    const { container } = renderRow()

    fireEvent.click(screen.getByRole('button', { name: /Show QR code/ }))
    await screen.findByRole('img')

    expect(container.querySelector('ul > li.add-device-qr-code__qr > .device-transfer-qr-code')).not.toBeNull()
    expect(declaration('src/setup/AddDeviceQrCode.css', '.add-device-qr-code__qr', 'margin-block')).toBe('var(--md-sys-spacing-4)')
    expect(tokenUsage('src/setup/AddDeviceQrCode.css').undefinedTokens).toEqual([])
  })

  it('keeps 8dp between the heading and the button', () => {
    expect(declaration('src/setup/AddDeviceQrCode.css', '.add-device-qr-code > .ui-section-heading', 'margin-block-end')).toBe('var(--md-sys-spacing-2)')
  })
})
