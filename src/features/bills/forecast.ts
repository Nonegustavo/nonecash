import type { Bill, BillPayment, Cents, Expense, MonthKey } from '../../db/types'
import { shiftMonth } from '../../lib/months'
import { monthCounted } from '../expenses/logic'
import { billExpenseId, billsOfMonth } from './logic'

export interface MonthAhead {
  month: MonthKey
  /** Installments and other card purchases already in that month's invoices. */
  installmentsCents: Cents
  /** Recurring bills and subscriptions that fall in it and aren't paid yet. */
  billsCents: Cents
  totalCents: Cents
}

/**
 * What the next months already have committed: the installments in their invoices and the bills that
 * will come. A bill already paid (its expense is in the month) isn't counted twice.
 */
export function monthsAhead(expenses: Expense[], bills: Bill[], payments: BillPayment[], from: MonthKey, count: number): MonthAhead[] {
  return Array.from({ length: count }, (_, i) => {
    const month = shiftMonth(from, i)
    const rows = expenses.filter((e) => !e.deleted && monthCounted(e) === month)
    const billItems = billsOfMonth(bills, payments, month).filter((item) => !item.payment)
    const paidIds = new Set(rows.map((e) => e.id))
    const billsCents = billItems.filter((item) => !paidIds.has(billExpenseId(item.bill.id, month))).reduce((s, item) => s + item.amountCents, 0)
    const installmentsCents = rows.reduce((s, e) => s + e.amountCents, 0)
    return { month, installmentsCents, billsCents, totalCents: installmentsCents + billsCents }
  })
}
