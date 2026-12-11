import { act, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { declaration, tokenUsage } from '../testing/css.ts'
import { OfflineStrip } from './OfflineStrip.tsx'

function setOnLine(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

afterEach(() => vi.restoreAllMocks())

describe('OfflineStrip', () => {
  it('keeps an empty status region mounted while online', () => {
    setOnLine(true)
    render(<OfflineStrip />)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows the strip on first render when the app starts offline', () => {
    setOnLine(false)
    render(<OfflineStrip />)

    const strip = screen.getByRole('status')
    expect(strip).toHaveTextContent('Offline. Changes will sync when you reconnect.')
    expect(strip.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('fills the same region on offline and empties it on online', () => {
    setOnLine(true)
    render(<OfflineStrip />)
    const strip = screen.getByRole('status')

    act(() => {
      setOnLine(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toBe(strip)
    expect(strip).toHaveTextContent('Offline.')

    act(() => {
      setOnLine(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.getByRole('status')).toBe(strip)
    expect(strip).toBeEmptyDOMElement()
  })

  describe('stylesheet', () => {
    const sheet = 'src/pwa/OfflineStrip.css'

    it('sits on surface-container-high in on-surface-variant, clear of what follows', () => {
      expect(declaration(sheet, '.offline-strip', 'background')).toBe('var(--md-sys-color-surface-container-high)')
      expect(declaration(sheet, '.offline-strip', 'color')).toBe('var(--md-sys-color-on-surface-variant)')
      expect(declaration(sheet, '.offline-strip', 'margin-block-end')).toBe('var(--md-sys-spacing-3)')
    })

    it('sets its text in body-medium, as the kit alert banner does', () => {
      const typography = {
        'font-size': 'size',
        'line-height': 'line-height',
        'font-weight': 'weight',
        'letter-spacing': 'tracking',
      }
      for (const [property, token] of Object.entries(typography)) {
        expect(declaration(sheet, '.offline-strip p', property)).toBe(`var(--md-sys-typescale-body-medium-${token})`)
      }
    })

    it('takes no space while empty', () => {
      expect(declaration(sheet, '.offline-strip:empty', 'padding')).toBe('0')
      expect(declaration(sheet, '.offline-strip:empty', 'margin')).toBe('0')
    })

    it('is styled only from defined tokens', () => {
      const { used, undefinedTokens } = tokenUsage(sheet)

      expect(used.length).toBeGreaterThan(0)
      expect(undefinedTokens).toEqual([])
    })
  })
})
