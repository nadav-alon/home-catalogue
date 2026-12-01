import type { core } from 'data-platform'
import type { IconSymbol } from 'household-ui/ui/Icon.tsx'
import CheckCircleIcon from '~icons/material-symbols/check-circle'
import TrendingDownIcon from '~icons/material-symbols/trending-down'
import BlockIcon from '~icons/material-symbols/block'

/** One icon per State, shared so a State shows the same icon wherever it appears. */
export const STATE_ICONS: Record<core.State, IconSymbol> = {
  enough: CheckCircleIcon,
  'running low': TrendingDownIcon,
  out: BlockIcon,
}
