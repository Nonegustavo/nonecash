import { describe, expect, it } from 'vitest'
import type { Bill, BillPayment } from '../../db/types'
import { billsOfMonth, billState, nextRuleDay, occurrences, ruleDay, untilPayday } from './logic'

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
