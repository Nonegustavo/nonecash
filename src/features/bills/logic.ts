import type { Bill, BillPayment, Cents, DayKey, DueRule, MonthKey, Payday, Settings } from '../../db/types'
import { daysBetween, shiftDay } from '../../lib/dates'
import { businessDayOnOrBefore, nthBusinessDay } from '../../lib/businessDays'
import { dayOfMonth, monthOf, shiftMonth } from '../../lib/months'

/** The day a rule falls on in a month. */
export function ruleDay(rule: DueRule, month: MonthKey): DayKey {
  return rule.kind === 'businessDay' ? nthBusinessDay(month, rule.n) : dayOfMonth(month, rule.day)
}

/** The next day a rule falls on, today included. */
export function nextRuleDay(rule: DueRule, today: DayKey): DayKey {
  const here = ruleDay(rule, monthOf(today))
  return here >= today ? here : ruleDay(rule, shiftMonth(monthOf(today), 1))
}

export function ruleLabel(rule: DueRule): string {
  return rule.kind === 'businessDay' ? `${rule.n}º dia útil` : `dia ${rule.day}`
}

/**
 * The salary's payments. Settings saved before there could be more than one have a single `payday` and
 * `netSalaryCents`: they read as one payment, so nothing has to be rewritten for them to keep working.
 */
export function paydaysOf(settings: Pick<Settings, 'paydays' | 'payday' | 'netSalaryCents'>): Payday[] {
  if (settings.paydays) return settings.paydays
  if (settings.payday) return [{ id: 'salario', amountCents: settings.netSalaryCents, rule: settings.payday }]
  return []
}

/** The day a payment of the salary falls on in a month, moved back to a business day when it asks for it. */
export function paydayDay(payday: Payday, month: MonthKey): DayKey {
  const day = ruleDay(payday.rule, month)
  return payday.rule.kind === 'day' && payday.previousBusinessDay ? businessDayOnOrBefore(day) : day
}

export function paydayLabel(payday: Payday): string {
  return payday.rule.kind === 'day' && payday.previousBusinessDay ? `${ruleLabel(payday.rule)} ou o dia útil antes` : ruleLabel(payday.rule)
}

/** A payment as typed in the form: the day is still text. */
export interface PaydayDraft {
  id: string
  cents: Cents
  kind: DueRule['kind']
  n: string
  previousBusinessDay: boolean
}

/** A typed payment as it is saved, with the day kept inside the month (1 to 31, or 1st to 23rd business day). */
export function paydayFromDraft(draft: PaydayDraft): Payday {
  const value = Math.min(draft.kind === 'day' ? 31 : 23, Math.max(1, Math.floor(Number(draft.n)) || 1))
  const rule: DueRule = draft.kind === 'day' ? { kind: 'day', day: value } : { kind: 'businessDay', n: value }
  return {
    id: draft.id,
    ...(draft.cents > 0 && { amountCents: draft.cents }),
    rule,
    ...(draft.kind === 'day' && draft.previousBusinessDay && { previousBusinessDay: true }),
  }
}

export interface PaydayOn {
  day: DayKey
  /** Everything that falls on that day (two payments on one day add up). */
  amountCents: Cents
  paydays: Payday[]
}

