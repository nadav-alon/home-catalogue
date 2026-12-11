import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { catalogue, core } from 'data-platform'
import { isLiveReference, type ItemEdit, type ItemInput, type ItemRecord } from './items.ts'
import { findAisleByName, type AisleRecord } from './aisles.ts'
import { findTagByName, type TagRecord } from './tags.ts'
import { validateCategoryDraft, type CategoryDraft, type CategoryRecord } from './categories.ts'
import type { ShopRecord } from './shops.ts'
import { Button } from 'household-ui/ui/Button.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { Chip } from 'household-ui/ui/Chip.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Select } from 'household-ui/ui/Select.tsx'
import { SuggestField, suggestByName } from './SuggestField.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import AddIcon from '~icons/material-symbols/add'
import CloseIcon from '~icons/material-symbols/close'
import './ItemDialog.css'

/** What saving carries: an added Item the `state` it starts at, an edited or restored one only its edit. */
export type ItemSave = (ItemEdit & { state?: undefined }) | (ItemInput & { state: core.State })

export interface ItemDialogProps {
  open: boolean
  /** The Item being edited; without one the dialog adds an Item. */
  item?: ItemRecord
  /** The Item is deleted and saving restores it; its Category and Shop override that are gone then start unset for the Member to choose again. */
  restoring?: boolean
  /** The name an added Item's form opens with; ignored when editing. */
  initialName?: string
  /** The State an added Item's form opens at, `enough` when omitted; ignored when editing. */
  initialState?: core.State
  /** The Category an added Item's form opens with; ignored when editing, and when it names no live Category the select opens empty. */
  initialCategoryId?: catalogue.CategoryId
  /** The scanned Barcode the new Item will carry, shown read-only; ignored when editing. */
  barcode?: core.Barcode
  categories: readonly CategoryRecord[]
  shops: readonly ShopRecord[]
  /** The live Tags; an id on the Item that names none of them is a deleted Tag and shows no chip. */
  tags: readonly TagRecord[]
  /** The live Aisles; an id on the Item that names none of them is a deleted Aisle and shows no chip. */
  aisles: readonly AisleRecord[]
  /** Creates a Category and resolves with its id; a rejection is shown in the dialog's Category prompt. */
  onCreateCategory: (name: string, defaultShopId: catalogue.ShopId) => Promise<catalogue.CategoryId>
  /** Creates a Tag named `name` and resolves with its id; a rejection is shown under the Tags field. */
  onCreateTag: (name: string) => Promise<catalogue.TagId>
  /** Creates an Aisle named `name` and resolves with its id; a rejection is shown under the Aisle field. */
  onCreateAisle: (name: string) => Promise<catalogue.AisleId>
  /**
   * Called with the validated fields, and the Item's Barcodes the Member removed, when they save; a rejection
   * is shown in the dialog and keeps it open. Only an added Item carries the `state` it starts at.
   */
  onSave: (input: ItemSave) => Promise<void>
  /**
   * Called when they delete the Item being edited, just before the dialog closes; the Delete button shows only when
   * editing and this is given, so a dialog restoring a deleted Item omits it.
   */
  onDelete?: (item: ItemRecord) => void
  onClose: () => void
}

/** The form's id, so the full-screen header's Save button can submit it from outside. */
const ITEM_FORM_ID = 'item-form'
const NO_SHOP_OVERRIDE = ''
/** The Category picker's value for "+ New Category"; never a Category id. */
const NEW_CATEGORY = '+new'

interface ItemFormValues {
  name: string
  brandNote: string
  categoryId: string
  necessity: string
  shopId: string
  /** The State an added Item starts at, always seeded `enough`; unused when editing. */
  state: core.State
}

type ItemFormErrors = Partial<Record<'name' | 'categoryId' | 'necessity', string>>

/** The fields that can carry an error, in form order. */
const ERROR_FIELDS = ['name', 'categoryId', 'necessity'] as const

function isErrorField(field: string): field is keyof ItemFormErrors {
  return (ERROR_FIELDS as readonly string[]).includes(field)
}

/** The first field with an error, in form order. */
function firstErrorField(errors: ItemFormErrors): keyof ItemFormErrors | undefined {
  return ERROR_FIELDS.find((field) => errors[field] !== undefined)
}

