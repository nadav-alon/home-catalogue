import { AddDeviceQrCode } from '../setup/AddDeviceQrCode.tsx'
import type { Firestore } from 'firebase/firestore'
import type { AuthUser, FirebaseWebConfig } from 'data-platform/client'
import { RecipeIngredientShopPicker } from './RecipeIngredientShopPicker.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { hashOf, route, type Route } from '../ui/route.ts'
import { navigate } from '../ui/useRoute.ts'
import { ResetConfigButton } from '../setup/ResetConfigButton.tsx'
import { titleOf } from '../shell/titles.ts'
import ChevronRightIcon from '~icons/material-symbols/chevron-right'
import './SettingsScreen.css'

const SHOPS = route('/settings/shops')
const CATEGORIES = route('/settings/categories')
const TAGS = route('/settings/tags')
const AISLES = route('/settings/aisles')
const MEMBERS = route('/settings/members')

export interface SettingsScreenProps {
  db: Firestore
  config: FirebaseWebConfig
  /** The signed-in account. */
  email: AuthUser['email']
  /** Forgets the stored Firebase configuration; called once the user has confirmed. */
  onResetConfig: () => void | Promise<void>
  onSignOut: () => void | Promise<void>
}

/**
 * The Settings screen: a list of rows, each opening a sub-page, editing a Household-wide setting inline,
 * or running a device-level action.
 */
export function SettingsScreen({ db, config, email, onResetConfig, onSignOut }: SettingsScreenProps) {
  return (
    <ul>
      <NavigationRow to={SHOPS} />
      <NavigationRow to={CATEGORIES} />
      <NavigationRow to={TAGS} />
      <NavigationRow to={AISLES} />
      <NavigationRow to={MEMBERS} />
      <li class="settings-screen__shop-picker">
        <RecipeIngredientShopPicker db={db} />
      </li>
      <li>
        <AddDeviceQrCode config={config} />
      </li>
      <ListRow
        headline="Reset Firebase configuration"
        trailing={<ResetConfigButton onResetConfig={onResetConfig} />}
      />
      <ListRow
        headline="Sign out"
        supporting={`Signed in as ${email}`}
        trailing={
          <Button variant="text" onClick={() => void onSignOut()}>
            Sign out
          </Button>
        }
      />
    </ul>
  )
}

function NavigationRow({ to }: { to: Route }) {
  return (
    <ListRow
      headline={titleOf(to)}
      href={hashOf(to)}
      onFollow={() => navigate(to)}
      trailing={<Icon symbol={ChevronRightIcon} size="1.5rem" />}
    />
  )
}
