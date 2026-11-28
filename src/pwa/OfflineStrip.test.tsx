import { act, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OfflineStrip } from './OfflineStrip.tsx'

function setOnLine(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

afterEach(() => vi.restoreAllMocks())

describe('OfflineStrip', () => {
  it('shows nothing while online', () => {
    setOnLine(true)
    render(<OfflineStrip />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the strip on first render when the app starts offline', () => {
    setOnLine(false)
    render(<OfflineStrip />)

    const strip = screen.getByRole('status')
    expect(strip).toHaveTextContent('Offline. Changes will sync when you reconnect.')
    expect(strip.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows on offline and hides on online', () => {
    setOnLine(true)
    render(<OfflineStrip />)

    act(() => {
      setOnLine(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toBeInTheDocument()

    act(() => {
      setOnLine(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
