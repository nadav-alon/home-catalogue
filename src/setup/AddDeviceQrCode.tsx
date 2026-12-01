import { useState } from 'preact/hooks'
import { DeviceTransferQrCode } from '../firebase/DeviceTransferQrCode.tsx'
import type { FirebaseWebConfig } from 'data-platform/client'
import { Button } from 'household-ui/ui/Button.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import './AddDeviceQrCode.css'

export interface AddDeviceQrCodeProps {
  config: FirebaseWebConfig
}

/** Lets a signed-in device show a QR code that carries its stored Firebase config, for a new device to scan. */
export function AddDeviceQrCode({ config }: AddDeviceQrCodeProps) {
  const [shown, setShown] = useState(false)

  return (
    <section class="add-device-qr-code">
      <SectionHeading level={2}>Add a device</SectionHeading>
      <Button variant="tonal" onClick={() => setShown(true)}>Show QR code</Button>
      {shown && (
        <div class="add-device-qr-code__qr">
          <DeviceTransferQrCode config={config} label="Scan with the new device's camera to set it up" />
        </div>
      )}
    </section>
  )
}
