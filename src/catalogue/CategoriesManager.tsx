import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { Firestore } from 'firebase/firestore'
import type { catalogue } from 'data-platform'
import {
  changeCategoryDefaultShop,
  createCategory,
  deleteCategory,
  renameCategory,
  restoreCategory,
  isCategoryInUse,
  validateCategoryDraft,
  watchCategories,
  categoryInUseMessage,
  type CategoryDraft,
  type CategoryRecord,
} from './categories.ts'
import { createShop, shopName, watchShops, type ShopRecord } from './shops.ts'
import { BLANK_NAME_MESSAGE } from './ShopsManager.tsx'
import { TopAppBarNavigation } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DIALOG_FORM_CLASS, DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { route } from '../ui/route.ts'
import { Select } from 'household-ui/ui/Select.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { navigate } from '../ui/useRoute.ts'
import { useUniqueId } from 'household-ui/ui/useUniqueId.ts'
import AddIcon from '~icons/material-symbols/add'
import ArrowBackIcon from '~icons/material-symbols/arrow-back'

const SETTINGS = route('/settings')

export interface CategoriesManagerProps {
  db: Firestore
}

const EMPTY_DRAFT: CategoryDraft = { name: '', shopId: '' }
/** The Shop picker's value for "+ New Shop"; never a Shop id. */
const NEW_SHOP = '+new'

/** A Category dialog's refusal, and the field it belongs to. */
interface DialogError {
  field: keyof CategoryDraft
  message: string
}

interface CategoryFieldsProps {
  nameLabel: string
  error: DialogError | null
  draft: CategoryDraft
  shops: ShopRecord[]
  onChange: (update: (draft: CategoryDraft) => CategoryDraft) => void
  /** The "+ New Shop" prompt's name: `null` while it is closed. Owned by the caller, so it can count an open prompt as an unsaved edit. */
  newShopName: string | null
  onNewShopNameChange: (name: string | null) => void
  onCreateShop: (name: string) => Promise<catalogue.ShopId>
}

/** The name and default Shop fields; the Shop picker's "+ New Shop" asks for a name, creates the Shop and selects it, leaving the rest of the draft as it was. */
function CategoryFields({ nameLabel, error, draft, shops, onChange, newShopName, onNewShopNameChange, onCreateShop }: CategoryFieldsProps) {
  const shopId = shops.some((shop) => shop.id === draft.shopId) ? draft.shopId : ''
  const [shopError, setShopError] = useState<string | null>(null)

  function closeShopPrompt() {
    onNewShopNameChange(null)
    setShopError(null)
  }

  function handleShopChange(event: JSX.TargetedEvent<HTMLSelectElement>) {
    const { value } = event.currentTarget
    if (value === NEW_SHOP) {
      onNewShopNameChange(newShopName ?? '')
    } else {
      onChange((current) => ({ ...current, shopId: value }))
      closeShopPrompt()
    }
  }

  /** Enter in the prompt's field creates the Shop instead of submitting the Category form around it. */
  function handleShopPromptKeyDown(event: JSX.TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return
    event.preventDefault()
    void handleCreateShop()
  }

  async function handleCreateShop() {
    if (newShopName === null) return
    const trimmedName = newShopName.trim()
    if (trimmedName.length === 0) return setShopError(BLANK_NAME_MESSAGE)
    try {
      const createdId = await onCreateShop(trimmedName)
      onChange((current) => ({ ...current, shopId: createdId }))
      closeShopPrompt()
    } catch (err) {
      setShopError(err instanceof Error ? err.message : 'Could not add Shop')
    }
  }

  return (
    <>
      <TextField
        autoFocus
        label={nameLabel}
        value={draft.name}
        error={error?.field === 'name' ? error.message : undefined}
        onInput={(event) => onChange((current) => ({ ...current, name: event.currentTarget.value }))}
      />
      <Select
        label="Default Shop"
        value={newShopName === null ? shopId : NEW_SHOP}
        error={error?.field === 'shopId' ? error.message : undefined}
        onChange={handleShopChange}
      >
        <option value="" disabled>
          Choose a Shop
        </option>
        {shops.map((shop) => (
          <option key={shop.id} value={shop.id}>
            {shop.name}
          </option>
        ))}
        <option value={NEW_SHOP}>+ New Shop</option>
      </Select>
      {newShopName !== null && (
        <div class={DIALOG_FORM_CLASS} onKeyDown={handleShopPromptKeyDown}>
          <TextField label="New Shop name" value={newShopName} error={shopError ?? undefined} onInput={(event) => onNewShopNameChange(event.currentTarget.value)} />
          <DialogActions>
            <Button variant="text" onClick={closeShopPrompt}>
              Cancel new Shop
            </Button>
            <Button onClick={handleCreateShop}>Create Shop</Button>
          </DialogActions>
        </div>
      )}
    </>
  )
}

