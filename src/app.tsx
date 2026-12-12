import type { ComponentChildren } from 'preact'
import type { core } from 'data-platform'
import type { Firestore } from 'firebase/firestore'
import { WriteRejectionBanner } from './catalogue/WriteRejectionBanner.tsx'
import { CategoriesManager } from './catalogue/CategoriesManager.tsx'
import { TagsManager } from './catalogue/TagsManager.tsx'
import { AislesManager } from './catalogue/AislesManager.tsx'
import { ShopsManager } from './catalogue/ShopsManager.tsx'
import { ItemsManager } from './catalogue/ItemsManager.tsx'
import { ShoppingList } from './catalogue/ShoppingList.tsx'
import { MembersScreen } from './members/MembersScreen.tsx'
import { UpdateNotice } from 'household-ui/ui/UpdateNotice.tsx'
import { OfflineStrip } from './pwa/OfflineStrip.tsx'
import { SettingsScreen } from './settings/SettingsScreen.tsx'
import { NavBar } from './shell/NavBar.tsx'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { titleOf } from './shell/titles.ts'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import type { AddItemHandoff, ItemsFilter, Route } from './ui/route.ts'
import { navigateToItemsFilter, setItemsFilter, useAddItemHandoff, useItemsFilter, useItemIds, useRoute } from './ui/useRoute.ts'
import './app.css'
import type { AuthUser, FirebaseWebConfig } from 'data-platform/client'

export interface AppProps {
  db: Firestore
  config: FirebaseWebConfig
  /** The signed-in account, shown in Settings. */
  email: AuthUser['email']
  onResetConfig: () => void | Promise<void>
  onSignOut: () => void | Promise<void>
  /** The platform guard, shown at the top of the content column, above the offline strip. It is passed in because it lives in `root.tsx`, which imports `App`. */
  platformGuard: ComponentChildren
}

export function App({ platformGuard, db, config, email, onResetConfig, onSignOut }: AppProps) {
  const current = useRoute()
  const itemIds = useItemIds()
  const filter = useItemsFilter()
  const handoff = useAddItemHandoff()

  return (
    <>
      <NavBar />
      <div class="app-content">
        <TopAppBar title={titleOf(current)} contentWidth>
          <main>
            <UpdateNotice />
            {platformGuard}
            <OfflineStrip />
            <WriteRejectionBanner />
            <Screen route={current} itemIds={itemIds} filter={filter} handoff={handoff} db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />
          </main>
        </TopAppBar>
      </div>
      <SnackbarHost />
    </>
  )
}

/** The screen for a route. */
function Screen({
  route: current,
  itemIds,
  filter,
  handoff,
  db,
  config,
  email,
  onResetConfig,
  onSignOut,
}: { route: Route; itemIds: readonly core.ItemId[]; filter: ItemsFilter; handoff: AddItemHandoff | undefined } & Omit<AppProps, 'platformGuard'>) {
  switch (current) {
    case '/list':
      return <ShoppingList db={db} />
    case '/items':
      return <ItemsManager db={db} itemIds={itemIds} filter={filter} onFilterChange={setItemsFilter} onClearFilter={navigateToItemsFilter} handoff={handoff} />
    case '/settings':
      return <SettingsScreen db={db} config={config} email={email} onResetConfig={onResetConfig} onSignOut={onSignOut} />
    case '/settings/shops':
      return <ShopsManager db={db} />
    case '/settings/categories':
      return <CategoriesManager db={db} />
    case '/settings/tags':
      return <TagsManager db={db} />
    case '/settings/aisles':
      return <AislesManager db={db} />
    case '/settings/members':
      return <MembersScreen db={db} config={config} />
  }
}
