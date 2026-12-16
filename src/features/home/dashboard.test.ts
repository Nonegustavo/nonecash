import { describe, expect, it } from 'vitest'
import {
  BLOCK_KINDS,
  DEFAULT_DASHBOARD,
  addBlock,
  availableBlocks,
  moveBlock,
  readDashboard,
  removeBlock,
  resizeBlock,
  sameDashboard,
  shiftBlock,
  storeDashboard,
  type DashboardBlock,
} from './dashboard'

const kinds = (blocks: DashboardBlock[]) => blocks.map((block) => block.kind)

const three: DashboardBlock[] = [
  { kind: 'gasto', size: 'p' },
  { kind: 'pagar', size: 'p' },
  { kind: 'grafico', size: 'g' },
]

describe('readDashboard', () => {
  it('gives the default dashboard when nothing is stored', () => {
    expect(readDashboard(undefined)).toEqual(DEFAULT_DASHBOARD)
    expect(readDashboard('nonsense')).toEqual(DEFAULT_DASHBOARD)
  })

  it('does not hand out the default list itself, which an edit would change', () => {
    expect(readDashboard(undefined)).not.toBe(DEFAULT_DASHBOARD)
    expect(readDashboard(undefined)[0]).not.toBe(DEFAULT_DASHBOARD[0])
  })

  it('keeps an empty dashboard empty', () => {
    expect(readDashboard([])).toEqual([])
  })

  it('drops unknown kinds, repeats and entries that are not blocks, and mends a bad size', () => {
    const stored = [
      { kind: 'limites', size: 'g' },
      { kind: 'futuro', size: 'p' },
      null,
      'gasto',
      { kind: 'limites', size: 'p' },
      { kind: 'gasto', size: 'enorme' },
      { size: 'm' },
    ]
    expect(readDashboard(stored)).toEqual([
      { kind: 'limites', size: 'g' },
      { kind: 'gasto', size: 'p' },
    ])
  })
})

describe('storeDashboard', () => {
  it('stores the blocks as they are', () => {
    expect(storeDashboard(three, undefined)).toEqual(three)
  })

  it('keeps, at the end, the blocks of a newer version of the app', () => {
    const stored = [{ kind: 'gasto', size: 'p' }, { kind: 'futuro', size: 'm' }, { kind: 'outro' }, 7]
    expect(storeDashboard([{ kind: 'pagar', size: 'g' }], stored)).toEqual([
      { kind: 'pagar', size: 'g' },
      { kind: 'futuro', size: 'm' },
      { kind: 'outro', size: 'p' },
    ])
  })

  it('takes out nothing but what was removed: a block removed here does not come back', () => {
    const stored = storeDashboard(three, undefined)
    expect(readDashboard(storeDashboard(removeBlock(readDashboard(stored), 'pagar'), stored))).toEqual([three[0], three[2]])
  })
})

describe('addBlock', () => {
  it('puts a block at the end in its usual size', () => {
    expect(addBlock(three, 'limites').at(-1)).toEqual({ kind: 'limites', size: 'm' })
  })

  it('puts a block where it was dropped', () => {
    expect(kinds(addBlock(three, 'fatura', 1))).toEqual(['gasto', 'fatura', 'pagar', 'grafico'])
    expect(kinds(addBlock(three, 'fatura', -5))[0]).toBe('fatura')
    expect(kinds(addBlock(three, 'fatura', 99)).at(-1)).toBe('fatura')
  })

  it('never adds the same block twice', () => {
    expect(addBlock(three, 'gasto')).toEqual(three)
  })

  it('does not change the list it was given', () => {
    const copy = structuredClone(three)
    addBlock(three, 'limites', 0)
    expect(three).toEqual(copy)
  })
})

describe('removeBlock, resizeBlock', () => {
  it('takes a block out', () => {
    expect(kinds(removeBlock(three, 'pagar'))).toEqual(['gasto', 'grafico'])
  })

  it('changes the size of one block only', () => {
    expect(resizeBlock(three, 'pagar', 'g')).toEqual([three[0], { kind: 'pagar', size: 'g' }, three[2]])
  })
})

describe('moveBlock, shiftBlock', () => {
  it('moves a block to another place', () => {
    expect(kinds(moveBlock(three, 'grafico', 0))).toEqual(['grafico', 'gasto', 'pagar'])
    expect(kinds(moveBlock(three, 'gasto', 2))).toEqual(['pagar', 'grafico', 'gasto'])
    expect(kinds(moveBlock(three, 'gasto', 99))).toEqual(['pagar', 'grafico', 'gasto'])
  })

  it('leaves the list alone for a block that is not on it', () => {
    expect(moveBlock(three, 'limites', 0)).toEqual(three)
  })

  it('moves one place up or down, and stays at the ends', () => {
    expect(kinds(shiftBlock(three, 'pagar', -1))).toEqual(['pagar', 'gasto', 'grafico'])
    expect(kinds(shiftBlock(three, 'pagar', 1))).toEqual(['gasto', 'grafico', 'pagar'])
    expect(shiftBlock(three, 'gasto', -1)).toEqual(three)
    expect(shiftBlock(three, 'grafico', 1)).toEqual(three)
  })
})

describe('availableBlocks, sameDashboard', () => {
  it('lists the blocks not on the dashboard, in the drawer order', () => {
    expect(availableBlocks(three)).toEqual(BLOCK_KINDS.filter((kind) => !['gasto', 'pagar', 'grafico'].includes(kind)))
    expect(availableBlocks([])).toEqual(BLOCK_KINDS)
  })

  it('tells an arrangement that changed', () => {
    expect(sameDashboard(three, structuredClone(three))).toBe(true)
    expect(sameDashboard(three, resizeBlock(three, 'gasto', 'm'))).toBe(false)
    expect(sameDashboard(three, shiftBlock(three, 'pagar', 1))).toBe(false)
  })
})