/** The next days the salary falls on, today included, soonest first. */
export function upcomingPaydays(paydays: Payday[], today: DayKey, count = 2): PaydayOn[] {
  const byDay = new Map<DayKey, PaydayOn>()
  // Three months: a payment early in a month can move back into the month before it.
  for (const month of [0, 1, 2].map((k) => shiftMonth(monthOf(today), k))) {
    for (const payday of paydays) {
      const day = paydayDay(payday, month)
      if (day < today) continue
      const on = byDay.get(day) ?? { day, amountCents: 0, paydays: [] }
      on.amountCents += payday.amountCents ?? 0
      on.paydays.push(payday)
      byDay.set(day, on)
    }
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(0, count)
}

/** The next day the salary falls on, today included. */
export const nextPayday = (paydays: Payday[], today: DayKey): PaydayOn | undefined => upcomingPaydays(paydays, today, 1)[0]

const monthsBetween = (from: MonthKey, to: MonthKey): number => {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}

type Schedule = Pick<Bill, 'recurrence' | 'start' | 'end' | 'count' | 'businessDay'>

/** When a monthly bill falls in a month it occurs in. */
const monthlyDay = (bill: Schedule, month: MonthKey): DayKey =>
  bill.businessDay ? nthBusinessDay(month, bill.businessDay) : dayOfMonth(month, bill.recurrence.freq === 'monthly' ? bill.recurrence.dayOfMonth : 1)

/** The days a bill falls on in a month: none, one, or several for a weekly one. */
export function occurrences(bill: Schedule, month: MonthKey): DayKey[] {
  const interval = Math.max(1, bill.recurrence.interval || 1)
  const inRange = (day: DayKey, index: number) => day >= bill.start && (!bill.end || day <= bill.end) && (!bill.count || index < bill.count)
  if (bill.recurrence.freq === 'monthly') {
    const k = monthsBetween(monthOf(bill.start), month)
    if (k < 0 || k % interval !== 0) return []
    const day = monthlyDay(bill, month)
    // When the first month's day came before the start, that month had none, and the count starts after.
    const skipped = monthlyDay(bill, monthOf(bill.start)) < bill.start ? 1 : 0
    return inRange(day, k / interval - skipped) ? [day] : []
  }
  const step = 7 * interval
  const first = `${month}-01`
  const offset = Math.max(0, Math.ceil(daysBetween(bill.start, first) / step))
  const days: DayKey[] = []
  for (let i = offset; ; i++) {
    const day = shiftDay(bill.start, i * step)
    if (monthOf(day) > month) break
    if (monthOf(day) === month && inRange(day, i)) days.push(day)
    if (bill.end && day > bill.end) break
  }
  return days
}

export const paymentId = (billId: string, month: MonthKey): string => `${billId}:${month}`
/** The expense a paid bill becomes: the same id on every device, so they converge. */
export const billExpenseId = (billId: string, month: MonthKey): string => `bill:${billId}:${month}`

export interface MonthBill {
  bill: Bill
  /** The first day it falls on in the month. */
  due: DayKey
  days: DayKey[]
  amountCents: Cents
  payment?: BillPayment
}

/** The bills that fall in a month, by due day, with their payment if there is one. */
export function billsOfMonth(bills: Bill[], payments: BillPayment[], month: MonthKey): MonthBill[] {
  const paid = new Map(payments.filter((p) => !p.deleted).map((p) => [p.id, p]))
  return bills
    .filter((bill) => !bill.deleted)
    .flatMap((bill) => {
      const days = occurrences(bill, month)
      if (days.length === 0) return []
      const payment = paid.get(paymentId(bill.id, month))
      return [{ bill, due: days[0], days, amountCents: payment?.amountCents ?? bill.amountCents * days.length, payment }]
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.bill.name.localeCompare(b.bill.name, 'pt-BR'))
}

export type BillState = 'paid' | 'late' | 'today' | 'soon' | 'later'

export function billState(item: Pick<MonthBill, 'due' | 'payment'>, today: DayKey): BillState {
  if (item.payment) return 'paid'
  if (item.due < today) return 'late'
  if (item.due === today) return 'today'
  return daysBetween(today, item.due) <= 3 ? 'soon' : 'later'
}

/** Paid by itself: débito automático or a charge on a card. */
export const paysItself = (bill: Pick<Bill, 'autoDebit' | 'method'>): boolean => Boolean(bill.autoDebit) || bill.method === 'credit'

export interface UntilPayday {
  payday: DayKey
  /** Unpaid bills of this month (late ones too) up to the day before the payday. */
  items: MonthBill[]
  totalCents: Cents
}

/** What is still to pay before the next salary, over this month and the next. */
export function untilPayday(bills: Bill[], payments: BillPayment[], today: DayKey, payday: DayKey): UntilPayday {
  const month = monthOf(today)
  // Only this month and the next: a bill of a month before the app was in use isn't late.
  const months = [month, ...(monthOf(payday) > month ? [shiftMonth(month, 1)] : [])]
  const items = months
    .flatMap((m) => billsOfMonth(bills, payments, m))
    .filter((item) => !item.payment && !paysItself(item.bill) && item.due < payday)
  return { payday, items, totalCents: items.reduce((sum, item) => sum + item.amountCents, 0) }
}
