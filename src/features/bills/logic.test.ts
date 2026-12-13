import { describe, expect, it } from 'vitest'
import type { Bill, BillPayment, Payday } from '../../db/types'
import { billsOfMonth, billState, nextPayday, nextRuleDay, occurrences, paydayDay, paydayFromDraft, paydaysOf, ruleDay, untilPayday, upcomingPaydays } from './logic'

const meta = { updatedAt: 1, deleted: 0 as const, dirty: 0 as const }
const bill = (over: Partial<Bill>): Bill => ({
  id: 'b',
  name: 'Aluguel',
  amountCents: 150000,
  method: 'pix',
  recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 10 },
  start: '2026-01-10',
  ...meta,
  ...over,
})

describe('occurrences', () => {
  it('falls on its day each month from the start', () => {
    expect(occurrences(bill({}), '2026-12')).toEqual(['2026-12-10'])
    expect(occurrences(bill({}), '2025-12')).toEqual([])
    expect(occurrences(bill({ recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 31 } }), '2027-02')).toEqual(['2027-02-28'])
  })
  it('respects the interval, the end and the count', () => {
    const quarterly = bill({ recurrence: { freq: 'monthly', interval: 3, dayOfMonth: 10 } })
    expect(occurrences(quarterly, '2026-04')).toEqual(['2026-04-10'])
    expect(occurrences(quarterly, '2026-05')).toEqual([])
    expect(occurrences(bill({ end: '2026-06-30' }), '2026-07')).toEqual([])
    expect(occurrences(bill({ count: 3 }), '2026-03')).toEqual(['2026-03-10'])
    expect(occurrences(bill({ count: 3 }), '2026-04')).toEqual([])
    // Started after the day: the first month has none, and the count starts the month after.
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-01')).toEqual([])
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-03')).toEqual(['2026-03-10'])
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-04')).toEqual([])
  })
  it('can fall on a business day', () => {
    expect(occurrences(bill({ businessDay: 5 }), '2027-01')).toEqual(['2027-01-08'])
  })
  it('repeats weekly', () => {
    const weekly = bill({ recurrence: { freq: 'weekly', interval: 1 }, start: '2026-12-01' })
    expect(occurrences(weekly, '2026-12')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
    expect(occurrences(weekly, '2027-01')[0]).toBe('2027-01-05')
    expect(occurrences(bill({ recurrence: { freq: 'weekly', interval: 2 }, start: '2026-12-01' }), '2026-12')).toHaveLength(3)
  })
})

describe('months of bills', () => {
  const payments: BillPayment[] = [{ id: 'b:2026-12', billId: 'b', month: '2026-12', paidOn: '2026-12-09', amountCents: 149000, ...meta }]
  it('lists the month with payments and states', () => {
    const [item] = billsOfMonth([bill({})], payments, '2026-12')
    expect(item).toMatchObject({ due: '2026-12-10', amountCents: 149000 })
    expect(billState(item, '2026-12-12')).toBe('paid')
    const [next] = billsOfMonth([bill({})], payments, '2027-01')
    expect(billState(next, '2027-01-08')).toBe('soon')
    expect(billState(next, '2027-01-11')).toBe('late')
  })
  it('sums what is left before the salary, leaving out what pays itself', () => {
    const bills = [bill({}), bill({ id: 'luz', name: 'Luz', amountCents: 20000, recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 20 } }), bill({ id: 'net', autoDebit: true, recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 15 } })]
    const left = untilPayday(bills, payments, '2026-12-12', '2027-01-08')
    expect(left.items.map((i) => i.bill.id)).toEqual(['luz'])
    expect(left.totalCents).toBe(20000)
  })
})

describe('rules', () => {
  it('finds the day and the next one', () => {
    expect(ruleDay({ kind: 'day', day: 5 }, '2026-12')).toBe('2026-12-05')
    expect(nextRuleDay({ kind: 'day', day: 5 }, '2026-12-12')).toBe('2027-01-05')
    expect(nextRuleDay({ kind: 'businessDay', n: 5 }, '2026-12-07')).toBe('2026-12-07')
  })
})

