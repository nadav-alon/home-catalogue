import { afterEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { NavBar } from './NavBar.tsx'
import { read, tokenUsage } from '../testing/css.ts'
import { resetHash } from '../testing/hash.ts'

afterEach(resetHash)

describe('NavBar', () => {
  it('offers Shopping list, Items and Settings as links inside a labelled navigation landmark', () => {
    render(<NavBar />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const links = [...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])
    expect(links).toEqual([
      ['Shopping list', '#/list'],
      ['Items', '#/items'],
      ['Settings', '#/settings'],
    ])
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

  it('does not let rail labels wrap', () => {
    const css = read('src/shell/NavBar.css')
    const start = css.indexOf('@media (min-width: 600px)')
    expect(start).toBeGreaterThanOrEqual(0)
    const rail = css.slice(start, css.indexOf('\n}', start))
    expect(rail).toMatch(/\.shell-nav__destination\s*{[^}]*white-space:\s*nowrap/)
    expect(css.slice(0, start)).not.toMatch(/white-space:\s*nowrap/)
    expect(css.slice(css.indexOf('\n}', start))).not.toMatch(/white-space:\s*nowrap/)
  })

  it('is styled only from defined tokens', () => {
    const { used, undefinedTokens } = tokenUsage('src/shell/NavBar.css')
    expect(used.length).toBeGreaterThan(0)
    expect(undefinedTokens).toEqual([])
  })
})
