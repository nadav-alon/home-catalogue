import { act, render, screen } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { LiveCatalogueProvider, createLiveCatalogue, useCatalogue, COLLECTIONS, type CatalogueWatchers } from './liveCatalogue.tsx'

const db = {} as Firestore
const NAMES = COLLECTIONS

/** A fake listener per collection: counts opens and closes, and delivers on demand. */
function fakeWatchers() {
  const opened = Object.fromEntries(NAMES.map((n) => [n, 0])) as Record<(typeof NAMES)[number], number>
  const closed = { ...opened }
  const callbacks: Record<string, (records: unknown[]) => void> = {}
  const errorCallbacks: Record<string, (error: Error) => void> = {}
  const watchers = Object.fromEntries(
    NAMES.map((name) => [
      name,
      (_db: Firestore, callback: (records: unknown[]) => void, onError: (error: Error) => void) => {
        opened[name]++
        callbacks[name] = callback
        errorCallbacks[name] = onError
        return () => {
          closed[name]++
        }
      },
    ]),
  ) as unknown as CatalogueWatchers
  return { watchers, opened, closed, deliver: (name: string, records: unknown[]) => callbacks[name](records), fail: (name: string, error: Error) => errorCallbacks[name](error) }
}

describe('createLiveCatalogue', () => {
  it('reports a failed listener on its own collection and clears it when the listener delivers again', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    fake.deliver('tags', [{ id: 't' }])
    const failure = new Error('permission-denied')

    fake.fail('tags', failure)
    expect(live.getSnapshot().tags).toEqual({ records: [{ id: 't' }], loaded: true, error: failure })
    expect(live.getSnapshot().items.error).toBeNull()

    fake.deliver('tags', [])
    expect(live.getSnapshot().tags).toEqual({ records: [], loaded: true, error: null })
  })

  it('keeps a collection that failed before delivering not loaded', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    const failure = new Error('unavailable')
    fake.fail('items', failure)
    expect(live.getSnapshot().items).toEqual({ records: [], loaded: false, error: failure })
  })

  it('drops a failure reported after close', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    live.close()
    fake.fail('items', new Error('late'))
    expect(live.getSnapshot().items.error).toBeNull()
  })

  it('opens each listener once however many times it is opened', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    live.open()
    expect(Object.values(fake.opened)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('exposes each collection with its own loaded flag', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    expect(NAMES.map((n) => live.getSnapshot()[n].loaded)).toEqual([false, false, false, false, false, false, false, false])
    const listener = vi.fn()
    live.subscribe(listener)
    fake.deliver('tags', [{ id: 't' }])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(live.getSnapshot().tags).toEqual({ records: [{ id: 't' }], loaded: true, error: null })
    expect(live.getSnapshot().items.loaded).toBe(false)
    fake.deliver('recipes', [])
    expect(live.getSnapshot().recipes).toEqual({ records: [], loaded: true, error: null })
  })

  it('unsubscribes every listener on close and forgets what was loaded', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    fake.deliver('items', [{ id: 'i' }])
    live.close()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(live.getSnapshot().items).toEqual({ records: [], loaded: false, error: null })
    live.close()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('ignores a delivery that arrives after close', () => {
    const fake = fakeWatchers()
    const live = createLiveCatalogue(db, fake.watchers)
    live.open()
    live.close()
    fake.deliver('items', [{ id: 'late' }])
    expect(live.getSnapshot().items).toEqual({ records: [], loaded: false, error: null })
  })
})

describe('LiveCatalogueProvider', () => {
  function Reader({ label }: { label: string }) {
    const { shops } = useCatalogue()
    return <p>{`${label}:${shops.loaded ? shops.records.length : 'loading'}`}</p>
  }

  it('opens the listeners once for any number of mounting screens, and closes them on unmount (sign-out)', async () => {
    const fake = fakeWatchers()
    const { rerender, unmount } = render(
      <LiveCatalogueProvider db={db} watchers={fake.watchers}>
        <Reader label="a" />
      </LiveCatalogueProvider>,
    )
    rerender(
      <LiveCatalogueProvider db={db} watchers={fake.watchers}>
        <Reader label="a" />
        <Reader label="b" />
      </LiveCatalogueProvider>,
    )
    expect(Object.values(fake.opened)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(await screen.findByText('b:loading')).toBeTruthy()
    act(() => fake.deliver('shops', [{ id: 's' }]))
    expect(screen.getByText('a:1')).toBeTruthy()
    expect(screen.getByText('b:1')).toBeTruthy()
    unmount()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('keeps its listeners open when a later render passes a new watchers object', () => {
    const fake = fakeWatchers()
    const { rerender } = render(<LiveCatalogueProvider db={db} watchers={fake.watchers}>{null}</LiveCatalogueProvider>)
    rerender(<LiveCatalogueProvider db={db} watchers={{ ...fake.watchers }}>{null}</LiveCatalogueProvider>)
    expect(Object.values(fake.opened)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(Object.values(fake.closed)).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
  })
})
