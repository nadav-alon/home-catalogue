import { act, render, screen } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'
import { CatalogueStoreProvider, createCatalogueStore, useCatalogue, type CatalogueWatchers } from './catalogueStore.tsx'

const db = {} as Firestore
const NAMES = ['items', 'categories', 'shops', 'tags', 'aisles', 'recipes'] as const

/** A fake listener per collection: counts opens and closes, and delivers on demand. */
function fakeWatchers() {
  const opened = Object.fromEntries(NAMES.map((n) => [n, 0])) as Record<(typeof NAMES)[number], number>
  const closed = { ...opened }
  const callbacks: Record<string, (records: unknown[]) => void> = {}
  const watchers = Object.fromEntries(
    NAMES.map((name) => [
      name,
      (_db: Firestore, callback: (records: unknown[]) => void) => {
        opened[name]++
        callbacks[name] = callback
        return () => {
          closed[name]++
        }
      },
    ]),
  ) as unknown as CatalogueWatchers
  return { watchers, opened, closed, deliver: (name: string, records: unknown[]) => callbacks[name](records) }
}

describe('createCatalogueStore', () => {
  it('opens each listener once however many times it is opened', () => {
    const fake = fakeWatchers()
    const store = createCatalogueStore(db, fake.watchers)
    store.open()
    store.open()
    expect(Object.values(fake.opened)).toEqual([1, 1, 1, 1, 1, 1])
  })

  it('exposes each collection with its own loaded flag', () => {
    const fake = fakeWatchers()
    const store = createCatalogueStore(db, fake.watchers)
    store.open()
    expect(NAMES.map((n) => store.getSnapshot()[n].loaded)).toEqual([false, false, false, false, false, false])
    const listener = vi.fn()
    store.subscribe(listener)
    fake.deliver('tags', [{ id: 't' }])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().tags).toEqual({ records: [{ id: 't' }], loaded: true })
    expect(store.getSnapshot().items.loaded).toBe(false)
    fake.deliver('recipes', [])
    expect(store.getSnapshot().recipes).toEqual({ records: [], loaded: true })
  })

  it('unsubscribes every listener on close and forgets what was loaded', () => {
    const fake = fakeWatchers()
    const store = createCatalogueStore(db, fake.watchers)
    store.open()
    fake.deliver('items', [{ id: 'i' }])
    store.close()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1])
    expect(store.getSnapshot().items).toEqual({ records: [], loaded: false })
    store.close()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1])
  })

  it('ignores a delivery that arrives after close', () => {
    const fake = fakeWatchers()
    const store = createCatalogueStore(db, fake.watchers)
    store.open()
    store.close()
    fake.deliver('items', [{ id: 'late' }])
    expect(store.getSnapshot().items).toEqual({ records: [], loaded: false })
  })
})

describe('CatalogueStoreProvider', () => {
  function Reader({ label }: { label: string }) {
    const { shops } = useCatalogue()
    return <p>{`${label}:${shops.loaded ? shops.records.length : 'loading'}`}</p>
  }

  it('opens the listeners once for any number of mounting screens, and closes them on unmount (sign-out)', async () => {
    const fake = fakeWatchers()
    const { rerender, unmount } = render(
      <CatalogueStoreProvider db={db} watchers={fake.watchers}>
        <Reader label="a" />
      </CatalogueStoreProvider>,
    )
    rerender(
      <CatalogueStoreProvider db={db} watchers={fake.watchers}>
        <Reader label="a" />
        <Reader label="b" />
      </CatalogueStoreProvider>,
    )
    expect(Object.values(fake.opened)).toEqual([1, 1, 1, 1, 1, 1])
    expect(await screen.findByText('b:loading')).toBeTruthy()
    act(() => fake.deliver('shops', [{ id: 's' }]))
    expect(screen.getByText('a:1')).toBeTruthy()
    expect(screen.getByText('b:1')).toBeTruthy()
    unmount()
    expect(Object.values(fake.closed)).toEqual([1, 1, 1, 1, 1, 1])
  })
})
