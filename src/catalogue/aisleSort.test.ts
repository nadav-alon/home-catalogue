import { beforeEach, describe, expect, it } from 'vitest'
import { catalogue } from 'data-platform'
import { aisleSections, getChosenStoreIds, getSortByAisle, saveChosenStoreIds, saveSortByAisle, storesToSortBy, withUnplacedExtras } from './aisleSort.ts'
import type { AisleRecord } from './aisles.ts'
import type { ItemRecord } from './items.ts'
import type { StoreRecord } from './stores.ts'
import { grocery, pharmacy } from './testFixtures.ts'

beforeEach(() => {
  localStorage.clear()
})

function store(id: string, shop = grocery): StoreRecord {
  return { id: catalogue.storeId(id), name: id, shopId: shop.id, aisleOrder: [] }
}

describe('getSortByAisle', () => {
  it('is off when nothing is stored', () => {
    expect(getSortByAisle()).toBe(false)
  })

  it('returns what was saved', () => {
    saveSortByAisle(true)
    expect(getSortByAisle()).toBe(true)
    saveSortByAisle(false)
    expect(getSortByAisle()).toBe(false)
  })
})

describe('getChosenStoreIds', () => {
  it('is empty when nothing is stored', () => {
    expect(getChosenStoreIds().size).toBe(0)
  })

  it('returns what was saved', () => {
    saveChosenStoreIds(new Map([[grocery.id, catalogue.storeId('shufersal')]]))
    expect([...getChosenStoreIds()]).toEqual([[grocery.id, 'shufersal']])
  })

  it.each(['not json', '[1]', '"x"', '{"grocery":1}'])('is empty when the stored value is %s', (raw) => {
    localStorage.setItem('home-catalogue:chosen-stores', raw)
    expect(getChosenStoreIds().size).toBe(0)
  })
})

describe('storesToSortBy', () => {
  const osher = store('osher')
  const shufersal = store('shufersal')
  const none = new Map<catalogue.ShopId, catalogue.StoreId>()

  it('is empty when the toggle is off', () => {
    expect(storesToSortBy(false, [grocery], [osher], [], none).size).toBe(0)
  })

  it('uses the only Store of a Shop', () => {
    expect(storesToSortBy(true, [grocery], [osher], [], none).get(grocery.id)?.id).toBe(osher.id)
  })

  it('leaves out a Shop with no Store', () => {
    expect(storesToSortBy(true, [grocery, pharmacy], [osher], [], none).has(pharmacy.id)).toBe(false)
  })

  it('uses the chosen Store of a Shop with several, else the first', () => {
    const chosen = new Map([[grocery.id, shufersal.id]])
    expect(storesToSortBy(true, [grocery], [osher, shufersal], [], chosen).get(grocery.id)?.id).toBe(shufersal.id)
    expect(storesToSortBy(true, [grocery], [osher, shufersal], [], none).get(grocery.id)?.id).toBe(osher.id)
    expect(storesToSortBy(true, [grocery], [osher], [], chosen).get(grocery.id)?.id).toBe(osher.id)
  })

  it("narrows a Store's aisle order to the live Aisles", () => {
    const live = { id: catalogue.aisleId('live'), name: 'Live' } as AisleRecord
    const placing = { ...osher, aisleOrder: [catalogue.aisleId('deleted'), live.id] }
    expect(storesToSortBy(true, [grocery], [placing], [live], none).get(grocery.id)?.aisleOrder).toEqual([live.id])
  })
})

describe('aisleSections', () => {
  const dairy = { id: catalogue.aisleId('dairy'), name: 'Dairy' } as AisleRecord
  const itemIn = (aisleId?: catalogue.AisleId) => ({ aisleId }) as ItemRecord

  it('puts an Item whose Aisle has no record in the unplaced section rather than dropping it', () => {
    const orphan = itemIn(catalogue.aisleId('gone'))
    const milk = itemIn(dairy.id)
    const placing = { ...store('osher'), aisleOrder: [catalogue.aisleId('gone'), dairy.id] }
    expect(aisleSections([orphan, milk], placing, [dairy])).toEqual([
      { kind: 'aisle', aisle: dairy, items: [milk] },
      { kind: 'unplaced', items: [orphan] },
    ])
  })
})

describe('withUnplacedExtras', () => {
  it('adds a last unplaced section for extras when no Item is unplaced', () => {
    const sections = withUnplacedExtras([{ kind: 'aisle', aisle: { name: 'Dairy' } as AisleRecord, items: [] }], ['row'])
    expect(sections.map((s) => [s.kind, s.extras])).toEqual([['aisle', []], ['unplaced', ['row']]])
  })

  it('puts extras in the existing unplaced section', () => {
    const sections = withUnplacedExtras([{ kind: 'unplaced', items: [] }], ['row'])
    expect(sections.map((s) => [s.kind, s.extras])).toEqual([['unplaced', ['row']]])
  })
})
