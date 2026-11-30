import { render, screen, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { catalogue, core } from 'data-platform'
import { AlertBanner } from './AlertBanner.tsx'

function item(necessity: catalogue.Necessity, state: core.State) {
  return { necessity, state }
}

describe('AlertBanner', () => {
  it('shows nothing when no Item is soon or now', () => {
    render(<AlertBanner items={[item('essential', 'enough'), item('optional', 'running low')]} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a soon banner naming the count when the worst level is soon', () => {
    render(
      <AlertBanner
        items={[
          item('important', 'running low'),
          item('important', 'running low'),
          item('optional', 'out'),
          item('essential', 'enough'),
        ]}
      />,
    )

    const banner = screen.getByRole('alert')
    expect(banner).toHaveTextContent('2 Items to buy soon (not urgent)')
    expect(banner).toHaveClass('ui-alert-banner--advisory')
    expect(banner.querySelector('svg')).not.toBeNull()
    expect(within(banner).queryByRole('link')).toBeNull()
  })

  it('shows no banner for an optional Item at any State', () => {
    render(<AlertBanner items={[item('optional', 'enough'), item('optional', 'running low'), item('optional', 'out')]} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('leaves an optional Item out of a non-empty soon count', () => {
    render(<AlertBanner items={[item('important', 'running low'), item('optional', 'out')]} />)

    expect(screen.getByRole('alert')).toHaveTextContent('1 Item to buy soon (not urgent)')
  })

  it('shows a soon banner in the singular for one soon Item', () => {
    render(<AlertBanner items={[item('important', 'running low')]} />)

    expect(screen.getByRole('alert')).toHaveTextContent('1 Item to buy soon (not urgent)')
  })

  it('shows a now banner naming the count when any Item is now', () => {
    render(
      <AlertBanner
        items={[
          item('essential', 'out'),
          item('important', 'out'),
          item('optional', 'out'),
          item('essential', 'enough'),
        ]}
      />,
    )

    const banner = screen.getByRole('alert')
    expect(banner).toHaveTextContent('2 urgent Items')
    expect(banner).toHaveClass('ui-alert-banner--urgent')
    expect(banner.querySelector('svg')).not.toBeNull()
    expect(within(banner).queryByRole('link')).toBeNull()
  })

  it('shows a now banner in the singular for one now Item', () => {
    render(<AlertBanner items={[item('essential', 'out')]} />)

    expect(screen.getByRole('alert')).toHaveTextContent('1 urgent Item')
  })

  it('shows only the now banner when both now and soon Items exist', () => {
    render(<AlertBanner items={[item('essential', 'out'), item('important', 'running low')]} />)

    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('1 urgent Item')
  })
})