export function CategoriesManager({ db }: CategoriesManagerProps) {
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [shops, setShops] = useState<ShopRecord[]>([])
  // Undo outlives the render that deleted the Category, so it reads the Shops as they are when it is pressed.
  const shopsRef = useRef(shops)
  shopsRef.current = shops
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<CategoryRecord | null>(null)
  const [draft, setDraft] = useState<CategoryDraft>(EMPTY_DRAFT)
  const [newShopName, setNewShopName] = useState<string | null>(null)
  const [error, setError] = useState<DialogError | null>(null)
  const inUseNoteId = useUniqueId()

  useEffect(() => watchCategories(db, setCategories), [db])
  useEffect(() => watchShops(db, setShops), [db])

  function openAdd() {
    setDraft(EMPTY_DRAFT)
    setNewShopName(null)
    setError(null)
    setAdding(true)
  }

  function openEdit(category: CategoryRecord) {
    setDraft({ name: category.name, shopId: category.defaultShopId })
    setNewShopName(null)
    setError(null)
    setEditing(category)
  }

  function closeDialogs() {
    setAdding(false)
    setEditing(null)
    setDraft(EMPTY_DRAFT)
    setNewShopName(null)
    setError(null)
  }

  const handleCreateShop = (name: string) => createShop(db, name)

  async function handleCreate(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    const valid = validateCategoryDraft(draft, shops)
    if ('error' in valid) {
      setError({ field: valid.field, message: valid.error })
      return
    }
    try {
      await createCategory(db, valid.name, valid.shopId)
      closeDialogs()
    } catch (err) {
      setError({ field: 'name', message: err instanceof Error ? err.message : 'Could not add Category' })
    }
  }

  async function handleSave(category: CategoryRecord) {
    const valid = validateCategoryDraft(draft, shops)
    if ('error' in valid) {
      setError({ field: valid.field, message: valid.error })
      return
    }
    // The error belongs to the field of the step that failed: renaming is the Name field's, changing the default Shop is the Shop picker's.
    let failedField: keyof CategoryDraft = 'name'
    try {
      if (valid.name !== category.name) await renameCategory(db, category, valid.name)
      failedField = 'shopId'
      await changeCategoryDefaultShop(db, category, valid.shopId)
      closeDialogs()
    } catch (err) {
      setError({ field: failedField, message: err instanceof Error ? err.message : 'Could not save Category' })
    }
  }

  /** deleteCategory resolves once queued, so the dialog closes at once even offline; Undo restores the Category. */
  async function handleDelete(category: CategoryRecord) {
    await deleteCategory(db, category)
    closeDialogs()
    showSnackbar({
      text: `Deleted ${category.name}`,
      action: { label: 'Undo', onAction: () => void restoreCategory(db, category, shopsRef.current) },
    })
  }

  const promptOpen = newShopName !== null
  const addHasUnsavedEdits = promptOpen || draft.name !== EMPTY_DRAFT.name || draft.shopId !== EMPTY_DRAFT.shopId
  const editHasUnsavedEdits = editing !== null && (promptOpen || draft.name !== editing.name || draft.shopId !== editing.defaultShopId)
  const editingInUse = editing !== null && isCategoryInUse(editing)

  return (
    <section>
      <TopAppBarNavigation>
        <IconButton symbol={ArrowBackIcon} label="Back to Settings" onClick={() => navigate(SETTINGS)} />
      </TopAppBarNavigation>
      <ul>
        {categories.map((category) => (
          <ListRow
            key={category.id}
            headline={category.name}
            supporting={shopName(shops, category.defaultShopId)}
            control={
              <Button variant="text" aria-label={`Edit ${category.name}`} onClick={() => openEdit(category)}>
                Edit
              </Button>
            }
          />
        ))}
      </ul>
      <Fab symbol={AddIcon} label="Add Category" onClick={openAdd} />
      <Dialog open={adding} title="Add Category" onClose={closeDialogs} hasUnsavedEdits={addHasUnsavedEdits} closable>
        {adding && (
          <form class={DIALOG_FORM_CLASS} onSubmit={handleCreate}>
            <CategoryFields error={error} nameLabel="New Category name" draft={draft} shops={shops} onChange={setDraft} newShopName={newShopName} onNewShopNameChange={setNewShopName} onCreateShop={handleCreateShop} />
            <DialogActions>
              <Button variant="text" onClick={closeDialogs}>
                Cancel
              </Button>
              <Button type="submit">Add</Button>
            </DialogActions>
          </form>
        )}
      </Dialog>
      <Dialog open={editing !== null} title="Edit Category" onClose={closeDialogs} hasUnsavedEdits={editHasUnsavedEdits} closable>
        {editing !== null && (
          <form
            class={DIALOG_FORM_CLASS}
            onSubmit={(event) => {
              event.preventDefault()
              void handleSave(editing)
            }}
          >
            <CategoryFields error={error} nameLabel="Category name" draft={draft} shops={shops} onChange={setDraft} newShopName={newShopName} onNewShopNameChange={setNewShopName} onCreateShop={handleCreateShop} />
            {editingInUse && <p id={inUseNoteId}>{categoryInUseMessage(editing)}</p>}
            <DialogActions
              destructive={
                <Button
                  variant="text"
                  disabled={editingInUse}
                  aria-describedby={editingInUse ? inUseNoteId : undefined}
                  onClick={() => void handleDelete(editing)}
                >
                  Delete
                </Button>
              }
            >
              <Button variant="text" onClick={closeDialogs}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </DialogActions>
          </form>
        )}
      </Dialog>
    </section>
  )
}
