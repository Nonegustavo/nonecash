import type { Bank, Cents, DayKey, Goal, MonthKey, Product, ProductBalance } from '../../db/types'
import { daysInMonth, shiftMonth } from '../../lib/months'

/** The last balance of a product on or before a day (the newest when no day is given). */
export function latestBalance(balances: ProductBalance[], productId: string, until?: DayKey): ProductBalance | undefined {
  let found: ProductBalance | undefined
  for (const b of balances) {
    if (b.deleted || b.productId !== productId || (until && b.date > until)) continue
    if (!found || b.date > found.date) found = b
  }
  return found
}

/** A product whose newest balance is zero or less is closed: it matured or was redeemed. One with no balance yet is not. */
export function isClosed(last: Pick<ProductBalance, 'balanceCents'> | undefined): boolean {
  return last !== undefined && last.balanceCents <= 0
}

/** Effective yield over a month for a balance, from the CDI a year and the product's percent of it. */
export function monthlyYieldCents(balanceCents: Cents, cdiAnnual: number | undefined, product: Pick<Product, 'cdiRate' | 'cdiRateAbove' | 'maxInvestmentCents'>): Cents {
  if (!cdiAnnual || balanceCents <= 0) return 0
  const monthly = (percentOfCdi: number) => (1 + (cdiAnnual / 100) * (percentOfCdi / 100)) ** (1 / 12) - 1
  const rate = product.cdiRate ?? 100
  const max = product.maxInvestmentCents
  if (max && product.cdiRateAbove !== undefined && balanceCents > max) {
    return Math.round(max * monthly(rate) + (balanceCents - max) * monthly(product.cdiRateAbove))
  }
  return Math.round(balanceCents * monthly(rate))
}

export interface FgcGroup {
  key: string
  name: string
  totalCents: Cents
  limitCents: Cents
}

/** What is invested per conglomerate (banks of one group share the FGC's guarantee), the biggest first. */
export function fgcGroups(products: Product[], balances: ProductBalance[], banks: Bank[], limitCents: Cents): FgcGroup[] {
  const groups = new Map<string, FgcGroup>()
  for (const p of products) {
    if (p.deleted) continue
    const balance = latestBalance(balances, p.id)?.balanceCents ?? 0
    if (balance <= 0) continue
    const bank = banks.find((b) => b.id === p.bankId && !b.deleted)
    const key = bank?.conglomerate?.trim().toLowerCase() || bank?.id || 'none'
    const name = bank?.conglomerate?.trim() || bank?.name || 'Sem banco'
    const group = groups.get(key) ?? { key, name, totalCents: 0, limitCents }
    group.totalCents += balance
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.totalCents - a.totalCents)
}

/** The sum of all products at the end of each month, the oldest first. */
export function netWorthSeries(products: Product[], balances: ProductBalance[], last: MonthKey, count: number): { month: MonthKey; cents: Cents }[] {
  const alive = products.filter((p) => !p.deleted)
  return Array.from({ length: count }, (_, i) => {
    const month = shiftMonth(last, i - count + 1)
    const end = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`
    return { month, cents: alive.reduce((sum, p) => sum + (latestBalance(balances, p.id, end)?.balanceCents ?? 0), 0) }
  })
}

/** How much of a goal is saved: the linked investments' balances, or what was typed. */
export function goalSaved(goal: Pick<Goal, 'productIds' | 'savedCents'>, balances: ProductBalance[]): Cents {
  if (goal.productIds?.length) return goal.productIds.reduce((sum, id) => sum + (latestBalance(balances, id)?.balanceCents ?? 0), 0)
  return goal.savedCents ?? 0
}
