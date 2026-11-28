import { useEffect, useState } from 'preact/hooks'
import { Icon } from 'household-ui/ui/Icon.tsx'
import CloudOffIcon from '~icons/material-symbols/cloud-off-outline'
import './OfflineStrip.css'

/**
 * Says so while the device is offline, so a change that appears at once is known to be waiting to
 * sync. Reads `navigator.onLine` and follows the `online` / `offline` events.
 */
export function OfflineStrip() {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine)
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  if (online) return null

  return (
    <div role="status" class="offline-strip">
      <Icon symbol={CloudOffIcon} size="1.25rem" />
      <p>Offline. Changes will sync when you reconnect.</p>
    </div>
  )
}
