import { describe, expect, it } from 'vitest'
import { invoiceMonth, monthSummary, splitInstallments, type Row } from './finance.ts'
import { addExpense, configFor, handle, payBill, readRecords, readSummary, type Backend, type NewRecord, type RecordQuery } from './mcp.ts'

// Synthetic data only.
const NOW = new Date('2026-12-11T15:00:00Z') // 12:00 in Brasília

function fakeBackend(rows: Record<string, Row[]> = {}) {
  const added: NewRecord[] = []
  const queries: RecordQuery[] = []
  const backend: Backend = {
    async user(token) {
      return token === 'good' ? { id: 'u1' } : undefined
    },
    async records(_token, query) {
      queries.push(query)
      let list = rows[query.collection] ?? []
      if (query.month) {
        const m = query.month
        list = list.filter((r) => r.data.invoiceMonth === m || String(r.data.date ?? '').startsWith(m))
      }
      return list.slice(query.offset, query.offset + query.limit)
    },
    async add(_token, records) {
      if (records.some((r) => added.some((a) => a.id === r.id))) return false
      added.push(...records)
      return true
    },
  }
  return { backend, added, queries }
}

const CATEGORIES: Row[] = [
  { id: 'cat-food', data: { name: 'Mercado', emoji: '🛒', monthlyLimitCents: 100000 } },
  { id: 'cat-fun', data: { name: 'Lazer', emoji: '🎉' } },
]
const CARDS: Row[] = [{ id: 'card-1', data: { name: 'Roxo', closingDay: 5, paymentDay: 12 } }]
const text = (result: { content: { text: string }[] }) => result.content.map((c) => c.text).join('\n')

describe('finance rules', () => {
  it('puts a purchase after the closing day in the next invoice', () => {
    expect(invoiceMonth('2026-12-04', { closingDay: 5, paymentDay: 12 })).toBe('2026-12')
    expect(invoiceMonth('2026-12-06', { closingDay: 5, paymentDay: 12 })).toBe('2027-01')
    expect(invoiceMonth('2026-12-04', { closingDay: 25, paymentDay: 2 })).toBe('2027-01')
  })

  it('splits installments with the extra cents first', () => {
    expect(splitInstallments(1000, 3)).toEqual([334, 333, 333])
  })

  it('sums the month by category and invoice', () => {
    const summary = monthSummary({
      month: '2026-12',
      expenses: [
        { id: 'a', data: { date: '2026-12-02', amountCents: 50000, categoryId: 'cat-food', method: 'pix', description: 'Feira' } },
        { id: 'b', data: { date: '2026-11-20', amountCents: 2000, categoryId: 'cat-fun', method: 'credit', cardId: 'card-1', invoiceMonth: '2026-12', description: 'Cinema' } },
        { id: 'c', data: { date: '2026-11-03', amountCents: 26000, method: 'pix', description: 'Antes' } },
      ],
      categories: CATEGORIES,
      cards: CARDS,
      pending: [{ id: 'p', data: {} }],
    })
    expect(summary).toContain('R$ 520,00 em 2 lançamentos')
    expect(summary).toContain('R$ 500,00 de R$ 1.000,00 do limite (50%)')
    expect(summary).toContain('Roxo: R$ 20,00')
    expect(summary).toContain('novembro de 2026: R$ 260,00 (+100%)')
    expect(summary).toContain('1 gasto espera confirmação')
  })
})

describe('resumo_financeiro', () => {
  it('reads the current month by default', async () => {
    const { backend } = fakeBackend({
      expenses: [{ id: 'a', data: { date: '2026-12-02', amountCents: 1234, method: 'pix', description: 'Pão' } }],
      categories: CATEGORIES,
    })
    expect(text(await readSummary({}, 'good', backend, NOW))).toContain('dezembro de 2026: R$ 12,34')
  })

  it('refuses a malformed month', async () => {
    expect((await readSummary({ mes: '2026-13' }, 'good', fakeBackend().backend, NOW)).isError).toBe(true)
  })
})

describe('ler_registros', () => {
  it('reads the last 60 days of a dated table with its guide', async () => {
    const { backend, queries } = fakeBackend({ expenses: [{ id: 'a', data: { date: '2026-12-02' } }] })
    const result = text(await readRecords({ tabela: 'expenses' }, 'good', backend, NOW))
    expect(result).toContain('Guia de expenses')
    expect(queries[0]).toMatchObject({ dayField: 'date', from: '2026-10-13', to: '2026-12-11' })
  })

  it('refuses an unknown table', async () => {
    expect((await readRecords({ tabela: 'records' }, 'good', fakeBackend().backend, NOW)).isError).toBe(true)
  })
})

