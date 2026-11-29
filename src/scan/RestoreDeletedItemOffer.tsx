import type { ItemRecord } from '../catalogue/items.ts'
import { Button } from 'household-ui/ui/Button.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'

export interface RestoreDeletedItemOfferProps {
  /** The soft-deleted Item the scanned Barcode belongs to; the offer is closed while there is none. */
  item: ItemRecord | undefined
  /** Called when the Member chooses to bring the Item back. */
  onRestore: (item: ItemRecord) => void
  /** Called when the Member declines, or dismisses the offer. */
  onDecline: () => void
}

/** Offers to bring back the deleted Item a scanned Barcode belongs to, rather than treating the Barcode as unknown. */
export function RestoreDeletedItemOffer({ item, onRestore, onDecline }: RestoreDeletedItemOfferProps) {
  return (
    <Dialog open={item !== undefined} title={item === undefined ? 'Restore deleted Item' : `Restore ${item.name}?`} onClose={onDecline}>
      {item !== undefined && (
        <>
          <p>{item.name} was deleted. Restore it with its barcode?</p>
          <DialogActions>
            <Button variant="text" onClick={onDecline}>
              Not now
            </Button>
            <Button onClick={() => onRestore(item)}>Restore</Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  )
}
