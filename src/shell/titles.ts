import type { Route } from '../ui/route.ts'

const TITLES: Record<Route, string> = {
  '/list': 'Shopping list',
  '/items': 'Items',
  '/settings': 'Settings',
  '/settings/shops': 'Shops',
  '/settings/categories': 'Categories',
  '/settings/tags': 'Tags',
  '/settings/aisles': 'Aisles',
  '/settings/members': 'Members',
}

/** The name of a route: the top app bar's title on it, and, where it is a destination, the NavBar's full name for it. */
export function titleOf(value: Route): string {
  return TITLES[value]
}
