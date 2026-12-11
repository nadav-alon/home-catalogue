import { fireEvent, render, screen } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import { declaration, read, tokenUsage } from '../testing/css.ts'
import { PlatformBanner } from './PlatformBanner.tsx'

describe('PlatformBanner', () => {
  it('shows nothing while the check has not resolved yet', () => {
    render(<PlatformBanner check={null} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows nothing when the platform is ok', () => {
    render(<PlatformBanner check="ok" />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a banner linking the household setup doc when outdated', () => {
    render(<PlatformBanner check="outdated" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Ask whoever set up this Household to update it')
    expect(screen.getByRole('link', { name: 'household setup guide' })).toHaveAttribute(
      'href',
      'https://github.com/nadav-alon/data-platform/blob/main/docs/household-setup.md',
    )
  })

  it('opens the household setup guide in a new tab', () => {
    render(<PlatformBanner check="outdated" />)

    const link = screen.getByRole('link', { name: 'household setup guide' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('tells the user to reload when the app is outdated', () => {
    render(<PlatformBanner check="appOutdated" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Reload')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('reloads the page when the Reload button is pressed', () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    try {
      render(<PlatformBanner check="appOutdated" />)

      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))

      expect(reload).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has no Reload button when the deploy is behind', () => {
    render(<PlatformBanner check="outdated" />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows the same banner when missing', () => {
    render(<PlatformBanner check="missing" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Ask whoever set up this Household to update it')
  })
})

describe('PlatformBanner styling', () => {
  it('is a compact strip in the content column, not in error colouring, styled only from defined tokens', () => {
    render(<PlatformBanner check="outdated" />)

    expect(screen.getByRole('alert')).toHaveClass('platform-banner')
    const css = read('src/platform/PlatformBanner.css')
    expect(css).not.toMatch(/margin:[^;]*auto/)
    expect(css).not.toMatch(/width:/)
    expect(css).not.toMatch(/color-(on-)?error/)
    const { used, undefinedTokens } = tokenUsage('src/platform/PlatformBanner.css')
    expect(used.length).toBeGreaterThan(0)
    expect(undefinedTokens).toEqual([])
  })

  it('sets its text in body-medium', () => {
    const typography = [
      ['font-size', 'size'],
      ['line-height', 'line-height'],
      ['font-weight', 'weight'],
      ['letter-spacing', 'tracking'],
    ]
    for (const [property, token] of typography) {
      expect(declaration('src/platform/PlatformBanner.css', '.platform-banner p', property)).toBe(
        `var(--md-sys-typescale-body-medium-${token})`,
      )
    }
  })
})
