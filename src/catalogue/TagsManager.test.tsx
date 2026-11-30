import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { catalogue } from 'data-platform'
import { BLANK_TAG_NAME_MESSAGE, TagsManager } from './TagsManager.tsx'
import { TAG_NAME_TAKEN_MESSAGE, TagNameTakenError, type TagRecord } from './tags.ts'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { SnackbarHost } from 'household-ui/ui/Snackbar.tsx'
import { resetSnackbar } from 'household-ui/testing/snackbar.ts'
import { resetHash } from '../testing/hash.ts'
import { stubModalDialog } from '../testing/dialog.ts'

const watchTags = vi.fn()
const createTag = vi.fn()
const renameTag = vi.fn()
const deleteTag = vi.fn()
const restoreTag = vi.fn()

vi.mock('./tags.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tags.ts')>()),
  createTag: (db: unknown, name: string) => createTag(db, name),
  renameTag: (db: unknown, tag: unknown, name: string, tags: unknown) => renameTag(db, tag, name, tags),
  deleteTag: (db: unknown, tag: unknown) => deleteTag(db, tag),
  restoreTag: (db: unknown, tag: unknown, tags: unknown) => restoreTag(db, tag, tags),
  watchTags: (db: unknown, cb: unknown) => watchTags(db, cb),
}))

const fakeDb = { name: 'fake-db' } as unknown as Firestore
const tagsUnsubscribe = vi.fn()

const sweet: TagRecord = { id: catalogue.tagId('sweet-id'), name: 'Sweet' }
const savoury: TagRecord = { id: catalogue.tagId('savoury-id'), name: 'Savoury' }

afterEach(resetHash)

afterEach(cleanup)

beforeEach(() => {
  stubModalDialog()
  createTag.mockReset().mockResolvedValue('new-id')
  renameTag.mockReset().mockResolvedValue(undefined)
  deleteTag.mockReset().mockResolvedValue(undefined)
  restoreTag.mockReset().mockResolvedValue(undefined)
  resetSnackbar()
  watchTags.mockReset()
  tagsUnsubscribe.mockClear()
})

let deliver: (tags: TagRecord[]) => void = () => {}

function renderWith(tags: TagRecord[]) {
  watchTags.mockImplementation((_db: unknown, cb: (tags: TagRecord[]) => void) => {
    deliver = cb
    cb(tags)
    return tagsUnsubscribe
  })
  return render(
    <>
      <TagsManager db={fakeDb} />
      <SnackbarHost />
    </>,
  )
}

