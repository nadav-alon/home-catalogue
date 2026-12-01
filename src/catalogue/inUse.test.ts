import { describe, expect, it } from 'vitest'
import { inUseBreakdownMessage, inUseMessage } from './inUse.ts'

describe('inUseMessage', () => {
  const item = { singular: 'Item', plural: 'Items' }

  it('counts in the plural', () => {
    expect(inUseMessage(4, item)).toBe('Used by 4 Items, so it cannot be deleted.')
  })

  it('counts in the singular for one', () => {
    expect(inUseMessage(1, item)).toBe('Used by 1 Item, so it cannot be deleted.')
  })
})

describe('inUseBreakdownMessage', () => {
  const category = { singular: 'Category', plural: 'Categories' }
  const item = { singular: 'Item', plural: 'Items' }

  it('names a single kind with its count', () => {
    expect(inUseBreakdownMessage([{ count: 1, noun: category }, { count: 0, noun: item }])).toBe('Used by 1 Category, so it cannot be deleted.')
  })

  it('names both kinds with their counts', () => {
    expect(inUseBreakdownMessage([{ count: 2, noun: category }, { count: 1, noun: item }])).toBe('Used by 2 Categories and 1 Item, so it cannot be deleted.')
  })
})