describe('paydays', () => {
  const fifth: Payday = { id: 'a', amountCents: 300000, rule: { kind: 'day', day: 5 }, previousBusinessDay: true }
  const fifteenth: Payday = { id: 'b', amountCents: 200000, rule: { kind: 'day', day: 15 }, previousBusinessDay: true }

  it('moves a day that is not a business day back to the one before it', () => {
    // Saturday the 5th → Friday the 4th; Sunday the 5th → Friday the 3rd.
    expect(paydayDay(fifth, '2026-12')).toBe('2026-12-04')
    expect(paydayDay(fifth, '2027-09')).toBe('2027-09-03')
    // Monday the 15th of November is a national holiday.
    expect(paydayDay(fifteenth, '2027-11')).toBe('2027-11-12')
    // A business day stays where it is, and without the option the day never moves.
    expect(paydayDay(fifteenth, '2026-12')).toBe('2026-12-15')
    expect(paydayDay({ ...fifth, previousBusinessDay: false }, '2026-12')).toBe('2026-12-05')
    // The n-th business day is one already.
    expect(paydayDay({ id: 'c', rule: { kind: 'businessDay', n: 5 }, previousBusinessDay: true }, '2027-01')).toBe('2027-01-08')
  })

  it('can move back into the month before', () => {
    const first: Payday = { id: 'c', rule: { kind: 'day', day: 1 }, previousBusinessDay: true }
    expect(paydayDay(first, '2026-11')).toBe('2026-10-30')
    expect(nextPayday([first], '2026-10-29')?.day).toBe('2026-10-30')
    expect(nextPayday([first], '2026-10-31')?.day).toBe('2026-12-01')
  })

  it('finds the next payment and its amount', () => {
    expect(upcomingPaydays([fifth, fifteenth], '2026-12-03')).toEqual([
      { day: '2026-12-04', amountCents: 300000, paydays: [fifth] },
      { day: '2026-12-15', amountCents: 200000, paydays: [fifteenth] },
    ])
    // Paid on Friday the 4th: on Saturday the 5th the next one is the 15th.
    expect(nextPayday([fifth, fifteenth], '2026-12-05')).toEqual({ day: '2026-12-15', amountCents: 200000, paydays: [fifteenth] })
    expect(upcomingPaydays([fifth, fifteenth], '2026-12-16').map((p) => p.day)).toEqual(['2027-01-05', '2027-01-15'])
    expect(nextPayday([], '2026-12-16')).toBeUndefined()
  })

  it('adds up two payments on the same day', () => {
    const other: Payday = { id: 'd', amountCents: 5000, rule: { kind: 'day', day: 4 } }
    expect(nextPayday([fifth, other], '2026-12-01')).toMatchObject({ day: '2026-12-04', amountCents: 305000 })
  })

  it('counts the bills until the next payment', () => {
    const bills = [bill({}), bill({ id: 'luz', name: 'Luz', amountCents: 20000, recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 12 } })]
    const next = nextPayday([fifth, fifteenth], '2026-12-05')!
    const left = untilPayday(bills, [], '2026-12-05', next.day)
    expect(left.items.map((i) => i.bill.id)).toEqual(['b', 'luz'])
  })

  it('reads the old single salary as one payment', () => {
    expect(paydaysOf({ payday: { kind: 'businessDay', n: 5 }, netSalaryCents: 500000 })).toEqual([{ id: 'salario', amountCents: 500000, rule: { kind: 'businessDay', n: 5 } }])
    expect(paydaysOf({ netSalaryCents: 500000 })).toEqual([])
    expect(paydaysOf({ paydays: [fifth], payday: { kind: 'day', day: 10 } })).toEqual([fifth])
    expect(paydaysOf({ paydays: [], payday: { kind: 'day', day: 10 } })).toEqual([])
  })

  it('turns what was typed into a payment', () => {
    expect(paydayFromDraft({ id: 'a', cents: 300000, kind: 'day', n: '5', previousBusinessDay: true })).toEqual(fifth)
    expect(paydayFromDraft({ id: 'a', cents: 0, kind: 'day', n: '40', previousBusinessDay: false })).toEqual({ id: 'a', rule: { kind: 'day', day: 31 } })
    expect(paydayFromDraft({ id: 'a', cents: 0, kind: 'businessDay', n: 'x', previousBusinessDay: true })).toEqual({ id: 'a', rule: { kind: 'businessDay', n: 1 } })
  })
})
