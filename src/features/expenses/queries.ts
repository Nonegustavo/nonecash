import { useLiveQuery } from 'dexie-react-hooks'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import type { Cents, Expense, MonthKey } from '../../db/types'
import { shiftMonth } from '../../lib/months'
import { byCategory, inMonth, total } from './logic'

/** The month's expenses: card rows by their invoice, the rest by the day of the purchase. */
export async function monthExpenses(month: MonthKey): Promise<Expense[]> {
  // A card purchase can sit in an invoice up to two months after its day; installments, much later.
  const [byDate, byInvoice] = await Promise.all([
    db.expenses.where('date').between(`${shiftMonth(month, -2)}-01`, `${month}-31`, true, true).toArray(),
    db.expenses.where('invoiceMonth').equals(month).toArray(),
  ])
  const unique = new Map([...byDate, ...byInvoice].map((e) => [e.id, e]))
  return inMonth(alive([...unique.values()]), month).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
}

export interface Average {
  /** The average month, over the months before that have anything. */
  totalCents: Cents
  byCategory: Map<string | undefined, Cents>
  months: number
}

/** The average of the (up to) three months before `month` that have expenses. */
export async function averageBefore(month: MonthKey, count = 3): Promise<Average> {
  const months = (await Promise.all(Array.from({ length: count }, (_, i) => monthExpenses(shiftMonth(month, -i - 1))))).filter((rows) => rows.length > 0)
  const sums = new Map<string | undefined, Cents>()
  for (const rows of months) for (const { categoryId, cents } of byCategory(rows)) sums.set(categoryId, (sums.get(categoryId) ?? 0) + cents)
  const n = months.length
  return {
    months: n,
    totalCents: n ? Math.round(months.reduce((s, rows) => s + total(rows), 0) / n) : 0,
    byCategory: new Map([...sums].map(([k, v]) => [k, Math.round(v / n)])),
  }
}

export const useMonthExpenses = (month: MonthKey): Expense[] | undefined => useLiveQuery(() => monthExpenses(month), [month])
export const useAverageBefore = (month: MonthKey): Average | undefined => useLiveQuery(() => averageBefore(month), [month])
