import { useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { core } from 'data-platform'
import { attachBarcode, findBarcodeHolders, findDeletedItemByBarcode, isLiveReference, itemsWithBarcode, restoreItem, type BarcodeHolder, type CarriedBarcode, type ItemRecord } from '../catalogue/items.ts'
import type { CategoryRecord } from '../catalogue/categories.ts'
import type { ShopRecord } from '../catalogue/shops.ts'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import type { RestoreDeletedItemOfferProps } from './RestoreDeletedItemOffer.tsx'
import type { UnknownBarcodeChooserProps } from './UnknownBarcodeChooser.tsx'

export interface ScanFlowOptions {
  db: Firestore
  /** The live Items; `undefined` until they have delivered, and a scan made meanwhile is only noted. */
  items: readonly ItemRecord[] | undefined
  categories: readonly CategoryRecord[]
  shops: readonly ShopRecord[]
  /** Whether Categories and Shops have both delivered, so a missing one means deleted, not not-yet-loaded. */
  listsLoaded: boolean
  /** Called with the message of a failed lookup, restore or attach, and with `null` when a step succeeds or a scan starts. */
  onError: (message: string | null) => void
  /** Called with the live Items a scanned Barcode sits on, which are never empty. */
  onKnown: (found: readonly ItemRecord[]) => void
  /** Called once a deleted Item has been restored as it was. */
  onRestored: (item: ItemRecord) => void
  /** Called when a deleted Item's Category or Shop is gone, so the Member must pick live ones to restore it with. */
  onRestoreNeedsEdit: (item: ItemRecord) => void
  /** Called once the scanned Barcode has been attached to `item`; `attachText` is the finished acknowledgement: "Added barcode to <Item>", or "Moved barcode to <Item>" when it came off other Items. */
  onAttached: (item: ItemRecord, attachText: string) => void
  /** Called when the Member chooses to add a new Item carrying the Barcode. */
  onNewItem: (barcode: CarriedBarcode) => void
}

export interface ScanFlow {
  /** Handles a scanned Barcode: a live Item's, a deleted Item's restore offer, or the chooser for an unknown one. */
  scan: (barcode: core.Barcode) => void
  /** Whether a scan was made before the Items arrived and they are still loading. */
  waiting: boolean
  /** Props for `RestoreDeletedItemOffer`. */
  offer: RestoreDeletedItemOfferProps
  /** Props for `UnknownBarcodeChooser`. */
  chooser: UnknownBarcodeChooserProps
}

/**
 * The scan flow Items and the Shopping list share: look the Barcode up, offer to restore a deleted Item that carries it,
 * otherwise let the Member attach it to an Item or add a new one. What happens to the result is the caller's: it is given
 * as callbacks. Failures are reported through `onError`; the one message the hook shows itself is the
 * restore-while-Categories-and-Shops-load snackbar.
 */
export function useScanFlow({ db, items, categories, shops, listsLoaded, onError, onKnown, onRestored, onRestoreNeedsEdit, onAttached, onNewItem }: ScanFlowOptions): ScanFlow {
  const [scanWaiting, setScanWaiting] = useState(false)
  /** The scanned Barcode no live Item carries, and the Items it still sits on, while the Member chooses what to do with it. */
  const [unknown, setUnknown] = useState<{ barcode: core.Barcode; holders: BarcodeHolder[] }>()
  /** The deleted Item a scanned Barcode belongs to, and that Barcode, while the Member is deciding whether to bring it back. */
  const [deletedMatch, setDeletedMatch] = useState<{ item: ItemRecord; barcode: core.Barcode }>()

  function reportFailure(err: unknown, fallback: string) {
    onError(err instanceof Error ? err.message : fallback)
  }

  async function openChooser(liveItems: readonly ItemRecord[], barcode: core.Barcode) {
    try {
      setUnknown({ barcode, holders: await findBarcodeHolders(db, liveItems, barcode) })
    } catch (err) {
      reportFailure(err, 'Could not look up the barcode')
    }
  }

  async function lookUpUnknown(liveItems: readonly ItemRecord[], barcode: core.Barcode) {
    try {
      const deleted = await findDeletedItemByBarcode(db, barcode)
      if (deleted !== undefined) return setDeletedMatch({ item: deleted, barcode })
    } catch (err) {
      return reportFailure(err, 'Could not look up the barcode')
    }
    await openChooser(liveItems, barcode)
  }

  function scan(barcode: core.Barcode) {
    if (items === undefined) {
      setScanWaiting(true)
      return
    }
    setScanWaiting(false)
    onError(null)
    const found = itemsWithBarcode(items, barcode)
    if (found.length > 0) return onKnown(found)
    void lookUpUnknown(items, barcode)
  }

  async function restore(item: ItemRecord) {
    // Until both lists have loaded, a Category or Shop cannot be told from a deleted one; the offer stays open.
    if (!listsLoaded) return showSnackbar({ text: 'Categories and Shops are still loading, try again in a moment' })
    setDeletedMatch(undefined)
    if (!isLiveReference(categories, item.categoryId) || !isLiveReference(shops, item.shopId)) return onRestoreNeedsEdit(item)
    try {
      await restoreItem(db, item, categories, shops)
    } catch (err) {
      return reportFailure(err, `Could not restore ${item.name}`)
    }
    onError(null)
    onRestored(item)
  }

  async function declineRestore() {
    if (deletedMatch === undefined) return
    const { barcode } = deletedMatch
    setDeletedMatch(undefined)
    await openChooser(items ?? [], barcode)
  }

  async function attach(item: ItemRecord, holders: readonly BarcodeHolder[]) {
    if (unknown === undefined) return
    try {
      await attachBarcode(db, item, unknown.barcode, holders)
    } catch (err) {
      return reportFailure(err, 'Could not add the barcode')
    }
    setUnknown(undefined)
    onError(null)
    onAttached(item, `${holders.length > 0 ? 'Moved' : 'Added'} barcode to ${item.name}`)
  }

  return {
    scan,
    waiting: scanWaiting && items === undefined,
    offer: { item: deletedMatch?.item, onRestore: (item) => void restore(item), onDecline: () => void declineRestore() },
    chooser: {
      barcode: unknown?.barcode,
      items: items ?? [],
      holders: unknown?.holders ?? [],
      onAttach: (item, from) => void attach(item, from),
      onNewItem: (from) => {
        if (unknown !== undefined) onNewItem({ value: unknown.barcode, movedOff: from })
        setUnknown(undefined)
      },
      onClose: () => setUnknown(undefined),
    },
  }
}
