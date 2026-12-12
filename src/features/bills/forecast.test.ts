import { expect, it } from 'vitest'
import type { Bill, Expense } from '../../db/types'
import { monthsAhead } from './forecast'

const meta = { updatedAt: 1, deleted: 0 as const, dirty: 0 as const }

it('adds the installments and the bills still to come', () => {
  const expenses: Expense[] = [
    { id: 'g:2', date: '2026-11-20', amountCents: 5000, description: 'Fone', method: 'credit', cardId: 'c', invoiceMonth: '2027-01', installment: { n: 2, total: 3, groupId: 'g' }, source: 'manual', ...meta },
    { id: 'g:3', date: '2026-11-20', amountCents: 5000, description: 'Fone', method: 'credit', cardId: 'c', invoiceMonth: '2027-02', installment: { n: 3, total: 3, groupId: 'g' }, source: 'manual', ...meta },
  ]
  const bills: Bill[] = [{ id: 'b', name: 'Streaming', amountCents: 3990, method: 'credit', cardId: 'c', recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 5 }, start: '2026-01-05', end: '2027-01-31', ...meta }]
  expect(monthsAhead(expenses, bills, [], '2027-01', 3).map((m) => [m.month, m.installmentsCents, m.billsCents])).toEqual([
    ['2027-01', 5000, 3990],
    ['2027-02', 5000, 0],
    ['2027-03', 0, 0],
  ])
})
