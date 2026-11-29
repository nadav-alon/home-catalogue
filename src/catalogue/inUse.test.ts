import { describe, expect, it } from 'vitest'
import { inUseMessage } from './inUse.ts'

describe('inUseMessage', () => {
  const item = { singular: 'Item', plural: 'Items' }

  it('counts in the plural', () => {
    expect(inUseMessage(4, item)).toBe('Used by 4 Items, so it cannot be deleted.')
  })

  it('counts in the singular for one', () => {
    expect(inUseMessage(1, item)).toBe('Used by 1 Item, so it cannot be deleted.')
  })
})
