import type { DayKey, MonthKey } from '../db/types'

const pad = (n: number) => String(n).padStart(2, '0')

export const monthOf = (day: DayKey): MonthKey => day.slice(0, 7)

export function shiftMonth(month: MonthKey, by: number): MonthKey {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + by
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

export const daysInMonth = (month: MonthKey): number => {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** The day `day` of a month, or its last day when the month is shorter (31 → 28 in February). */
export const dayOfMonth = (month: MonthKey, day: number): DayKey =>
  `${month}-${pad(Math.min(Math.max(1, day), daysInMonth(month)))}`

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "2026-12" -> "dezembro de 2026". */
export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} de ${y}`
}

/**
 * The invoice a card purchase is paid in, as its payment month: a purchase after the closing day goes to
 * the next invoice, and a card paid on a day before it closes pays each invoice the month after it closed.
 */
export function invoiceMonth(purchase: DayKey, card: { closingDay: number; paymentDay: number }): MonthKey {
  const day = Number(purchase.slice(8, 10))
  let closing = monthOf(purchase)
  if (day > card.closingDay) closing = shiftMonth(closing, 1)
  return card.paymentDay < card.closingDay ? shiftMonth(closing, 1) : closing
}
