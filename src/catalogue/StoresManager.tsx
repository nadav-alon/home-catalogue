import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { Firestore } from 'firebase/firestore'
import { catalogue } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DIALOG_FORM_CLASS, DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import AddIcon from '~icons/material-symbols/add'
import ArrowDownwardIcon from '~icons/material-symbols/arrow-downward'
import ArrowUpwardIcon from '~icons/material-symbols/arrow-upward'
import DragIndicatorIcon from '~icons/material-symbols/drag-indicator'
import { watchAisles, type AisleRecord } from './aisles.ts'
import { aisleRows, arrangeAisles, createStore, moveAisle, placeAisle, renameStore, restoreStore, setAisleOrder, softDeleteStore, unplaceAisle, type ArrangedAisles, type StoreRecord } from './stores.ts'
import type { ShopRecord } from './shops.ts'
import './StoresManager.css'

type MoveDirection = 'up' | 'down'
const opposite = (direction: MoveDirection): MoveDirection => (direction === 'up' ? 'down' : 'up')

export const BLANK_STORE_NAME_MESSAGE = 'A Store needs a name.'

interface StoreDialogProps {
  db: Firestore
  shopId: catalogue.ShopId
  /** The Store being edited; undefined when adding a new one under `shopId`. */
  store?: StoreRecord
  onClose: () => void
}

