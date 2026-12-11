import { useEffect, useState } from 'preact/hooks'
import { AlertBanner as KitAlertBanner } from 'household-ui/ui/AlertBanner.tsx'
import './WriteRejectionBanner.css'
import { dismissWriteRejection, watchWriteRejections, type WriteRejection } from './writeRejections.ts'

/** One dismissible notice per queued catalogue write the server rejected on sync. */
export function WriteRejectionBanner() {
  const [rejections, setRejections] = useState<WriteRejection[]>([])

  useEffect(() => watchWriteRejections(setRejections), [])

  return (
    <>
      {rejections.map(({ id, message }) => (
        <div key={id} class="write-rejection-banner">
          <KitAlertBanner
            tone="urgent"
            message={message}
            action={{ label: 'Dismiss', onAction: () => dismissWriteRejection(id) }}
          />
        </div>
      ))}
    </>
  )
}
