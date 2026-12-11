import { describe, expect, it } from 'vitest'
import { byCategory, inMonth, normalize, purchaseRows, suggestCategory, total } from './logic'

const card = { closingDay: 3, paymentDay: 10 }

describe('purchaseRows', () => {
  it('makes one row for a pix', () => {
    const rows = purchaseRows({ date: '2026-12-11', totalCents: 4500, description: ' Mercado ', method: 'pix', installments: 4, source: 'manual' })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ amountCents: 4500, description: 'Mercado', invoiceMonth: undefined, cardId: undefined })
  })

  it('puts a card purchase in its invoice', () => {
    const [row] = purchaseRows(
      { date: '2026-12-11', totalCents: 1000, description: 'Livro', method: 'credit', cardId: 'c1', installments: 1, source: 'manual' },
      card,
    )
    expect(row).toMatchObject({ invoiceMonth: '2027-01', cardId: 'c1' })
  })

  it('splits installments over the next invoices', () => {
    const rows = purchaseRows(
      { date: '2026-12-01', totalCents: 1000, description: 'Fone', method: 'credit', cardId: 'c1', installments: 3, source: 'manual' },
      card,
    )
    expect(rows.map((r) => [r.amountCents, r.invoiceMonth, r.installment?.n])).toEqual([
      [334, '2026-12', 1],
      [333, '2027-01', 2],
      [333, '2027-02', 3],
    ])
    expect(new Set(rows.map((r) => r.installment?.groupId)).size).toBe(1)
    expect(total(rows)).toBe(1000)
  })
})

it('counts card rows in their invoice month and the rest by date', () => {
  const rows = [
    { date: '2026-12-20', method: 'credit' as const, invoiceMonth: '2027-01', amountCents: 1 },
    { date: '2026-12-20', method: 'pix' as const, amountCents: 2 },
  ]
  expect(inMonth(rows, '2026-12').map((r) => r.amountCents)).toEqual([2])
  expect(inMonth(rows, '2027-01').map((r) => r.amountCents)).toEqual([1])
})

describe('suggestCategory', () => {
  const rules = [
    { pattern: 'uber', categoryId: 'transporte' },
    { pattern: 'uber eats', categoryId: 'restaurante' },
  ]
  it('takes the most specific rule, ignoring case and accents', () => {
    expect(normalize('  Pão  de Açúcar ')).toBe('pao de acucar')
    expect(suggestCategory('UBER *trip', rules)).toBe('transporte')
    expect(suggestCategory('Uber Eats almoço', rules)).toBe('restaurante')
  })
  it('falls back to the same description typed before', () => {
    const history = [
      { description: 'Padaria', categoryId: 'mercado', updatedAt: 1 },
      { description: 'padaria', categoryId: 'restaurante', updatedAt: 2 },
    ]
    expect(suggestCategory('Padaria', rules, history)).toBe('restaurante')
    expect(suggestCategory('Farmácia', rules, history)).toBeUndefined()
  })
})

it('sums by category, biggest first', () => {
  expect(byCategory([{ categoryId: 'a', amountCents: 1 }, { amountCents: 5 }, { categoryId: 'a', amountCents: 2 }])).toEqual([
    { categoryId: undefined, cents: 5 },
    { categoryId: 'a', cents: 3 },
  ])
})
