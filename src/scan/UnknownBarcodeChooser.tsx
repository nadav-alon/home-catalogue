import { useEffect, useRef, useState } from 'preact/hooks'
import type { core } from 'data-platform'
import { describeHolder, matchesName, noItemsMatchSentence, type BarcodeHolder, type ItemRecord } from '../catalogue/items.ts'
import { Button } from 'household-ui/ui/Button.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SearchBar } from 'household-ui/ui/SearchBar.tsx'
import './UnknownBarcodeChooser.css'

export interface UnknownBarcodeChooserProps {
  /** The scanned Barcode no Item carries; the chooser is closed while there is none. */
  barcode: core.Barcode | undefined
  /** The Items the Barcode can be attached to. */
  items: readonly ItemRecord[]
  /** The Items, live or deleted, the Barcode still sits on; moving it off them is confirmed first. Empty when none. */
  holders: readonly BarcodeHolder[]
  /** Called with the Item the Member picked to carry the Barcode, and the Items it is to be moved off. */
  onAttach: (item: ItemRecord, from: readonly BarcodeHolder[]) => void
  /** Called when the Member chooses to add a new Item carrying the Barcode, with the Items it is to be moved off. */
  onNewItem: (from: readonly BarcodeHolder[]) => void
  onClose: () => void
}

/** What to do with a scanned Barcode no Item carries yet. */
export function UnknownBarcodeChooser({ barcode, items, holders, onAttach, onNewItem, onClose }: UnknownBarcodeChooserProps) {
  const [moving, setMoving] = useState<Moving>()
  useEffect(() => {
    if (barcode === undefined) setMoving(undefined)
  }, [barcode])
  const title = moving === undefined ? 'Unknown barcode' : 'Move barcode?'
  return (
    <Dialog open={barcode !== undefined} title={title} class="unknown-barcode-dialog" onClose={onClose}>
      {(close) =>
        barcode !== undefined && (
          <UnknownBarcodeChoice barcode={barcode} items={items} holders={holders} moving={moving} setMoving={setMoving} onAttach={onAttach} onNewItem={onNewItem} onCancel={close} />
        )
      }
    </Dialog>
  )
}

/** A pending move: the Item the Barcode goes to (none for a new Item) and the Items it comes off. */
interface Moving {
  item: ItemRecord | undefined
  from: readonly BarcodeHolder[]
}

const nameList = new Intl.ListFormat('en', { type: 'conjunction' })

/**
 * Step one's sentence: that no Item carries `barcode`, and, when it still sits on Items, which.
 * Every holder is deleted: a live holder would have matched the scan, so the chooser would not have opened.
 */
function unknownBarcodeSentence(barcode: core.Barcode, holders: readonly BarcodeHolder[]): string {
  if (holders.length === 0) return `No Item carries ${barcode}.`
  return `No Item carries ${barcode} now. It was on ${nameList.format(holders.map((holder) => holder.name))}, which ${holders.length === 1 ? 'is' : 'are'} deleted.`
}

function UnknownBarcodeChoice({
  barcode,
  items,
  holders,
  moving,
  setMoving,
  onAttach,
  onNewItem,
  onCancel,
}: Omit<UnknownBarcodeChooserProps, 'onClose'> & {
  barcode: core.Barcode
  moving: Moving | undefined
  setMoving: (moving: Moving | undefined) => void
  /** Dismisses the chooser from its first step. */
  onCancel: () => void
}) {
  const [picking, setPicking] = useState(false)
  const [search, setSearch] = useState('')
  const stepRef = useRef<HTMLDivElement>(null)
  const pastFirstRender = useRef(false)
  // Swapping steps unmounts the focused control, which drops focus to <body>; each step marks its own control
  // `data-focus-target` (the kit's Button and SearchBar do not forward refs), and the first step keeps the dialog's default focus on mount.
  useEffect(() => {
    if (pastFirstRender.current) stepRef.current?.querySelector<HTMLElement>('[data-focus-target]')?.focus()
    pastFirstRender.current = true
  }, [picking, moving])
  const matches = items.filter((item) => matchesName(item, search))
  const pickerStep = picking && moving === undefined
  const bodyClass = pickerStep ? 'unknown-barcode-dialog__body unknown-barcode-dialog__body--picking' : 'unknown-barcode-dialog__body'
  return (
    <div class={bodyClass} ref={stepRef}>
      {moving !== undefined ? (
        <>
        <p class="unknown-barcode-dialog__moving">
          {barcode} is on {moving.from.map((holder) => describeHolder(items, holder)).join(', ')}. Move it to{' '}
          {moving.item?.name ?? 'a new Item'}?
        </p>
        <DialogActions>
          <Button variant="text" data-focus-target onClick={() => setMoving(undefined)}>
            Cancel
          </Button>
          <Button onClick={() => (moving.item === undefined ? onNewItem(moving.from) : onAttach(moving.item, moving.from))}>Move</Button>
        </DialogActions>
        </>
      ) : (
        <>
      <p>{unknownBarcodeSentence(barcode, holders)}</p>
      {!picking ? (
        <>
          <div class="unknown-barcode-dialog__choices">
            <Button variant="tonal" data-focus-target onClick={() => setPicking(true)}>Add to existing Item</Button>
            <Button variant="tonal" onClick={() => (holders.length === 0 ? onNewItem([]) : setMoving({ item: undefined, from: holders }))}>
              New Item
            </Button>
          </div>
          <DialogActions>
            <Button variant="text" onClick={onCancel}>
              Cancel
            </Button>
          </DialogActions>
        </>
      ) : (
        <>
          <div class="unknown-barcode-dialog__search">
            <SearchBar data-focus-target label="Find an Item" value={search} onChange={setSearch} />
          </div>
          {matches.length === 0 && search.trim() !== '' && <p role="status">{noItemsMatchSentence(search)}</p>}
          <ul class="unknown-barcode-dialog__list">
            {matches.map((item) => (
                <ListRow key={item.id} headline={item.name} supporting={item.brandNote} onActivate={() => {
                    const from = holders.filter((holder) => holder.id !== item.id)
                    if (from.length === 0) onAttach(item, from)
                    else setMoving({ item, from })
                  }} />
              ))}
          </ul>
          <DialogActions>
            <Button
              variant="text"
              onClick={() => {
                setSearch('')
                setPicking(false)
              }}
            >
              Back
            </Button>
          </DialogActions>
        </>
      )}
        </>
      )}
    </div>
  )
}
