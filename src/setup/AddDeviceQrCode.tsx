import { useId, useState } from 'preact/hooks'
import { DeviceTransferQrCode } from '../firebase/DeviceTransferQrCode.tsx'
import type { FirebaseWebConfig } from 'data-platform/client'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import './AddDeviceQrCode.css'

export interface AddDeviceQrCodeProps {
  config: FirebaseWebConfig
}

/**
 * A Settings list row that toggles a QR code carrying this device's stored Firebase config, for a new device to scan.
 * Render inside a `<ul>`: the QR code, once shown, is a further list item under the row.
 */
export function AddDeviceQrCode({ config }: AddDeviceQrCodeProps) {
  const [shown, setShown] = useState(false)
  const qrId = useId()

  return (
    <>
      <ListRow
        headline="Add a device"
        supporting={shown ? 'Hide QR code' : 'Show QR code'}
        onActivate={() => setShown(!shown)}
        aria-expanded={shown}
        aria-controls={shown ? qrId : undefined}
      />
      {shown && (
        <li id={qrId} class="add-device-qr-code__qr">
          <DeviceTransferQrCode config={config} label="Scan with the new device's camera to set it up" />
        </li>
      )}
    </>
  )
}
