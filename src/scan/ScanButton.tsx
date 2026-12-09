import { IconButton } from 'household-ui/ui/IconButton.tsx'
import ScanIcon from '~icons/material-symbols/barcode-scanner'

export interface ScanButtonProps {
  onClick: () => void
}

/** The icon that opens the scan entry; present on every browser, since a Barcode can be typed where none can be scanned. */
export function ScanButton({ onClick }: ScanButtonProps) {
  return <IconButton symbol={ScanIcon} label="Scan barcode" onClick={onClick} />
}
