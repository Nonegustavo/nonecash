import { describe, expect, it } from 'vitest'
import type { Bank, Product, ProductBalance } from '../../db/types'
import { fgcGroups, goalSaved, isClosed, latestBalance, monthlyYieldCents, netWorthSeries } from './logic'

const meta = { updatedAt: 1, deleted: 0 as const, dirty: 0 as const }
const product = (id: string, bankId: string, over: Partial<Product> = {}): Product => ({ id, bankId, name: id, dailyLiquidity: true, acceptsContributions: true, ...meta, ...over })
const balance = (productId: string, date: string, balanceCents: number): ProductBalance => ({ id: `${productId}:${date}`, productId, date, balanceCents, ...meta })

const balances = [balance('a', '2026-10-31', 100000), balance('a', '2026-12-01', 120000), balance('b', '2026-11-15', 50000)]

describe('investments', () => {
  it('takes the newest balance up to a day', () => {
    expect(latestBalance(balances, 'a')?.balanceCents).toBe(120000)
    expect(latestBalance(balances, 'a', '2026-11-30')?.balanceCents).toBe(100000)
  })
  it('calls a product closed only when its newest balance is zero', () => {
    const list = [...balances, balance('c', '2026-06-01', 80000), balance('c', '2026-11-20', 0)]
    expect(isClosed(latestBalance(list, 'c'))).toBe(true)
    expect(isClosed(latestBalance(list, 'a'))).toBe(false)
    expect(isClosed(latestBalance(list, 'nenhum'))).toBe(false)
    // A balance typed again after the zero opens it again.
    expect(isClosed(latestBalance([...list, balance('c', '2026-12-05', 1000)], 'c'))).toBe(false)
    // The months before it closed still count in the patrimônio.
    const series = netWorthSeries([product('a', 'x'), product('c', 'x')], list, '2026-12', 3)
    expect(series.map((s) => s.cents)).toEqual([180000, 100000, 120000])
  })
  it('estimates a month of yield', () => {
    // 12% a year at 100% of the CDI is about 0.949% a month.
    expect(monthlyYieldCents(1_000_000, 12, { cdiRate: 100 })).toBe(9489)
    // Above the limit the rest pays less.
    expect(monthlyYieldCents(2_000_000, 12, { cdiRate: 100, cdiRateAbove: 0, maxInvestmentCents: 1_000_000 })).toBe(9489)
    expect(monthlyYieldCents(1000, undefined, {})).toBe(0)
  })
  it('groups the FGC by conglomerate', () => {
    const banks: Bank[] = [
      { id: 'x', name: 'Banco X', color: '', conglomerate: 'Grupo', ...meta },
      { id: 'y', name: 'Banco Y', color: '', conglomerate: 'grupo', ...meta },
    ]
    const groups = fgcGroups([product('a', 'x'), product('b', 'y')], balances, banks, 25_000_000)
    expect(groups).toHaveLength(1)
    expect(groups[0].totalCents).toBe(170000)
  })
  it('sums the products month by month and fills goals', () => {
    const series = netWorthSeries([product('a', 'x'), product('b', 'y')], balances, '2026-12', 3)
    expect(series.map((s) => s.cents)).toEqual([100000, 150000, 170000])
    expect(goalSaved({ productIds: ['a', 'b'] }, balances)).toBe(170000)
    expect(goalSaved({ savedCents: 5 }, balances)).toBe(5)
  })
})
