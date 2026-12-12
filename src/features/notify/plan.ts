import type { Bill, BillPayment, Category, Cents, DayKey, Expense, NotifySettings, Product, ProductBalance } from '../../db/types'
import { dayRange, formatDay, shiftDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthOf } from '../../lib/months'
import { byCategory } from '../expenses/logic'
import { latestBalance } from '../invest/logic'
import { billsOfMonth, paysItself } from '../bills/logic'

/** A reminder to put on the phone: `key` names it the same way on every run. */
export interface PlannedNote {
  key: string
  title: string
  body: string
  /** The day it shows, at REMIND_HOUR; undefined shows it now. */
  day?: DayKey
  /** For a bill: the button "Paguei" marks this one paid. */
  bill?: { billId: string; month: string; amountCents: Cents }
}

export const REMIND_HOUR = 9
/** How far ahead reminders go on the phone; the app reschedules each time it opens. */
export const HORIZON_DAYS = 35
const MATURITY_NOTICE_DAYS = 7
/** Share of a category's limit that raises the warning. */
export const LIMIT_SHARE = 0.8

const on = (flag: boolean | undefined) => flag !== false

interface PlanInput {
  today: DayKey
  notify?: NotifySettings
  bills: Bill[]
  payments: BillPayment[]
  products: Product[]
  balances: ProductBalance[]
  categories: Category[]
  monthRows: Expense[]
}

/** Everything that should be waiting on the phone, from today on. */
export function planNotes(input: PlanInput): PlannedNote[] {
  const { today, notify } = input
  const notes: PlannedNote[] = []
  const last = shiftDay(today, HORIZON_DAYS)

  if (on(notify?.bills)) {
    const months = [...new Set(dayRange(today, last).map(monthOf))]
    for (const month of months) {
      for (const item of billsOfMonth(input.bills, input.payments, month)) {
        if (item.payment || paysItself(item.bill)) continue
        const what = `${item.bill.name}${item.bill.estimated ? ' (estimado)' : ''}: ${formatMoney(item.amountCents)}`
        const bill = { billId: item.bill.id, month, amountCents: item.amountCents }
        const eve = shiftDay(item.due, -1)
        if (eve >= today && eve <= last)
          notes.push({ key: `bill:${item.bill.id}:${month}:eve`, title: 'Conta vence amanhã', body: what, day: eve, bill })
        if (item.due >= today && item.due <= last)
          notes.push({ key: `bill:${item.bill.id}:${month}:due`, title: 'Conta vence hoje', body: what, day: item.due, bill })
      }
    }
  }

  if (on(notify?.maturities)) {
    for (const product of input.products) {
      if (product.deleted || !product.maturityDate || product.maturityDate < today) continue
      const day = shiftDay(product.maturityDate, -MATURITY_NOTICE_DAYS)
      const balance = latestBalance(input.balances, product.id)
      const amount = balance ? ` com ${formatMoney(balance.balanceCents)}` : ''
      notes.push({
        key: `maturity:${product.id}:${product.maturityDate}`,
        title: 'Investimento vence em breve',
        body: `${product.name} vence ${formatDay(product.maturityDate, "d 'de' MMMM")}${amount}.`,
        day: day < today ? today : day,
      })
    }
  }

  if (on(notify?.limits)) {
    const spent = new Map(byCategory(input.monthRows).map((row) => [row.categoryId, row.cents]))
    for (const category of input.categories) {
      const limit = category.monthlyLimitCents
      const cents = spent.get(category.id) ?? 0
      if (category.deleted || !limit || cents < limit * LIMIT_SHARE) continue
      const over = cents >= limit
      notes.push({
        key: `limit:${category.id}:${monthOf(today)}:${over ? 'over' : 'near'}`,
        title: over ? `${category.emoji} ${category.name} passou do limite` : `${category.emoji} ${category.name} perto do limite`,
        body: `${formatMoney(cents)} de ${formatMoney(limit)} neste mês.`,
      })
    }
  }

  return notes
}

/** A whole number id for a key, as the phone wants: the same key always gives the same id. */
export function noteId(key: string): number {
  let hash = 0
  for (let i = 0; i < key.length; i++) hash = (Math.imul(hash, 31) + key.charCodeAt(i)) | 0
  // Kept positive and clear of small ids other code could use.
  return 1_000_000 + (Math.abs(hash) % 1_000_000_000)
}
