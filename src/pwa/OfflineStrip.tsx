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
    const readOnline = () => setOnline(navigator.onLine)
    readOnline()
    window.addEventListener('online', readOnline)
    window.addEventListener('offline', readOnline)
    return () => {
      window.removeEventListener('online', readOnline)
      window.removeEventListener('offline', readOnline)
    }
  }, [])

  // The live region stays mounted so assistive tech, which only announces changes inside a region
  // it already knows, speaks the text when it appears.
  return (
    <div role="status" class="offline-strip">
      {online ? null : (
        <>
          <Icon symbol={CloudOffIcon} size="1.5rem" />
          <p>Offline. Changes will sync when you reconnect.</p>
        </>
      )}
    </div>
  )
}
