import { catalogue, core } from 'data-platform'
import type { AlertBannerProps as KitAlertBannerProps } from 'household-ui/ui/AlertBanner.tsx'
import { AlertBanner as KitAlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import { alertLevel, type AlertLevel } from './alerts.ts'

export interface AlertBannerItem {
  necessity: catalogue.Necessity
  state: core.State
}

export interface AlertBannerProps {
  items: readonly AlertBannerItem[]
}

function itemNoun(count: number): string {
  return `Item${count === 1 ? '' : 's'}`
}

const BANNERS: Record<
  Exclude<AlertLevel, 'none'>,
  { tone: NonNullable<KitAlertBannerProps['tone']>; text: (count: number) => string }
> = {
  now: { tone: 'urgent', text: (count) => `${count} urgent ${itemNoun(count)}` },
  soon: { tone: 'advisory', text: (count) => `${count} ${itemNoun(count)} to buy soon (not urgent)` },
}

/**
 * Names only the count of Items at this Alert level, not the Shopping list's count — the Shopping
 * list is every Item at `running low` or `out`, whatever its Alert level, so the two counts can
 * differ.
 */
function banner(level: Exclude<AlertLevel, 'none'>, count: number) {
  const { tone, text } = BANNERS[level]
  return <KitAlertBanner tone={tone} message={text(count)} />
}

/**
 * Urgent-styled for any `now` Item, else advisory-styled for any `soon`, else nothing. Never both
 * at once.
 */
export function AlertBanner({ items }: AlertBannerProps) {
  const levels = items.map((item) => alertLevel(item.necessity, item.state))

  const nowCount = levels.filter((level) => level === 'now').length
  if (nowCount > 0) return banner('now', nowCount)

  const soonCount = levels.filter((level) => level === 'soon').length
  if (soonCount > 0) return banner('soon', soonCount)

  return null
}