describe('registrar_gasto', () => {
  it('adds a pix expense today, with the category from a rule', async () => {
    const { backend, added } = fakeBackend({ categories: CATEGORIES, rules: [{ id: 'r', data: { pattern: 'mercado', categoryId: 'cat-food' } }] })
    const result = text(await addExpense({ valor: 45.9, descricao: 'Mercado do bairro' }, 'good', backend, NOW))
    expect(result).toContain('Registrado: Mercado do bairro, R$ 45,90 no Pix, em 11/12/2026, categoria Mercado')
    expect(added).toEqual([
      expect.objectContaining({ collection: 'expenses', data: expect.objectContaining({ date: '2026-12-11', amountCents: 4590, method: 'pix', categoryId: 'cat-food', source: 'claude' }) }),
    ])
  })

  it('splits a card purchase into installments, each in its invoice', async () => {
    const { backend, added } = fakeBackend({ categories: CATEGORIES, cards: CARDS })
    await addExpense({ valor: 100, descricao: 'Tênis', forma: 'credito', parcelas: 3, categoria: 'lazer' }, 'good', backend, NOW)
    expect(added.map((r) => [r.data.amountCents, r.data.invoiceMonth])).toEqual([
      [3334, '2027-01'],
      [3333, '2027-02'],
      [3333, '2027-03'],
    ])
    expect(added[0].data).toMatchObject({ cardId: 'card-1', categoryId: 'cat-fun', installment: { n: 1, total: 3 } })
  })

  it('adds nothing twice for the same call', async () => {
    const { backend, added } = fakeBackend()
    await addExpense({ valor: 10, descricao: 'Café' }, 'good', backend, NOW)
    const again = text(await addExpense({ valor: 10, descricao: 'Café' }, 'good', backend, NOW))
    expect(again).toContain('Já estava registrado')
    expect(added).toHaveLength(1)
  })

  it('refuses a future day, an unknown card and installments outside credit', async () => {
    const { backend } = fakeBackend({ cards: CARDS })
    expect((await addExpense({ valor: 10, descricao: 'X', data: '2026-12-12' }, 'good', backend, NOW)).isError).toBe(true)
    expect((await addExpense({ valor: 10, descricao: 'X', forma: 'credito', cartao: 'Azul' }, 'good', backend, NOW)).isError).toBe(true)
    expect((await addExpense({ valor: 10, descricao: 'X', parcelas: 2 }, 'good', backend, NOW)).isError).toBe(true)
  })
})

describe('HTTP', () => {
  const config = configFor('https://ref.supabase.co')
  const post = (body: unknown, token = 'good') =>
    new Request(config.resource, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  it('starts the sign-in without a token', async () => {
    const response = await handle(new Request(config.resource, { method: 'POST' }), config, fakeBackend().backend)
    expect(response.status).toBe(401)
    expect(response.headers.get('WWW-Authenticate')).toContain('oauth-protected-resource')
  })

  it('serves the protected resource metadata', async () => {
    const response = await handle(new Request(`${config.resource}/.well-known/oauth-protected-resource`), config, fakeBackend().backend)
    expect(await response.json()).toMatchObject({ resource: config.resource, authorization_servers: ['https://ref.supabase.co/auth/v1'] })
  })

  it('lists the four tools', async () => {
    const response = await handle(post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), config, fakeBackend().backend)
    const body = (await response.json()) as { result: { tools: { name: string }[] } }
    expect(body.result.tools.map((t) => t.name)).toEqual(['resumo_financeiro', 'ler_registros', 'registrar_gasto', 'marcar_conta_paga'])
  })

  it('refuses a token Auth refuses', async () => {
    expect((await handle(post({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'bad'), config, fakeBackend().backend)).status).toBe(401)
  })
})

describe('marcar_conta_paga', () => {
  const BILLS: Row[] = [
    { id: 'bill-luz', data: { name: 'Conta de luz', amountCents: 15000, method: 'boleto', categoryId: 'cat-food' } },
    { id: 'bill-stream', data: { name: 'Streaming', amountCents: 3990, method: 'credit', cardId: 'card-1' } },
  ]

  it('adds the payment and its expense with the ids the app uses', async () => {
    const { backend, added } = fakeBackend({ bills: BILLS, cards: CARDS })
    const result = await payBill({ conta: 'conta de luz', valor: 162.4 }, 'good', backend, NOW)
    expect(result.isError).toBeUndefined()
    expect(added.map((r) => [r.collection, r.id])).toEqual([
      ['billPayments', 'bill-luz:2026-12'],
      ['expenses', 'bill:bill-luz:2026-12'],
    ])
    expect(added[0].data).toEqual({ billId: 'bill-luz', month: '2026-12', paidOn: '2026-12-11', amountCents: 16240 })
    expect(added[1].data).toMatchObject({ date: '2026-12-11', amountCents: 16240, method: 'boleto', categoryId: 'cat-food', source: 'claude' })
  })

  it('puts a card bill in its invoice and says when it was there already', async () => {
    const { backend, added } = fakeBackend({ bills: BILLS, cards: CARDS })
    await payBill({ conta: 'stream' }, 'good', backend, NOW)
    expect(added[1].data).toMatchObject({ amountCents: 3990, method: 'credit', cardId: 'card-1', invoiceMonth: '2027-01' })
    const again = await payBill({ conta: 'Streaming' }, 'good', backend, NOW)
    expect(again.isError).toBe(true)
    expect(added).toHaveLength(2)
  })

  it('refuses an unknown bill, a future day and a far month', async () => {
    const { backend, added } = fakeBackend({ bills: BILLS, cards: CARDS })
    expect(text(await payBill({ conta: 'Aluguel' }, 'good', backend, NOW))).toContain('Conta de luz, Streaming')
    expect((await payBill({ conta: 'Streaming', data: '2026-12-20' }, 'good', backend, NOW)).isError).toBe(true)
    expect((await payBill({ conta: 'Streaming', mes: '2027-03' }, 'good', backend, NOW)).isError).toBe(true)
    expect(added).toHaveLength(0)
  })
})
