// What the connector knows of the app's data: months, invoices, money and the summary of a month. The
// rules are the app's own (src/lib/months.ts, src/features/expenses/logic.ts), repeated here because the
// function runs in Deno, apart from the app's build.

export type MonthKey = string

export interface ExpenseData {
  date?: unknown
  amountCents?: unknown
  description?: unknown
  categoryId?: unknown
  method?: unknown
  cardId?: unknown
  invoiceMonth?: unknown
  installment?: unknown
}

export interface Row<T = Record<string, unknown>> {
  id: string
  data: T
}

const pad = (n: number) => String(n).padStart(2, '0')

export const isMonthKey = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

export function shiftMonth(month: MonthKey, by: number): MonthKey {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + by
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

export const lastDay = (month: MonthKey): string => {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} de ${y}`
}

/** The invoice (its payment month) a card purchase on `day` is paid in. */
export function invoiceMonth(day: string, card: { closingDay: number; paymentDay: number }): MonthKey {
  let closing = day.slice(0, 7)
  if (Number(day.slice(8, 10)) > card.closingDay) closing = shiftMonth(closing, 1)
  return card.paymentDay < card.closingDay ? shiftMonth(closing, 1) : closing
}

/** A card's purchase counts in the month its invoice is paid; the rest on the day of the purchase. */
export function monthCounted(expense: ExpenseData): MonthKey | undefined {
  if (expense.method === 'credit' && typeof expense.invoiceMonth === 'string') return expense.invoiceMonth
  return typeof expense.date === 'string' ? expense.date.slice(0, 7) : undefined
}

/** Whole cents in parts that add up to the total, the extra cents in the first ones. */
export function splitInstallments(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n)
  return Array.from({ length: n }, (_, i) => base + (i < totalCents - base * n ? 1 : 0))
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 4590 -> "R$ 45,90" (with a plain space, as the app shows it). */
export const money = (cents: number): string => BRL.format(cents / 100).replace(/\s/g, ' ')

const cents = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const METHOD_LABELS: Record<string, string> = { pix: 'Pix', debit: 'débito', credit: 'crédito', cash: 'dinheiro', boleto: 'boleto' }

export interface SummaryInput {
  month: MonthKey
  /** Expenses that may count in `month` or the month before (more is fine: they are filtered here). */
  expenses: Row<ExpenseData>[]
  categories: Row[]
  cards: Row[]
  pending: Row[]
}

/** The month in a few lines: what was spent, by category against its limit, by invoice, and against the month before. */
export function monthSummary({ month, expenses, categories, cards, pending }: SummaryInput): string {
  const previous = shiftMonth(month, -1)
  const of = (m: MonthKey) => expenses.filter((row) => monthCounted(row.data) === m)
  const these = of(month)
  const sum = (rows: Row<ExpenseData>[]) => rows.reduce((total, row) => total + cents(row.data.amountCents), 0)
  const spent = sum(these)
  const before = sum(of(previous))
  const lines = [`Gastos de ${monthLabel(month)}: ${money(spent)} em ${these.length} ${these.length === 1 ? 'lançamento' : 'lançamentos'}.`]
  if (before > 0) {
    const change = Math.round(((spent - before) / before) * 100)
    lines.push(`Em ${monthLabel(previous)}: ${money(before)} (${change >= 0 ? '+' : ''}${change}%).`)
  }

  const byCategory = new Map<string, number>()
  for (const row of these) {
    const id = text(row.data.categoryId)
    byCategory.set(id, (byCategory.get(id) ?? 0) + cents(row.data.amountCents))
  }
  if (byCategory.size > 0) {
    lines.push('', 'Por categoria:')
    for (const [id, value] of [...byCategory].sort((a, b) => b[1] - a[1])) {
      const category = categories.find((c) => c.id === id)
      const name = category ? `${text(category.data.emoji)} ${text(category.data.name)}`.trim() : 'Sem categoria'
      const limit = cents(category?.data.monthlyLimitCents)
      lines.push(`- ${name}: ${money(value)}${limit > 0 ? ` de ${money(limit)} do limite (${Math.round((value / limit) * 100)}%)` : ''}`)
    }
  }

  const byCard = new Map<string, number>()
  for (const row of these) {
    if (row.data.method !== 'credit') continue
    const id = text(row.data.cardId)
    byCard.set(id, (byCard.get(id) ?? 0) + cents(row.data.amountCents))
  }
  if (byCard.size > 0) {
    lines.push('', `Faturas pagas em ${monthLabel(month)}:`)
    for (const [id, value] of [...byCard].sort((a, b) => b[1] - a[1])) {
      const card = cards.find((c) => c.id === id)
      lines.push(`- ${card ? text(card.data.name) : 'Cartão sem nome'}: ${money(value)}`)
    }
  }

  const biggest = [...these].sort((a, b) => cents(b.data.amountCents) - cents(a.data.amountCents)).slice(0, 5)
  if (biggest.length > 0) {
    lines.push('', 'Maiores gastos:')
    for (const row of biggest) {
      const parts = row.data.installment as { n?: number; total?: number } | undefined
      const installment = parts?.total && parts.total > 1 ? ` (parcela ${parts.n}/${parts.total})` : ''
      lines.push(
        `- ${text(row.data.date)} ${text(row.data.description) || 'Sem descrição'}: ${money(cents(row.data.amountCents))}, ${METHOD_LABELS[text(row.data.method)] ?? text(row.data.method)}${installment}`,
      )
    }
  }
  if (pending.length > 0) lines.push('', `${pending.length} ${pending.length === 1 ? 'gasto espera' : 'gastos esperam'} confirmação no app.`)
  return lines.join('\n')
}
