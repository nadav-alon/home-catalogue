import { useEffect, useRef, useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { JSX } from 'preact'
import { createTag, deleteTag, findTagByName, renameTag, restoreTag, TAG_NAME_TAKEN_MESSAGE, TagNameTakenError, watchTags, type TagRecord } from './tags.ts'
import { TopAppBarNavigation } from 'household-ui/shell/TopAppBar.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DIALOG_FORM_CLASS, DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { route } from '../ui/route.ts'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { navigate } from '../ui/useRoute.ts'
import AddIcon from '~icons/material-symbols/add'
import ArrowBackIcon from '~icons/material-symbols/arrow-back'

const SETTINGS = route('/settings')

export const BLANK_TAG_NAME_MESSAGE = 'A Tag needs a name.'

interface AddTagDialogProps {
  db: Firestore
  tags: readonly TagRecord[]
  onClose: () => void
}

/** Owns its draft name and error, so each opening starts blank; mount it only while open. */
function AddTagDialog({ db, tags, onClose }: AddTagDialogProps) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  /** createTag resolves once queued, so the dialog closes at once even offline. */
  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault()
    if (name.trim().length === 0) return setError(BLANK_TAG_NAME_MESSAGE)
    if (findTagByName(tags, name) !== undefined) return setError(TAG_NAME_TAKEN_MESSAGE)
    try {
      await createTag(db, name)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add Tag')
    }
  }

  return (
    <Dialog open title="Add Tag" onClose={onClose} hasUnsavedEdits={name !== ''}>
      {(close) => (
        <form class={DIALOG_FORM_CLASS} onSubmit={(event) => void handleSubmit(event)}>
          <TextField
            autoFocus
            label="New Tag name"
            value={name}
            error={error ?? undefined}
            onInput={(event) => {
              setName(event.currentTarget.value)
              setError(null)
            }}
          />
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

export interface TagsManagerProps {
  db: Firestore
}

/** The Tags sub-page of Settings: every live Tag, used by an Item or not. */
export function TagsManager({ db }: TagsManagerProps) {
  // null until the first snapshot arrives, so the empty message does not flash before Tags load.
  const [loadedTags, setLoadedTags] = useState<TagRecord[] | null>(null)
  const tags = loadedTags ?? []
  // Undo outlives the render that deleted the Tag, so it reads the Tags as they are when it is pressed.
  const tagsRef = useRef(tags)
  tagsRef.current = tags
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<TagRecord | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => watchTags(db, setLoadedTags), [db])

  function openEdit(tag: TagRecord) {
    setName(tag.name)
    setError(null)
    setEditing(tag)
  }

  function closeDialog() {
    setEditing(null)
    setName('')
    setError(null)
  }

  /** renameTag resolves once queued, so the dialog closes at once even offline. */
  async function handleSave(event: JSX.TargetedEvent<HTMLFormElement>, tag: TagRecord) {
    event.preventDefault()
    if (name.trim().length === 0) return setError(BLANK_TAG_NAME_MESSAGE)
    try {
      await renameTag(db, tag, name, tags)
      closeDialog()
    } catch (err) {
      setError(err instanceof TagNameTakenError ? err.message : 'Could not save Tag')
    }
  }

  /** deleteTag resolves once queued, so the dialog closes at once even offline; Undo restores the Tag, and the Items that carried it show it again because they kept its id. */
  async function handleDelete(tag: TagRecord) {
    await deleteTag(db, tag)
    closeDialog()
    showSnackbar({
      text: `Deleted ${tag.name}`,
      action: { label: 'Undo', onAction: () => void restoreTag(db, tag, tagsRef.current) },
    })
  }

  return (
    <section>
      <TopAppBarNavigation>
        <IconButton symbol={ArrowBackIcon} label="Back to Settings" onClick={() => navigate(SETTINGS)} />
      </TopAppBarNavigation>
      {loadedTags?.length === 0 && <p>No Tags yet. Add one here, or from an Item’s Tags field.</p>}
      <ul>
        {tags.map((tag) => (
          <ListRow
            key={tag.id}
            headline={tag.name}
            control={
              <Button variant="text" aria-label={`Edit ${tag.name}`} onClick={() => openEdit(tag)}>
                Edit
              </Button>
            }
          />
        ))}
      </ul>
      <Dialog open={editing !== null} title="Edit Tag" onClose={closeDialog} hasUnsavedEdits={editing !== null && name !== editing.name}>
        {(close) => editing !== null && (
          <form class={DIALOG_FORM_CLASS} onSubmit={(event) => void handleSave(event, editing)}>
            <TextField
              autoFocus
              label="Tag name"
              value={name}
              error={error ?? undefined}
              onInput={(event) => {
                setName(event.currentTarget.value)
                setError(null)
              }}
            />
            <DialogActions
              destructive={
                <Button variant="text" onClick={() => void handleDelete(editing)}>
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
      <Fab symbol={AddIcon} label="Add Tag" onClick={() => setAdding(true)} />
      {adding && <AddTagDialog db={db} tags={tags} onClose={() => setAdding(false)} />}
    </section>
  )
}