function parseItemFormValues(values: ItemFormValues): { input: ItemInput } | { errors: ItemFormErrors } {
  const trimmedName = values.name.trim()
  const necessity = catalogue.necessitySchema.safeParse(values.necessity)
  const categoryId = catalogue.isCategoryId(values.categoryId) ? values.categoryId : undefined
  const errors: ItemFormErrors = {}
  if (trimmedName.length === 0) errors.name = 'An Item needs a name.'
  if (categoryId === undefined) errors.categoryId = 'Choose a Category.'
  if (!necessity.success) errors.necessity = 'Choose a Necessity.'
  // Narrows `categoryId` and `necessity`; `errors` is non-empty whenever either is missing.
  if (Object.keys(errors).length > 0 || categoryId === undefined || !necessity.success) return { errors }
  const trimmedBrandNote = values.brandNote.trim()
  return {
    input: {
      name: trimmedName,
      brandNote: trimmedBrandNote.length === 0 ? undefined : trimmedBrandNote,
      categoryId,
      necessity: necessity.data,
      shopId: catalogue.isShopId(values.shopId) ? values.shopId : undefined,
    },
  }
}

/** What confirms the dialog: Add for a new Item, Save when editing or restoring one. */
function confirmLabel(item: ItemDialogProps['item']): string {
  return item ? 'Save' : 'Add'
}

/** The form for an Item's name, brand note, Category, Necessity, Shop override and Tags, plus its State when adding, plus its Barcodes when editing or, when adding from a scan, the pending `barcode` shown read-only, in a dialog that starts from `item`, or empty, on each open. */
export function ItemDialog({ open, item, restoring, initialName, initialState, initialCategoryId, barcode, categories, shops, tags, aisles, onCreateCategory, onCreateTag, onCreateAisle, onSave, onDelete, onClose }: ItemDialogProps) {
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false)
  return (
    <Dialog
      open={open}
      class="item-dialog"
      variant="full-screen"
      confirm={
        <Button variant="text" type="submit" form={ITEM_FORM_ID}>
          {confirmLabel(item)}
        </Button>
      }
      title={restoring ? 'Restore Item' : item ? 'Edit Item' : 'Add Item'}
      onClose={onClose}
      hasUnsavedEdits={hasUnsavedEdits}
    >
      {(close) =>
        open && (
          <ItemForm
            item={item}
            restoring={restoring}
            initialName={initialName}
            initialState={initialState}
            initialCategoryId={initialCategoryId}
            barcode={barcode}
            categories={categories}
            shops={shops}
            tags={tags}
            aisles={aisles}
            onCreateCategory={onCreateCategory}
            onCreateTag={onCreateTag}
            onCreateAisle={onCreateAisle}
            onSave={onSave}
            onDelete={onDelete}
            onClose={onClose}
            onCancel={close}
            onUnsavedEditsChange={setHasUnsavedEdits}
          />
        )
      }
    </Dialog>
  )
}

function openingValues({ item, restoring, categories, shops, initialName, initialState, initialCategoryId }: Pick<ItemDialogProps, 'item' | 'restoring' | 'categories' | 'shops' | 'initialName' | 'initialState' | 'initialCategoryId'>): ItemFormValues {
  return {
    name: item?.name ?? initialName ?? '',
    brandNote: item?.brandNote ?? '',
    categoryId: openingCategoryId({ item, restoring, categories, initialCategoryId }),
    necessity: item?.necessity ?? '',
    state: initialState ?? 'enough',
    shopId: restoring && !isLiveReference(shops, item?.shopId) ? NO_SHOP_OVERRIDE : (item?.shopId ?? NO_SHOP_OVERRIDE),
  }
}

/** Add opens on the prefilled Category when it is live, Edit on the Item's own, and Restore on it unless it has since gone. */
function openingCategoryId({ item, restoring, categories, initialCategoryId }: Pick<ItemDialogProps, 'item' | 'restoring' | 'categories' | 'initialCategoryId'>): ItemFormValues['categoryId'] {
  if (item === undefined) return initialCategoryId !== undefined && isLiveReference(categories, initialCategoryId) ? initialCategoryId : ''
  return restoring && !isLiveReference(categories, item.categoryId) ? '' : item.categoryId
}

function sameTagIds(a: catalogue.TagId[], b: catalogue.TagId[]) {
  return a.length === b.length && a.every((id) => b.includes(id))
}

interface ItemFormProps extends Omit<ItemDialogProps, 'open'> {
  /** The dialog's guarded close, for Cancel: asks "Discard changes?" over unsaved edits, where `onClose` does not. */
  onCancel: () => void
  /** Called with whether the form differs from how it opened; false again once it unmounts. */
  onUnsavedEditsChange: (hasUnsavedEdits: boolean) => void
}

