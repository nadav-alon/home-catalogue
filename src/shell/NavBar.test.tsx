import { afterEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { NavBar } from './NavBar.tsx'
import { declaration, read, tokenUsage } from '../testing/css.ts'
import { resetHash } from '../testing/hash.ts'

afterEach(resetHash)

describe('NavBar', () => {
  it('offers List, Items and Settings as links inside a labelled navigation landmark', () => {
    render(<NavBar />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const links = [...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])
    expect(links).toEqual([
      ['List', '#/list'],
      ['Items', '#/items'],
      ['Settings', '#/settings'],
    ])
  })

  it('names the list link by its screen title while its visible label stays short', () => {
    render(<NavBar />)
    const link = screen.getByRole('link', { name: 'Shopping list' })
    expect(link).toHaveAttribute('aria-label', 'Shopping list')
    expect(link.textContent).toBe('List')
  })

  it('marks the destination for the current route with aria-current', () => {
    window.location.hash = '#/items'
    render(<NavBar />)
    expect(screen.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Shopping list' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Settings active on its sub-routes', () => {
    window.location.hash = '#/settings/shops'
    render(<NavBar />)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
  })

  it('navigates via the router when a destination is tapped, and follows the route', async () => {
    render(<NavBar />)
    expect(screen.getByRole('link', { name: 'Shopping list' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    expect(window.location.hash).toBe('#/settings')
    await waitFor(() => expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page'))
  })

  it('is a bottom bar below 600px and a left rail from 600px', () => {
    const css = read('src/shell/NavBar.css')
    expect(css).toMatch(/@media \(min-width: 600px\)/)
    expect(css).toMatch(/\.shell-nav\s*{[^}]*position:\s*fixed;[^}]*bottom:\s*0/)
  })

  it('sets the shell tokens the kit leaves at 0px: the bar height below 600px, the rail width from 600px', () => {
    const css = read('src/shell/NavBar.css')
    const start = css.indexOf('@media (min-width: 600px)')
    expect(css.slice(0, start)).toMatch(/:root:has\(\.shell-nav\)\s*{[^}]*--shell-bar-height:\s*calc\(var\(--shell-navigation-size\)/)
    expect(css.slice(start)).toMatch(/:root:has\(\.shell-nav\)\s*{[^}]*--shell-rail-width:\s*var\(--shell-navigation-size\)/)
  })

  const value = (property: string) => declaration('src/shell/NavBar.css', '.shell-nav__destination', property)

  it('sets destination labels in label-medium, in the bar and in the rail', () => {
    expect(value('font-size')).toBe('var(--md-sys-typescale-label-medium-size)')
    expect(value('line-height')).toBe('var(--md-sys-typescale-label-medium-line-height)')
    expect(value('font-weight')).toBe('var(--md-sys-typescale-label-medium-weight)')
  })

  it('lets a long rail label wrap onto a centred second line instead of overflowing', () => {
    expect(read('src/shell/NavBar.css')).not.toMatch(/white-space:\s*nowrap/)
    expect(value('text-align')).toBe('center')
    expect(value('overflow')).toBeUndefined()
    expect(value('text-overflow')).toBeUndefined()
  })

  it('is styled only from defined tokens', () => {
    const { used, undefinedTokens } = tokenUsage('src/shell/NavBar.css')
    expect(used.length).toBeGreaterThan(0)
    expect(undefinedTokens).toEqual([])
  })
})
