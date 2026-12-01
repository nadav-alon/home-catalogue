import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { Firestore } from 'firebase/firestore'
import { TopAppBarNavigation } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DIALOG_FORM_CLASS, DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { route } from '../ui/route.ts'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { navigate } from '../ui/useRoute.ts'
import { useUniqueId } from 'household-ui/ui/useUniqueId.ts'
import AddIcon from '~icons/material-symbols/add'
import ArrowBackIcon from '~icons/material-symbols/arrow-back'
import { ShopStores } from './StoresManager.tsx'
import { useCatalogue } from './liveCatalogue.tsx'
import { watchStores, type StoreRecord } from './stores.ts'
import {
  createShop,
  deleteShop,
  isShopInUse,
  renameShop,
  restoreShop,
  watchShops,
  shopInUseNote,
  type ShopUsage,
  shopUsage,
  type ShopRecord,
} from './shops.ts'

const SETTINGS = route('/settings')

export interface ShopsManagerProps {
  db: Firestore
}

export const BLANK_NAME_MESSAGE = 'A Shop needs a name.'
export const SHOP_DELETED_MESSAGE = 'This Shop was deleted.'

interface AddShopDialogProps {
  db: Firestore
  onClose: () => void
}

/** Owns its draft name and error, so each opening starts blank; mount it only while open. */
function AddShopDialog({ db, onClose }: AddShopDialogProps) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length === 0) {
      setError(BLANK_NAME_MESSAGE)
      return
    }
    try {
      await createShop(db, trimmedName)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add Shop')
    }
  }

  return (
    <Dialog open title="Add Shop" onClose={onClose} hasUnsavedEdits={name !== ''}>
      {(close) => (
        <form class={DIALOG_FORM_CLASS} onSubmit={handleSubmit}>
          <TextField autoFocus label="New Shop name" value={name} error={error ?? undefined} onInput={(event) => setName(event.currentTarget.value)} />
          <DialogActions>
            <Button variant="text" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Add</Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  )
}

interface EditShopDialogProps {
  db: Firestore
  /** The Shop as it was when the dialog opened; seeds the draft name. */
  opened: ShopRecord
  /** The Shop as watchShops last reported it; drives everything that must stay current. Undefined once it has left the live list. */
  live: ShopRecord | undefined
  /** What uses the Shop, for the in-use note; undefined until both Categories and Items have loaded. */
  usage: ShopUsage | undefined
  onClose: () => void
}

/** Owns its draft name and error, so each opening starts from the Shop's name at that moment; mount it only while open. */
function EditShopDialog({ db, opened, live, usage, onClose }: EditShopDialogProps) {
  const shop = live ?? opened
  const deletingHere = useRef(false)
  const [name, setName] = useState(opened.name)
  const inUseNoteId = useUniqueId()
  const [error, setError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // A Shop leaving the live list that this dialog did not delete itself was deleted elsewhere.
  // watchShops also drops documents that fail validation, so absence can occasionally mean "invalid" rather than "deleted";
  // the dialog cannot show such a Shop either way, so the notice is best-effort wording, not proof of deletion.
  useEffect(() => {
    if (live !== undefined || deletingHere.current) return
    showSnackbar({ text: SHOP_DELETED_MESSAGE })
    onClose()
  }, [live, onClose])

  async function handleRename(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (trimmedName.length === 0) {
      setError(BLANK_NAME_MESSAGE)
      return
    }
    try {
      await renameShop(db, shop, trimmedName)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename Shop')
    }
  }

  const inUse = isShopInUse(shop)
  const inUseNote = shopInUseNote(shop, usage)

  async function handleDelete() {
    deletingHere.current = true
    try {
      await deleteShop(db, shop)
      showSnackbar({
        text: `Deleted ${shop.name}`,
        action: { label: 'Undo', onAction: () => void restoreShop(db, shop) },
      })
      onClose()
    } catch {
      deletingHere.current = false
      setDeleteError('Could not delete Shop')
    }
  }

  return (
    <Dialog open title="Edit Shop" onClose={onClose} hasUnsavedEdits={name !== opened.name}>
      {(close) => (
        <form class={DIALOG_FORM_CLASS} onSubmit={handleRename}>
          {deleteError !== null && <p role="alert">{deleteError}</p>}
          <TextField autoFocus label="Shop name" value={name} error={error ?? undefined} onInput={(event) => setName(event.currentTarget.value)} />
          {inUseNote !== null && <p id={inUseNoteId}>{inUseNote}</p>}
          <DialogActions
            destructive={
              <Button
                variant="text"
                disabled={inUse}
                aria-describedby={inUseNote !== null ? inUseNoteId : undefined}
                onClick={() => void handleDelete()}
              >
                Delete
              </Button>
            }
          >
            <Button variant="text" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  )
}

export function ShopsManager({ db }: ShopsManagerProps) {
  const [shops, setShops] = useState<ShopRecord[]>([])
  const [stores, setStores] = useState<StoreRecord[]>([])
  const [adding, setAdding] = useState(false)
  const [opened, setOpened] = useState<ShopRecord | null>(null)

  useEffect(() => watchShops(db, setShops), [db])
  useEffect(() => watchStores(db, setStores), [db])
  const { categories, items } = useCatalogue()

  const live = opened === null ? undefined : shops.find((shop) => shop.id === opened.id)

  return (
    <section>
      <TopAppBarNavigation>
        <IconButton symbol={ArrowBackIcon} label="Back to Settings" onClick={() => navigate(SETTINGS)} />
      </TopAppBarNavigation>
      <ul>
        {shops.map((shop) => (
          <li key={shop.id}>
            {/* ListRow renders its own <li>, which needs a list parent; the Shop's <li> can't be a ListRow because the Stores must nest inside it. */}
            <ul>
              <ListRow
                headline={shop.name}
                control={
                  <Button variant="text" aria-label={`Edit ${shop.name}`} onClick={() => setOpened(shop)}>
                    Edit
                  </Button>
                }
              />
            </ul>
            <ShopStores db={db} shop={shop} stores={stores.filter((store) => store.shopId === shop.id)} />
          </li>
        ))}
      </ul>
      <Fab symbol={AddIcon} label="Add Shop" onClick={() => setAdding(true)} />
      {adding && <AddShopDialog db={db} onClose={() => setAdding(false)} />}
      {opened !== null && (
        <EditShopDialog db={db} opened={opened} live={live} usage={opened === null || !categories.loaded || !items.loaded ? undefined : shopUsage(opened.id, categories.records, items.records)} onClose={() => setOpened(null)} />
      )}
    </section>
  )
}
