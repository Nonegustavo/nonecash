import { notifyLocalChange } from '../../db/events'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import type { Bill, BillPayment, Cents, DayKey, Expense, MonthKey } from '../../db/types'
import { invoiceMonth, monthOf, shiftMonth } from '../../lib/months'
import { billExpenseId, occurrences, paymentId, paysItself } from './logic'

/**
 * Marks a bill paid for a month: its payment and the expense it becomes, both with ids every device
 * gives the same, so paying on the phone and on the computer ends in one row.
 */
export async function payBill(bill: Bill, month: MonthKey, amountCents: Cents, paidOn: DayKey): Promise<void> {
  const card = bill.method === 'credit' && bill.cardId ? await db.cards.get(bill.cardId) : undefined
  const now = Date.now()
  const meta = { updatedAt: now, deleted: 0 as const, dirty: 1 as const }
  const payment: BillPayment = { id: paymentId(bill.id, month), billId: bill.id, month, paidOn, amountCents, ...meta }
  const expense: Expense = {
    id: billExpenseId(bill.id, month),
    date: paidOn,
    amountCents,
    description: bill.name,
    categoryId: bill.categoryId,
    method: card ? 'credit' : bill.method === 'credit' ? 'pix' : bill.method,
    cardId: card?.id,
    invoiceMonth: card ? invoiceMonth(paidOn, card) : undefined,
    source: 'manual',
    ...meta,
  }
  await db.transaction('rw', db.billPayments, db.expenses, async () => {
    await db.billPayments.put(payment)
    await db.expenses.put(expense)
  })
  notifyLocalChange()
}

/** Takes the payment back, and the expense it made. */
export async function unpayBill(billId: string, month: MonthKey): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.billPayments, db.expenses, async () => {
    await db.billPayments.update(paymentId(billId, month), { deleted: 1, updatedAt: now, dirty: 1 })
    await db.expenses.update(billExpenseId(billId, month), { deleted: 1, updatedAt: now, dirty: 1 })
  })
  notifyLocalChange()
}

/**
 * Bills that pay themselves (débito automático, a charge on a card) count as paid once their day comes,
 * this month and last. A payment taken back by hand (a deleted row) is left alone.
 */
export async function payAutomaticBills(today: DayKey): Promise<number> {
  const bills = alive(await db.bills.toArray()).filter(paysItself)
  let made = 0
  for (const month of [shiftMonth(monthOf(today), -1), monthOf(today)]) {
    for (const bill of bills) {
      const days = occurrences(bill, month)
      if (days.length === 0 || days[0] > today) continue
      if (await db.billPayments.get(paymentId(bill.id, month))) continue
      // Only from when the app is in use: a month before the first payment of anything isn't paid here.
      if (month < monthOf(today) && (await db.billPayments.count()) === 0) continue
      await payBill(bill, month, bill.amountCents * days.length, days[0])
      made++
    }
  }
  return made
}
