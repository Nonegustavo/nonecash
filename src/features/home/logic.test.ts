import { describe, expect, it } from 'vitest'
import type { Category } from '../../db/types'
import { dailyAverage, dailySpending, limitsUsage, niceCeil } from './logic'

describe('dailySpending', () => {
  it('adds up each day of the month and leaves out other months', () => {
    const days = dailySpending(
      [
        { date: '2026-02-01', amountCents: 1000 },
        { date: '2026-02-01', amountCents: 250 },
        { date: '2026-02-28', amountCents: 300 },
        { date: '2026-01-31', amountCents: 9999 },
      ],
      '2026-02',
    )
    expect(days).toHaveLength(28)
    expect(days[0]).toBe(1250)
    expect(days[27]).toBe(300)
    expect(days.reduce((s, d) => s + d, 0)).toBe(1550)
  })
})

describe('dailyAverage', () => {
  const days = [600, 0, 300, ...Array.from({ length: 28 }, () => 0)]

  it('counts the days gone by in the current month, today included', () => {
    expect(dailyAverage(days, '2026-12', '2026-12-03')).toBe(300)
  })

  it('counts the whole month once it is over', () => {
    expect(dailyAverage(days, '2026-12', '2027-01-10')).toBe(29)
  })

  it('is nothing for a month still to come', () => {
    expect(dailyAverage(days, '2027-02', '2026-12-03')).toBe(0)
  })
})

describe('niceCeil', () => {
  it('rounds up to 1, 2 or 5 times a power of ten reais', () => {
    expect(niceCeil(34000)).toBe(50000)
    expect(niceCeil(20000)).toBe(20000)
    expect(niceCeil(12345)).toBe(20000)
    expect(niceCeil(99)).toBe(100)
    expect(niceCeil(0)).toBe(100)
  })
})

describe('limitsUsage', () => {
  const category = (id: string, limit?: number, order = 0): Category => ({
    id,
    name: id,
    emoji: '•',
    order,
    monthlyLimitCents: limit,
    updatedAt: 0,
    deleted: 0,
    dirty: 0,
  })

  it('lists only categories with a limit, the nearest to it first', () => {
    const uses = limitsUsage(
      [
        { categoryId: 'a', amountCents: 500 },
        { categoryId: 'b', amountCents: 900 },
        { categoryId: 'c', amountCents: 100 },
      ],
      [category('a', 1000), category('b', 1000), category('c'), category('d', 2000)],
    )
    expect(uses.map((u) => [u.category.id, u.cents])).toEqual([
      ['b', 900],
      ['a', 500],
      ['d', 0],
    ])
  })
})
