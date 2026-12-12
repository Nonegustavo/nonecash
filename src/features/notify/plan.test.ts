import { describe, expect, it } from 'vitest'
import type { Bill, Category, Expense, Product } from '../../db/types'
import { noteId, planNotes } from './plan'

const meta = { updatedAt: 1, deleted: 0 as const, dirty: 0 as const }
const bill = (over: Partial<Bill> = {}): Bill => ({
  id: 'luz',
  name: 'Conta de luz',
  amountCents: 12000,
  method: 'boleto',
  recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 15 },
  start: '2026-01-01',
  ...meta,
  ...over,
})
const base = { today: '2026-12-12', bills: [], payments: [], products: [], balances: [], categories: [], monthRows: [] }

describe('planNotes', () => {
  it('reminds of a bill the day before and on the day, with the payment to record', () => {
    const notes = planNotes({ ...base, bills: [bill()] }).filter((n) => n.key.includes('2026-12'))
    expect(notes.map((n) => [n.title, n.day])).toEqual([
      ['Conta vence amanhã', '2026-12-14'],
      ['Conta vence hoje', '2026-12-15'],
    ])
    expect(notes[0].bill).toEqual({ billId: 'luz', month: '2026-12', amountCents: 12000 })
  })
  it('leaves out bills paid, paying themselves or turned off', () => {
    const paid = { id: 'luz:2026-12', billId: 'luz', month: '2026-12', paidOn: '2026-12-10', amountCents: 12000, ...meta }
    expect(planNotes({ ...base, bills: [bill()], payments: [paid] }).some((n) => n.key.includes('2026-12'))).toBe(false)
    expect(planNotes({ ...base, bills: [bill({ autoDebit: true })] })).toEqual([])
    expect(planNotes({ ...base, bills: [bill()], notify: { bills: false } })).toEqual([])
  })
  it('warns a week before an investment matures', () => {
    const cdb: Product = { id: 'cdb', name: 'CDB Teste', maturityDate: '2027-01-05', dailyLiquidity: false, acceptsContributions: false, ...meta }
    expect(planNotes({ ...base, products: [cdb] }).map((n) => n.day)).toEqual(['2026-12-29'])
  })
  it('warns now when a category nears its limit', () => {
    const food: Category = { id: 'food', name: 'Mercado', emoji: '🛒', monthlyLimitCents: 100000, order: 0, ...meta }
    const row = (cents: number): Expense => ({ id: String(cents), date: '2026-12-05', amountCents: cents, description: 'Compra', categoryId: 'food', method: 'pix', source: 'manual', ...meta })
    expect(planNotes({ ...base, categories: [food], monthRows: [row(50000)] })).toEqual([])
    const near = planNotes({ ...base, categories: [food], monthRows: [row(85000)] })
    expect(near.map((n) => [n.key, n.day])).toEqual([['limit:food:2026-12:near', undefined]])
  })
})

describe('noteId', () => {
  it('is the same whole number for the same key', () => {
    expect(noteId('a')).toBe(noteId('a'))
    expect(Number.isInteger(noteId('bill:x'))).toBe(true)
    expect(noteId('bill:x')).toBeLessThan(2 ** 31)
  })
})