/** Owns its draft name and error, so each opening starts from the Store's name at that moment; mount it only while open. */
function StoreDialog({ db, shopId, store, onClose }: StoreDialogProps) {
  const [name, setName] = useState(store?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length === 0) return setError(BLANK_STORE_NAME_MESSAGE)
    try {
      if (store === undefined) await createStore(db, shopId, trimmedName)
      else await renameStore(db, store, trimmedName)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Store')
    }
  }

  async function handleDelete(target: StoreRecord) {
    try {
      await softDeleteStore(db, target)
      showSnackbar({
        text: `Deleted ${target.name}`,
        action: { label: 'Undo', onAction: () => void restoreStore(db, target) },
      })
      onClose()
    } catch {
      setDeleteError('Could not delete Store')
    }
  }

  return (
    <Dialog open title={store === undefined ? 'Add Store' : 'Edit Store'} onClose={onClose} hasUnsavedEdits={name !== (store?.name ?? '')}>
      {(close) => (
        <form class={DIALOG_FORM_CLASS} onSubmit={(event) => void handleSubmit(event)}>
          {deleteError !== null && <p role="alert">{deleteError}</p>}
          <TextField autoFocus label={store === undefined ? 'New Store name' : 'Store name'} value={name} error={error ?? undefined} onInput={(event) => setName(event.currentTarget.value)} />
          <DialogActions
            destructive={
              store === undefined ? undefined : (
                <Button variant="text" onClick={() => void handleDelete(store)}>
                  Delete
                </Button>
              )
            }
          >
            <Button variant="text" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">{store === undefined ? 'Add' : 'Save'}</Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  )
}

/** The rows' ids in order plus where the placed ones end, so placing the only unplaced row, which keeps the row order, still reads as a change. */
const layoutKey = (arranged: ArrangedAisles) => `${aisleRows(arranged).map((aisle) => aisle.id).join()}|${arranged.placed.length}`

interface AisleOrderDialogProps {
  db: Firestore
  /** The Store as watchStores last reported it, so the list follows the saved order. */
  store: StoreRecord
  onClose: () => void
}

/**
 * Lists every live Aisle in the Store's order under an "In order" heading, the ones the order has
 * not reached last under a "Not yet placed" heading with a line on how to place them. A row moves by dragging or by its move up and move down buttons, and the last placed one is taken back out by moving it down; every
 * move saves the order at once, so the dialog has nothing to confirm.
 */
function AisleOrderDialog({ db, store, onClose }: AisleOrderDialogProps) {
  const [aisles, setAisles] = useState<AisleRecord[]>([])
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<number | null>(null)

  useEffect(() => watchAisles(db, setAisles), [db])

  const arranged = arrangeAisles(aisles, store.aisleOrder)
  const rows = aisleRows(arranged)

  /** The layout key the dialog has once `order` is saved, to tell when the saved order has arrived. */
  const layoutKeyAfter = (order: catalogue.AisleId[]) => layoutKey(arrangeAisles(aisles, order))

  function save(order: catalogue.AisleId[] | null) {
    if (order !== null) void setAisleOrder(db, store, order)
  }

  /** The order after moving the row at `from` up; the first unplaced row goes to the end of the placed ones, instead of before the last of them. */
  function orderAfterMovingUp(from: number) {
    return from === arranged.placed.length ? placeAisle(arranged, from) : moveAisle(arranged, from, from - 1)
  }

  /** The order after moving the row at `from` down; the last placed row returns to the unplaced ones, instead of swapping places with the first of them. */
  function orderAfterMovingDown(from: number) {
    return from === arranged.placed.length - 1 ? unplaceAisle(arranged, from) : moveAisle(arranged, from, from + 1)
  }

  const listRef = useRef<HTMLDivElement>(null)
  /** The move button just pressed, and the layout key its save produces, to refocus once that layout arrives. */
  const pendingFocus = useRef<{ id: catalogue.AisleId; direction: MoveDirection; layoutKey: string } | null>(null)
  const currentLayoutKey = layoutKey(arranged)

  /** A moved row's buttons are re-created or re-parented, so focus returns to the pressed direction on the row's new line, to the other direction when the pressed one is now disabled, or to the closing button when both are. */
  useEffect(() => {
    const pending = pendingFocus.current
    if (pending === null || pending.layoutKey !== currentLayoutKey) return
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-aisle-id]') ?? []).find((candidate) => candidate.dataset.aisleId === pending.id)
    const button = (direction: MoveDirection) => row?.querySelectorAll('button')[direction === 'up' ? 0 : 1]
    const enabled = (direction: MoveDirection) => {
      const candidate = button(direction)
      return candidate?.disabled === false ? candidate : undefined
    }
    const closeButton = listRef.current?.parentElement?.querySelector<HTMLElement>('[data-aisle-order-close]')
    ;(enabled(pending.direction) ?? enabled(opposite(pending.direction)) ?? closeButton)?.focus()
    pendingFocus.current = null
  }, [currentLayoutKey])

  function move(id: catalogue.AisleId, direction: MoveDirection, order: catalogue.AisleId[] | null) {
    if (order === null) return
    const intent = { id, direction, layoutKey: layoutKeyAfter(order) }
    pendingFocus.current = intent
    setAisleOrder(db, store, order).catch(() => {
      if (pendingFocus.current === intent) pendingFocus.current = null
    })
  }

  /** Drag-over and drop handlers for a drop target that saves `toOrder(index of the dragged row)`. */
  function dropHandlers(toOrder: (from: number) => catalogue.AisleId[] | null) {
    return {
      onDragOver: (event: JSX.TargetedDragEvent<HTMLElement>) => event.preventDefault(),
      onDrop: (event: JSX.TargetedDragEvent<HTMLElement>) => {
        event.preventDefault()
        if (dragFrom !== null) save(toOrder(dragFrom))
        setDragFrom(null)
        setDropTarget(null)
      },
    }
  }

  function orderRow(aisle: AisleRecord, index: number) {
    const unplaced = index >= arranged.placed.length
    const classes = ['aisle-order-row', dragFrom === index && 'aisle-order-row--dragging', dropTarget === index && dragFrom !== index && 'aisle-order-row--drop-target']
    return (
      <li
        key={aisle.id}
        class={classes.filter(Boolean).join(' ')}
        data-aisle-id={aisle.id}
        draggable
        aria-label={unplaced ? `${aisle.name}, not yet placed` : aisle.name}
        onDragStart={() => setDragFrom(index)}
        onDragEnd={() => {
          setDragFrom(null)
          setDropTarget(null)
        }}
        onDragEnter={() => setDropTarget(index)}
        onDragLeave={() => setDropTarget((current) => (current === index ? null : current))}
        {...dropHandlers((from) => moveAisle(arranged, from, index))}
      >
        <Icon symbol={DragIndicatorIcon} size="1.5rem" />
        <span class="aisle-order-row__name">{aisle.name}</span>
        <div class="aisle-order-row__moves">
          <IconButton symbol={ArrowUpwardIcon} label={`Move ${aisle.name} up`} disabled={index === 0 && !unplaced} onClick={() => move(aisle.id, 'up', orderAfterMovingUp(index))} />
          <IconButton symbol={ArrowDownwardIcon} label={`Move ${aisle.name} down`} disabled={unplaced && index === rows.length - 1} onClick={() => move(aisle.id, 'down', orderAfterMovingDown(index))} />
        </div>
      </li>
    )
  }

  const placedRows = rows.slice(0, arranged.placed.length)
  const unplacedRows = rows.slice(arranged.placed.length)
  const orderList = (list: AisleRecord[], offset: number) => <ul class="aisle-order-list">{list.map((aisle, index) => orderRow(aisle, offset + index))}</ul>

  return (
    <Dialog open title={`${store.name} aisle order`} onClose={onClose}>
      {(close) => (
        <>
          <div ref={listRef}>
            <p class="aisle-order-support">Changes save as you go.</p>
            {placedRows.length > 0 && (
              <SectionHeading level={3} subhead>
                In order
              </SectionHeading>
            )}
            {orderList(placedRows, 0)}
            {unplacedRows.length > 0 && (
              <div {...dropHandlers((from) => placeAisle(arranged, from))}>
                <SectionHeading level={3} subhead>
                  Not yet placed
                </SectionHeading>
              </div>
            )}
            {unplacedRows.length > 0 && <p class="aisle-order-support">Move an aisle up to place it</p>}
            {orderList(unplacedRows, placedRows.length)}
          </div>
          <DialogActions>
            <Button data-aisle-order-close variant="text" onClick={close}>
              Done
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  )
}

export interface ShopStoresProps {
  db: Firestore
  shop: ShopRecord
  /** The live Stores under `shop`. */
  stores: readonly StoreRecord[]
}

/** The Stores under one Shop with their add and edit dialogs; render it inside the Shop's own list item, where its list nests as an indented group. */
export function ShopStores({ db, shop, stores }: ShopStoresProps) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<StoreRecord | null>(null)
  const [ordering, setOrdering] = useState<StoreRecord | null>(null)
  const liveOrdering = ordering === null ? undefined : stores.find((store) => store.id === ordering.id)

  return (
    <>
      <ul class="shop-stores" aria-label={`Stores of ${shop.name}`}>
        {stores.map((store) => (
          <ListRow
            key={store.id}
            headline={store.name}
            supporting="Store"
            trailing={
              <Button variant="text" aria-label={`Order aisles of ${store.name}`} onClick={() => setOrdering(store)}>
                Aisles
              </Button>
            }
            control={
              <Button variant="text" aria-label={`Edit ${store.name}`} onClick={() => setEditing(store)}>
                Edit
              </Button>
            }
          />
        ))}
        <li class="shop-stores__add">
          <Button variant="text" aria-label={`Add Store to ${shop.name}`} onClick={() => setAdding(true)}>
            <Icon symbol={AddIcon} size="1.5rem" />
            Add Store
          </Button>
        </li>
      </ul>
      {adding && <StoreDialog db={db} shopId={shop.id} onClose={() => setAdding(false)} />}
      {editing !== null && <StoreDialog db={db} shopId={shop.id} store={editing} onClose={() => setEditing(null)} />}
      {liveOrdering !== undefined && <AisleOrderDialog db={db} store={liveOrdering} onClose={() => setOrdering(null)} />}
    </>
  )
}
