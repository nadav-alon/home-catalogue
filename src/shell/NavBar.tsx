import { Icon, type IconSymbol } from 'household-ui/ui/Icon.tsx'
import { hashOf, route, type Route } from '../ui/route.ts'
import { navigate, useRoute } from '../ui/useRoute.ts'
import { titleOf } from './titles.ts'
import ListIcon from '~icons/material-symbols/checklist'
import ItemsIcon from '~icons/material-symbols/inventory-2-outline'
import SettingsIcon from '~icons/material-symbols/settings-outline'
import './NavBar.css'

interface Destination {
  route: Route
  /** The visible label, short enough for the 80dp rail to set on one line; the link's accessible name is the route's title. */
  label: string
  symbol: IconSymbol
}

const DESTINATIONS: readonly Destination[] = [
  { route: route('/list'), label: 'List', symbol: ListIcon },
  { route: route('/items'), label: titleOf(route('/items')), symbol: ItemsIcon },
  { route: route('/settings'), label: titleOf(route('/settings')), symbol: SettingsIcon },
]

/** The app's top-level destinations: a bottom bar below 600px, a left rail from 600px. */
export function NavBar() {
  const current = useRoute()
  return (
    <nav class="shell-nav" aria-label="Main">
      {DESTINATIONS.map((destination) => {
        const active = current === destination.route || current.startsWith(`${destination.route}/`)
        return (
          <a
            key={destination.route}
            class="shell-nav__destination"
            href={hashOf(destination.route)}
            onClick={(event) => {
              event.preventDefault()
              navigate(destination.route)
            }}
            aria-label={titleOf(destination.route)}
            aria-current={active ? 'page' : undefined}
          >
            <span class="shell-nav__pill">
              <Icon symbol={destination.symbol} size="1.5rem" />
            </span>
            {destination.label}
          </a>
        )
      })}
    </nav>
  )
}
