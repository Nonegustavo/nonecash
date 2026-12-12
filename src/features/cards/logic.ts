import type { Card, Cents, DayKey, Expense, MonthKey } from '../../db/types'
import { dayOfMonth, invoiceMonth, shiftMonth } from '../../lib/months'

type Days = Pick<Card, 'closingDay' | 'paymentDay'>

/** When the invoice paid in `month` closes and is due. */
export function invoiceDates(card: Days, month: MonthKey): { closing: DayKey; due: DayKey } {
  const closingMonth = card.paymentDay < card.closingDay ? shiftMonth(month, -1) : month
  return { closing: dayOfMonth(closingMonth, card.closingDay), due: dayOfMonth(month, card.paymentDay) }
}

/** The invoice a purchase made today goes to: the open one. */
export const openInvoice = (card: Days, today: DayKey): MonthKey => invoiceMonth(today, card)

export type InvoiceState = 'open' | 'closed' | 'due' | 'past'

export function invoiceState(card: Days, month: MonthKey, today: DayKey): InvoiceState {
  const { closing, due } = invoiceDates(card, month)
  if (today <= closing) return 'open'
  if (today < due) return 'closed'
  return today === due ? 'due' : 'past'
}

/** The rows of a card's invoice. */
export const invoiceRows = (expenses: Expense[], cardId: string, month: MonthKey): Expense[] =>
  expenses.filter((e) => !e.deleted && e.method === 'credit' && e.cardId === cardId && e.invoiceMonth === month)

export const sum = (rows: { amountCents: Cents }[]): Cents => rows.reduce((s, r) => s + r.amountCents, 0)
