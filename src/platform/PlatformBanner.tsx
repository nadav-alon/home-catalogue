import type { core } from 'data-platform'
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
          <button type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )
    case 'outdated':
    case 'missing':
      return (
        <div role="alert" class="platform-banner">
          <p>
            You need to update your platform deploy. Follow the{' '}
            <a href={HOUSEHOLD_SETUP_DOC_URL}>household setup guide</a>.
          </p>
        </div>
      )
  }
}
