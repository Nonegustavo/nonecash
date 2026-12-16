import type { Category, Cents, DayKey, Expense, MonthKey } from '../../db/types'
import { daysInMonth, monthOf } from '../../lib/months'
import { byCategory } from '../expenses/logic'

/** What was spent on each day of a month (index 0 is day 1), by the day of the purchase. */
export function dailySpending(expenses: Pick<Expense, 'date' | 'amountCents'>[], month: MonthKey): Cents[] {
  const days: Cents[] = Array.from({ length: daysInMonth(month) }, () => 0)
  for (const e of expenses) {
    if (monthOf(e.date) !== month) continue
    days[Number(e.date.slice(8, 10)) - 1] += e.amountCents
  }
  return days
}

/**
 * The average day of a month: over the days gone by in the month of today (today included), over the
 * whole month for one that is over, nothing for one still to come.
 */
export function dailyAverage(days: Cents[], month: MonthKey, today: DayKey): Cents {
  const current = monthOf(today)
  if (month > current) return 0
  const count = month === current ? Math.min(Number(today.slice(8, 10)), days.length) : days.length
  const sum = days.slice(0, count).reduce((s, d) => s + d, 0)
  return count > 0 ? Math.round(sum / count) : 0
}

/** The top of a chart's scale: the first round value (1, 2 or 5 times a power of ten reais) at or above `cents`. */
export function niceCeil(cents: Cents): Cents {
  if (cents <= 0) return 100
  const reais = cents / 100
  const power = 10 ** Math.floor(Math.log10(reais))
  const step = [1, 2, 5, 10].find((k) => k * power >= reais) ?? 10
  return Math.round(step * power * 100)
}

export interface LimitUse {
  category: Category
  cents: Cents
  limitCents: Cents
}

/** The categories with a monthly limit and what went to each in the month, the nearest to the limit first. */
export function limitsUsage(expenses: Pick<Expense, 'categoryId' | 'amountCents'>[], categories: Category[]): LimitUse[] {
  const spent = new Map(byCategory(expenses).map(({ categoryId, cents }) => [categoryId, cents]))
  return categories
    .filter((category) => !category.deleted && (category.monthlyLimitCents ?? 0) > 0)
    .map((category) => ({ category, cents: spent.get(category.id) ?? 0, limitCents: category.monthlyLimitCents! }))
    .sort((a, b) => b.cents / b.limitCents - a.cents / a.limitCents || a.category.order - b.category.order)
}
