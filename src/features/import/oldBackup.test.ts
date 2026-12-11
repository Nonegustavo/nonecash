import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneCashDB, SETTINGS_ID } from '../../db/schema'
import { convertOldBackup, importOldBackup, parseOldBackup } from './oldBackup'

// Made-up data in the old app's format: never a real backup.
const backup = {
  version: 1,
  cards: [{ id: 'card-a', name: 'Cartão A', closingDay: 3, paymentDay: 10, color: '#3B82F6' }],
  categories: [
    { id: 'cat-food', name: 'Comida', emoji: '🍔' },
    { id: 'cat-home', name: 'Casa', emoji: '🏠' },
  ],
  banks: [{ id: 'bank-x', name: 'Banco X', color: '#22C55E' }],
  expenses: [
    { id: 'e1', name: 'Feira', amount: 45.9, date: '2026-11-05', categoryId: 'cat-food', method: 'pix', cardId: null, installments: 1, recurrence: null },
    { id: 'e2', name: 'Sofá', amount: 100, date: '2026-11-02', categoryId: 'cat-home', method: 'card', cardId: 'card-a', installments: 3, recurrence: null },
    { id: 'e3', name: 'Livro', amount: 30.1, date: '2026-11-20', categoryId: null, method: 'card', cardId: 'card-a', installments: 1, recurrence: null },
    {
      id: 'e4',
      name: 'Aluguel',
      amount: 1000,
      date: '2026-01-05',
      categoryId: 'cat-home',
      method: 'pix',
      cardId: null,
      installments: 1,
      recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 5, endType: 'never', endDate: null, count: null },
    },
    {
      id: 'e5',
      name: 'Streaming',
      amount: 20,
      date: '2026-02-15',
      categoryId: null,
      method: 'card',
      cardId: 'card-a',
      installments: 1,
      recurrence: { freq: 'monthly', interval: 1, dayOfMonth: null, endType: 'count', endDate: null, count: 6 },
    },
  ],
  products: [
    {
      id: 'p1',
      bankId: 'bank-x',
      name: 'CDB 110%',
      cdiRate: 110,
      maturityMonths: 24,
      maturityDate: null,
      dailyLiquidity: true,
      acceptsContributions: true,
      maxInvestment: null,
      cdiRateAbove: null,
      balances: { '2026-10': 1000.5, '2026-11': 1010.25, bad: 3 },
    },
  ],
  settings: { cdiAnnual: 14.9, driveClientId: 'never-copied', theme: 'dark', defaultCardId: 'card-a', netSalary: 5000, hoursPerWeek: 40 },
}

describe('convertOldBackup', () => {
  const converted = convertOldBackup(parseOldBackup(JSON.stringify(backup)))

  it('turns reais into cents and pix into one row', () => {
    expect(converted.expenses.find((e) => e.id === 'e1')).toMatchObject({ amountCents: 4590, method: 'pix', source: 'import' })
  })

  it('splits card installments like the old app, invoice by invoice', () => {
    const sofa = converted.expenses.filter((e) => e.installment?.groupId === 'e2')
    expect(sofa.map((e) => [e.id, e.amountCents, e.invoiceMonth])).toEqual([
      ['e2:1', 3334, '2026-11'],
      ['e2:2', 3333, '2026-12'],
      ['e2:3', 3333, '2027-01'],
    ])
    expect(converted.expenses.find((e) => e.id === 'e3')).toMatchObject({ amountCents: 3010, invoiceMonth: '2026-12', method: 'credit' })
  })

  it('makes recurring expenses into bills', () => {
    expect(converted.bills).toEqual([
      expect.objectContaining({ id: 'e4', amountCents: 100000, recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 5 }, start: '2026-01-05' }),
      expect.objectContaining({ id: 'e5', method: 'credit', cardId: 'card-a', recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 15 }, count: 6 }),
    ])
    expect(converted.expenses.some((e) => e.id === 'e4' || e.id === 'e5')).toBe(false)
  })

  it('keeps the monthly balances on the first day of each month', () => {
    expect(converted.productBalances).toEqual([
      { id: 'p1:2026-10-01', productId: 'p1', date: '2026-10-01', balanceCents: 100050 },
      { id: 'p1:2026-11-01', productId: 'p1', date: '2026-11-01', balanceCents: 101025 },
    ])
  })

  it('brings the settings without the old Drive key', () => {
    expect(converted.settings).toEqual({ cdiAnnual: 14.9, theme: 'dark', netSalaryCents: 500000, hoursPerWeek: 40, defaultCardId: 'card-a' })
  })

  it('refuses another kind of file', () => {
    expect(() => parseOldBackup('{"foo":1}')).toThrow(/backup do app antigo/)
    expect(() => parseOldBackup('not json')).toThrow(/JSON/)
  })
})

describe('importOldBackup', () => {
  it('adds everything once, and nothing again on a second import', async () => {
    const db = new NoneCashDB(`import-${Math.random()}`)
    const converted = convertOldBackup(backup as never)
    const first = await importOldBackup(db, converted)
    expect(first).toEqual({ banks: 1, cards: 1, categories: 2, expenses: 5, bills: 2, products: 1, productBalances: 2 })
    expect((await db.expenses.get('e1'))?.dirty).toBe(1)
    // The starting categories that were never touched step aside for the old ones.
    expect((await db.categories.get('default-mercado'))?.deleted).toBe(1)
    expect((await db.settings.get(SETTINGS_ID))?.cdiAnnual).toBe(14.9)

    await db.expenses.update('e1', { description: 'Feira editada' })
    const second = await importOldBackup(db, converted)
    expect(Object.values(second).every((n) => n === 0)).toBe(true)
    expect((await db.expenses.get('e1'))?.description).toBe('Feira editada')
    db.close()
  })
})
