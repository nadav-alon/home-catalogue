import { useEffect, useState } from 'preact/hooks'
import QRCode from 'qrcode'
import { householdTransferUrl } from './householdTransferUrl.ts'
import type { FirebaseWebConfig } from 'data-platform/client'
import './DeviceTransferQrCode.css'

/** The blank border, in modules, a QR code needs around it to scan. */
const QUIET_ZONE_MODULES = 4

export interface DeviceTransferQrCodeProps {
  config: FirebaseWebConfig
  /** What the QR code is described as to assistive technology. */
  label: string
  /** The id of an element that describes the QR code further, for assistive technology. */
  describedBy?: string
  /**
   * Called each time a QR code finishes generating, or fails to, so a caller can bring the result into view at its final size.
   * The callback from the render that settled is the one called; it is not re-run when a later render passes a new one.
   */
  onSettled?: () => void
}

/** The device-transfer link for `config` as a QR code, for another device to scan; renders nothing until it is generated. */
export function DeviceTransferQrCode({ config, label, describedBy, onSettled }: DeviceTransferQrCodeProps) {
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setSvg(null)
    setFailed(false)
    QRCode.toString(householdTransferUrl(config), { type: 'svg', margin: QUIET_ZONE_MODULES }).then(
      (result) => !cancelled && setSvg(result),
      () => !cancelled && setFailed(true),
    )
    return () => {
      cancelled = true
    }
  }, [config])

  useEffect(() => {
    if (svg !== null || failed) onSettled?.()
  }, [svg, failed])

  if (failed) return <p role="alert">Could not generate the QR code.</p>
  if (svg === null) return null
  return <div className="device-transfer-qr-code" role="img" aria-label={label} aria-describedby={describedBy} dangerouslySetInnerHTML={{ __html: svg }} />
}