describe('TagsManager', () => {
  it('says where to make a Tag when there are none', () => {
    renderWith([])

    expect(screen.getByText('No Tags yet. Add one here, or from an Item’s Tags field.')).toBeInTheDocument()
  })

  it('does not show the empty message while Tags exist', () => {
    renderWith([sweet])

    expect(screen.queryByText(/No Tags yet/)).toBeNull()
  })

  describe('Add Tag', () => {
    it('creates the Tag from the Add Tag dialog and closes it', async () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      expect(screen.getByRole('dialog', { name: 'Add Tag' })).toBeInTheDocument()
      fireEvent.input(screen.getByLabelText('New Tag name'), { target: { value: 'Organic' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add' }))

      expect(createTag).toHaveBeenCalledOnce()
      expect(createTag).toHaveBeenCalledWith(fakeDb, 'Organic')
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      const organic: TagRecord = { id: catalogue.tagId('organic-id'), name: 'Organic' }
      act(() => deliver([sweet, organic]))
      expect(screen.getByText('Organic')).toBeInTheDocument()
    })

    it('focuses the Name field when Add Tag opens', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      expect(document.activeElement).toBe(screen.getByLabelText('New Tag name'))
    })

    it('refuses a duplicate name in any case or spacing, writing nothing', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      fireEvent.input(screen.getByLabelText('New Tag name'), { target: { value: ' sWEET ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add' }))

      expect(screen.getByText(TAG_NAME_TAKEN_MESSAGE)).toBeInTheDocument()
      expect(createTag).not.toHaveBeenCalled()
    })

    it('refuses an empty name, writing nothing', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      fireEvent.input(screen.getByLabelText('New Tag name'), { target: { value: '  ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add' }))

      expect(screen.getByText(BLANK_TAG_NAME_MESSAGE)).toBeInTheDocument()
      expect(createTag).not.toHaveBeenCalled()
    })

    it('asks before closing over a typed name, and closes without asking when blank', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByText('Discard changes?')).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }))
      fireEvent.input(screen.getByLabelText('New Tag name'), { target: { value: 'Organic' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByText('Discard changes?')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
      expect(screen.queryByText('Discard changes?')).toBeNull()
      expect(screen.getByRole('dialog', { name: 'Add Tag' })).toBeInTheDocument()
      expect(screen.getByLabelText('New Tag name')).toHaveValue('Organic')
    })
  })

  it('has a back arrow in the top app bar’s leading slot that returns to Settings', () => {
    watchTags.mockReturnValue(tagsUnsubscribe)
    window.location.hash = '#/settings/tags'
    render(
      <TopAppBar title="Tags">
        <TagsManager db={fakeDb} />
      </TopAppBar>,
    )

    const banner = screen.getByRole('banner')
    fireEvent.click(within(banner).getByRole('button', { name: 'Back to Settings' }))

    expect(window.location.hash).toBe('#/settings')
  })

  it('lists every live Tag, whether or not an Item carries it', () => {
    renderWith([sweet, savoury])

    expect(screen.getByText('Sweet')).toBeInTheDocument()
    expect(screen.getByText('Savoury')).toBeInTheDocument()
  })

  it('stops watching Tags on unmount', () => {
    const { unmount } = renderWith([])
    unmount()

    expect(tagsUnsubscribe).toHaveBeenCalled()
  })

  it('renames a Tag from its Edit dialog against the live Tags and closes the dialog', async () => {
    renderWith([sweet, savoury])
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
    expect(screen.getByLabelText('Tag name')).toHaveValue('Sweet')
    fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(renameTag).toHaveBeenCalledWith(fakeDb, sweet, 'Sugary', [sweet, savoury])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows a refused rename as an error on the name field and keeps the dialog open', async () => {
    renameTag.mockRejectedValue(new TagNameTakenError(TAG_NAME_TAKEN_MESSAGE))
    renderWith([sweet, savoury])
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
    fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: ' savoury ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(TAG_NAME_TAKEN_MESSAGE)
    expect(screen.getByLabelText('Tag name')).toBeInvalid()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a plain sentence, and writes nothing, when the name is cleared', async () => {
    renderWith([sweet, savoury])
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
    fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(BLANK_TAG_NAME_MESSAGE)
    expect(renameTag).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  describe('closing the Edit dialog', () => {
    it('asks before Cancel discards an edited name, and stays open when Keep editing is chosen', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.getByText('Discard changes?')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
      expect(screen.getByRole('dialog', { name: 'Edit Tag' })).toBeInTheDocument()
      expect(screen.getByLabelText('Tag name')).toHaveValue('Sugary')
    })

    it('closes without asking when the name is unchanged', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.queryByText('Discard changes?')).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('discards an edited name from Cancel once Discard is chosen', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('asks on Escape over an edit, and stays open when Keep editing is chosen', () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
      fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))

      expect(screen.getByText('Discard changes?')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
      expect(screen.getByRole('dialog', { name: 'Edit Tag' })).toBeInTheDocument()
    })

    it('saves an edit without asking', async () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(screen.queryByText('Discard changes?')).toBeNull()
    })

    it('deletes over an edit without asking', async () => {
      renderWith([sweet])
      fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
      fireEvent.input(screen.getByLabelText('Tag name'), { target: { value: 'Sugary' } })
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(screen.queryByText('Discard changes?')).toBeNull()
    })
  })

  it('deletes a Tag even while Items carry it, offering Undo that restores it against the live Tags', async () => {
    renderWith([sweet, savoury])
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(deleteTag).toHaveBeenCalledWith(fakeDb, sweet)
    expect(screen.getByText('Deleted Sweet')).toBeInTheDocument()
    expect(restoreTag).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(restoreTag).toHaveBeenCalledWith(fakeDb, sweet, [sweet, savoury])
  })

  it('focuses the Name field when Edit Tag opens', () => {
    renderWith([sweet])
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sweet' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Tag name'))
  })
})
