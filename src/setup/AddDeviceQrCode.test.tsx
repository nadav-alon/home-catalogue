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
  it('offers an action to show the QR code, hidden until then', () => {
    render(<AddDeviceQrCode config={config} />)

    expect(screen.getByRole('heading', { name: 'Add a device' })).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('sets the heading through SectionHeading', () => {
    render(<AddDeviceQrCode config={config} />)

    expect(screen.getByRole('heading', { name: 'Add a device', level: 2 })).toHaveClass('ui-section-heading')
  })

  it('renders the action with the Button component', () => {
    render(<AddDeviceQrCode config={config} />)

    expect(screen.getByRole('button', { name: 'Show QR code' })).toHaveClass('ui-button', 'ui-button--tonal')
  })

  it('shows a QR code once the action is used', async () => {
    render(<AddDeviceQrCode config={config} />)

    fireEvent.click(screen.getByRole('button', { name: 'Show QR code' }))

    const qrCode = await screen.findByRole('img')
    expect(qrCode.innerHTML).toContain('<svg')
  })

  it('puts 16dp below the section, and 16dp above and below the QR block once shown', async () => {
    const { container } = render(<AddDeviceQrCode config={config} />)

    fireEvent.click(screen.getByRole('button', { name: 'Show QR code' }))
    await screen.findByRole('img')

    expect(container.querySelector('section')).toHaveClass('add-device-qr-code')
    expect(container.querySelector('.add-device-qr-code > .add-device-qr-code__qr > .device-transfer-qr-code')).not.toBeNull()
    expect(declaration('src/setup/AddDeviceQrCode.css', '.add-device-qr-code', 'margin-block-end')).toBe('var(--md-sys-spacing-4)')
    expect(declaration('src/setup/AddDeviceQrCode.css', '.add-device-qr-code__qr', 'margin-block')).toBe('var(--md-sys-spacing-4)')
    expect(tokenUsage('src/setup/AddDeviceQrCode.css').undefinedTokens).toEqual([])
  })

  it('keeps 8dp between the heading and the button', () => {
    expect(declaration('src/setup/AddDeviceQrCode.css', '.add-device-qr-code > .ui-section-heading', 'margin-block-end')).toBe('var(--md-sys-spacing-2)')
  })
})