function ItemForm({ item, restoring, initialName, initialState, initialCategoryId, barcode, categories, shops, tags, aisles, onCreateCategory, onCreateTag, onCreateAisle, onSave, onDelete, onClose, onCancel, onUnsavedEditsChange }: ItemFormProps) {
  const [opening] = useState(() => openingValues({ item, restoring, categories, shops, initialName, initialState, initialCategoryId }))
  const [values, setValues] = useState<ItemFormValues>(opening)
  const [errors, setErrors] = useState<ItemFormErrors>({})
  const formRef = useRef<HTMLFormElement>(null)
  /** Every Tag id the Item carries, including those of deleted Tags, which have no chip but come back with their Tag. */
  const [tagIds, setTagIds] = useState<catalogue.TagId[]>(item?.tagIds ?? [])
  const [tagName, setTagName] = useState('')
  const [tagError, setTagError] = useState<string | null>(null)
  /** The one Aisle the Item sits in, a deleted one included: it has no chip but comes back with its Aisle. */
  const [aisleId, setAisleId] = useState<catalogue.AisleId | null>(item?.aisleId ?? null)
  /** What the Member has typed into the Aisle field; null while they have not, when the field shows the chosen Aisle's name. */
  const [aisleText, setAisleText] = useState<string | null>(null)
  const [aisleError, setAisleError] = useState<string | null>(null)
  const [removedBarcodes, setRemovedBarcodes] = useState<core.Barcode[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  /** Why the prompt's last submit failed, and the prompt field it belongs to; `create` is a rejection from `onCreateCategory`. */
  const [categoryError, setCategoryError] = useState<{ field: keyof CategoryDraft | 'create'; message: string } | null>(null)
  /** The "+ New Category" prompt: `null` while it is closed. */
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft | null>(null)

  /** Sets a field, and drops its shown error once the new value is valid, without waiting for the next Save. */
  function set(field: Exclude<keyof ItemFormValues, 'state'>, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    if (!isErrorField(field)) return
    // Decided on the errors as they are when the update runs: a `set` after an await would otherwise read a stale `errors`.
    setErrors((current) => {
      if (!(field in current)) return current
      const result = parseItemFormValues({ ...values, [field]: value })
      if ('errors' in result && field in result.errors) return current
      const { [field]: _cleared, ...rest } = current
      return rest
    })
  }

  const keptBarcodes = (item?.barcodes ?? []).filter((barcode) => !removedBarcodes.includes(barcode))

  function handleCategoryChange(event: JSX.TargetedEvent<HTMLSelectElement>) {
    const { value } = event.currentTarget
    if (value === NEW_CATEGORY) {
      setCategoryDraft((current) => current ?? { name: '', shopId: '' })
      // Picking "+ New Category" is the answer to "Choose a Category.", so the error goes while the prompt is open.
      setErrors(({ categoryId: _cleared, ...rest }) => rest)
    } else {
      set('categoryId', value)
      closeCategoryPrompt()
    }
  }

  /** Updates one field of the prompt's draft, and drops the shown error for that field once the field itself is valid, without waiting for the next Create Category. */
  function editCategoryDraft(field: keyof CategoryDraft, value: string) {
    const next = { name: '', shopId: '', ...categoryDraft, [field]: value }
    setCategoryDraft(next)
    // Decided on the error as it is when the update runs, like `set`: not on this render's copy.
    setCategoryError((current) => {
      if (current?.field !== field) return current
      const valid = field === 'name' ? next.name.trim() !== '' : shops.some((shop) => shop.id === next.shopId)
      return valid ? null : current
    })
  }

  function closeCategoryPrompt() {
    setCategoryDraft(null)
    setCategoryError(null)
  }

  /** Enter in the prompt's fields creates the Category instead of submitting the Item form around it. */
  function handleCategoryPromptKeyDown(event: JSX.TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return
    event.preventDefault()
    void handleCreateCategory()
  }

  async function handleCreateCategory() {
    if (categoryDraft === null) return
    const valid = validateCategoryDraft(categoryDraft, shops)
    if ('error' in valid) return setCategoryError({ field: valid.field, message: valid.error })
    setCategoryError(null)
    try {
      set('categoryId', await onCreateCategory(valid.name, valid.shopId))
      closeCategoryPrompt()
    } catch (err) {
      setCategoryError({ field: 'create', message: err instanceof Error ? err.message : 'Could not add Category' })
    }
  }

  /** Attaches the Tag `id` and empties the Tags field. */
  function attachTag(id: catalogue.TagId) {
    setTagIds((current) => (current.includes(id) ? current : [...current, id]))
    setTagName('')
    setTagError(null)
  }

  /** Attaches the live Tag named `tagName`, ignoring case and surrounding spaces, creating it when there is none. */
  async function handleAddTag() {
    const name = tagName.trim()
    if (name === '') return
    setTagError(null)
    try {
      const id = findTagByName(tags, name)?.id ?? (await onCreateTag(name))
      attachTag(id)
    } catch (err) {
      setTagError(err instanceof Error ? err.message : 'Could not add Tag')
    }
  }

  /** Enter in the Tags field attaches the Tag instead of submitting the Item form around it. */
  function handleTagKeyDown(event: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void handleAddTag()
  }

  /** Sets the Item's Aisle to `id` and has the field show its name. */
  function chooseAisle(id: catalogue.AisleId | null) {
    setAisleId(id)
    setAisleText(null)
    setAisleError(null)
  }

  /** The id of the live Aisle named `name`, creating it when there is none. */
  async function resolveAisle(name: string): Promise<catalogue.AisleId> {
    return findAisleByName(aisles, name)?.id ?? (await onCreateAisle(name))
  }

  /** Sets the Item's Aisle to the live Aisle named `aisleText`, ignoring case and surrounding spaces, creating it when there is none; it replaces any Aisle the Item had. */
  async function handleSetAisle() {
    if (typedAisle === '') return
    setAisleError(null)
    try {
      chooseAisle(await resolveAisle(typedAisle))
    } catch (err) {
      setAisleError(err instanceof Error ? err.message : 'Could not set Aisle')
    }
  }

  /** Enter in the Aisle field sets the Aisle instead of submitting the Item form around it. */
  function handleAisleKeyDown(event: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void handleSetAisle()
  }

  /** Moves focus to the form control named `field`. */
  function focusField(field: keyof ItemFormErrors | undefined) {
    if (field === undefined) return
    formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus()
  }

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parseItemFormValues(values)
    if ('errors' in result) {
      setErrors(result.errors)
      focusField(firstErrorField(result.errors))
      return
    }
    setErrors({})
    setSaveError(null)
    try {
      // Aisle text typed but never confirmed is resolved now, so Save keeps what the field shows.
      const savedAisleId = typedAisle === '' ? aisleId : await resolveAisle(typedAisle)
      const withTags = { ...result.input, tagIds, ...(savedAisleId !== (item?.aisleId ?? null) ? { aisleId: savedAisleId } : {}) }
      const input = removedBarcodes.length > 0 ? { ...withTags, removedBarcodes } : withTags
      await onSave(item ? input : { ...input, state: values.state })
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save Item')
    }
  }

  function handleDelete() {
    if (!item || !onDelete) return
    onDelete(item)
    onClose()
  }

  const hasUnsavedEdits =
    (Object.keys(opening) as (keyof ItemFormValues)[]).some((field) => values[field] !== opening[field]) ||
    !sameTagIds(tagIds, item?.tagIds ?? []) ||
    tagName !== '' ||
    aisleId !== (item?.aisleId ?? null) ||
    aisleText !== null ||
    removedBarcodes.length > 0 ||
    categoryDraft !== null
  useLayoutEffect(() => {
    onUnsavedEditsChange(hasUnsavedEdits)
    return () => onUnsavedEditsChange(false)
  }, [hasUnsavedEdits, onUnsavedEditsChange])

  const attachedTags = tags.filter((tag) => tagIds.includes(tag.id))
  const tagSuggestions = suggestByName(
    tags.filter((tag) => !tagIds.includes(tag.id)),
    tagName,
  )
  const typedAisle = (aisleText ?? '').trim()
  const currentAisle = aisles.find((aisle) => aisle.id === aisleId)
  const aisleFieldValue = aisleText ?? currentAisle?.name ?? ''
  const aisleSuggestions = suggestByName(aisles, typedAisle)

  return (
    <form id={ITEM_FORM_ID} ref={formRef} class="item-form" onSubmit={handleSubmit}>
      <div class="item-form__body">
        {saveError !== null && <p role="alert">{saveError}</p>}
        <TextField autoFocus name="name" label="Name" error={errors.name} value={values.name} onInput={(event) => set('name', event.currentTarget.value)} />
        <TextField
          label="Brand note"
          value={values.brandNote}
          onInput={(event) => set('brandNote', event.currentTarget.value)}
        />
        <Select name="categoryId" label="Category" error={errors.categoryId} value={categoryDraft === null ? values.categoryId : NEW_CATEGORY} onChange={handleCategoryChange}>
          <option value="">Choose a Category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
          <option value={NEW_CATEGORY}>+ New Category</option>
        </Select>
        {categoryDraft !== null && (
          <div class="item-form__group" onKeyDown={handleCategoryPromptKeyDown}>
            {categoryError?.field === 'create' && <p role="alert">{categoryError.message}</p>}
            <TextField
              label="New Category name"
              error={categoryError?.field === 'name' ? categoryError.message : undefined}
              value={categoryDraft.name}
              onInput={(event) => editCategoryDraft('name', event.currentTarget.value)}
            />
            {shops.length === 0 ? (
              <p>Add a Shop in Settings before adding a Category.</p>
            ) : (
              <Select
                label="Default Shop"
                error={categoryError?.field === 'shopId' ? categoryError.message : undefined}
                value={categoryDraft.shopId}
                onChange={(event) => editCategoryDraft('shopId', event.currentTarget.value)}
              >
                <option value="" disabled>
                  Choose a Shop
                </option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </Select>
            )}
            <div class="item-form__prompt-actions">
              <Button variant="text" onClick={closeCategoryPrompt}>
                Cancel new Category
              </Button>
              <Button onClick={handleCreateCategory}>Create Category</Button>
            </div>
          </div>
        )}
        <Select name="necessity" label="Necessity" error={errors.necessity} value={values.necessity} onChange={(event) => set('necessity', event.currentTarget.value)}>
          <option value="">Choose a Necessity</option>
          {catalogue.necessitySchema.options.map((necessity) => (
            <option key={necessity} value={necessity}>
              {necessity}
            </option>
          ))}
        </Select>
        {!item && (
          <Select
            label="State"
            value={values.state}
            onChange={(event) => setValues((current) => ({ ...current, state: core.stateSchema.parse(event.currentTarget.value) }))}
          >
            {core.stateSchema.options.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </Select>
        )}
        <Select label="Shop override" value={values.shopId} onChange={(event) => set('shopId', event.currentTarget.value)}>
          <option value={NO_SHOP_OVERRIDE}>Use Category default</option>
          {shops.map((shop) => (
            <option key={shop.id} value={shop.id}>
              {shop.name}
            </option>
          ))}
        </Select>
        <SuggestField
          label="Tags"
          error={tagError ?? undefined}
          value={tagName}
          onInput={(value) => {
            setTagName(value)
            setTagError(null)
          }}
          onKeyDown={handleTagKeyDown}
          suggestions={tagSuggestions}
          onChoose={(tag) => attachTag(tag.id)}
          trailing={<IconButton symbol={AddIcon} label="Add Tag" disabled={tagName.trim() === ''} onClick={handleAddTag} />}
        />
        {attachedTags.length > 0 && (
          <div class="item-form__chips">
            {attachedTags.map((tag) => (
              <Chip
                key={tag.id}
                label={tag.name}
                dismissLabel={`Remove Tag ${tag.name}`}
                onDismiss={() => setTagIds((current) => current.filter((id) => id !== tag.id))}
              />
            ))}
          </div>
        )}
        <SuggestField
          label="Aisle"
          error={aisleError ?? undefined}
          value={aisleFieldValue}
          onInput={(value) => {
            if (value.trim() === '') {
              chooseAisle(null)
              return
            }
            setAisleText(value)
            setAisleError(null)
          }}
          onKeyDown={handleAisleKeyDown}
          suggestions={aisleSuggestions}
          onChoose={(aisle) => chooseAisle(aisle.id)}
          trailing={
            <>
              {typedAisle !== '' && <IconButton symbol={AddIcon} label="Set Aisle" onClick={handleSetAisle} />}
              {aisleFieldValue !== '' && <IconButton symbol={CloseIcon} label="Clear Aisle" onClick={() => chooseAisle(null)} />}
            </>
          }
        />
        {!item && barcode !== undefined && <TextField label="Barcode" readOnly value={barcode} />}
        {keptBarcodes.length > 0 && (
          <section aria-labelledby="item-barcodes-heading">
            <div id="item-barcodes-heading">
              <SectionHeading level={3}>Barcodes</SectionHeading>
            </div>
            <ul className="item-form__barcodes">
              {keptBarcodes.map((barcode) => (
                <li key={barcode} className="item-form__barcode">
                  <span className="item-form__barcode-value">{barcode}</span>
                  <IconButton
                    symbol={CloseIcon}
                    label={`Remove barcode ${barcode}`}
                    onClick={() => setRemovedBarcodes((current) => [...current, barcode])}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <DialogActions
        destructive={
          item && onDelete ? (
            <Button variant="text" onClick={handleDelete}>
              Delete
            </Button>
          ) : undefined
        }
      >
        <Button variant="text" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="text" type="submit">{confirmLabel(item)}</Button>
      </DialogActions>
    </form>
  )
}
