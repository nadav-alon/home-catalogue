import type { core } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { reloadToUpdate } from 'household-ui/ui/updates.ts'
import { HOUSEHOLD_SETUP_DOC_URL } from '../links.ts'
import './PlatformBanner.css'

export interface PlatformBannerProps {
  /** `null` while the check hasn't resolved yet. */
  check: core.PlatformCheck | null
}

/** Nothing for `ok` (or while unresolved); a blocking banner for `outdated` or `missing` (the deploy is behind) and for `appOutdated` (this app is behind the deploy). */
export function PlatformBanner({ check }: PlatformBannerProps) {
  switch (check) {
    case null:
    case 'ok':
      return null
    case 'appOutdated':
      return (
        <div role="alert" class="platform-banner">
          <p>This app is out of date for your household's platform. Reload to get the latest version.</p>
          <Button variant="tonal" onClick={reloadToUpdate}>
            Reload
          </Button>
        </div>
      )
    case 'outdated':
    case 'missing':
      return (
        <div role="alert" class="platform-banner">
          <p>
            Ask whoever set up this Household to update it. They can follow the{' '}
            <a href={HOUSEHOLD_SETUP_DOC_URL} target="_blank" rel="noopener noreferrer">household setup guide</a>.
          </p>
        </div>
      )
  }
}
