import type { Card, Category, Cents, DayKey, Expense, ExpenseSource, MonthKey, PaymentMethod, Rule } from '../../db/types'
import { newId } from '../../lib/ids'
import { splitInstallments } from '../../lib/money'
import { invoiceMonth, monthOf, shiftMonth } from '../../lib/months'

export const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'pix', label: 'Pix' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
  { value: 'cash', label: 'Dinheiro' },
  { value: 'boleto', label: 'Boleto' },
]

export const methodLabel = (method: PaymentMethod): string => METHODS.find((m) => m.value === method)?.label ?? method

/** What the form asks for one purchase. */
export interface PurchaseDraft {
  date: DayKey
  totalCents: Cents
  description: string
  categoryId?: string
  method: PaymentMethod
  cardId?: string
  /** Credit only; 1 when paid at once. */
  installments: number
  source: ExpenseSource
  /** Kept when editing a purchase that was paid at once. */
  id?: string
}

type ExpenseFields = Omit<Expense, 'updatedAt' | 'deleted' | 'dirty'>

/**
 * The rows of one purchase: a single row, or one per installment, each in its own invoice (a card's
 * purchase in 3x falls in this invoice and the next two).
 */
export function purchaseRows(draft: PurchaseDraft, card?: Pick<Card, 'closingDay' | 'paymentDay'>): ExpenseFields[] {
  const credit = draft.method === 'credit'
  const n = credit ? Math.max(1, Math.floor(draft.installments)) : 1
  const base: Omit<ExpenseFields, 'id' | 'amountCents'> = {
    date: draft.date,
    description: draft.description.trim(),
    categoryId: draft.categoryId,
    method: draft.method,
    cardId: credit ? draft.cardId : undefined,
    source: draft.source,
  }
  const first = credit && card ? invoiceMonth(draft.date, card) : undefined
  if (n === 1) return [{ ...base, id: draft.id ?? newId(), amountCents: draft.totalCents, invoiceMonth: first }]
  const groupId = newId()
  return splitInstallments(draft.totalCents, n).map((amountCents, i) => ({
    ...base,
    id: `${groupId}:${i + 1}`,
    amountCents,
    invoiceMonth: first && shiftMonth(first, i),
    installment: { n: i + 1, total: n, groupId },
  }))
}

/**
 * The month an expense counts in: a card's in the month its invoice is paid, the rest on the day of
 * the purchase.
 */
export const monthCounted = (expense: Pick<Expense, 'date' | 'method' | 'invoiceMonth'>): MonthKey =>
  expense.method === 'credit' && expense.invoiceMonth ? expense.invoiceMonth : monthOf(expense.date)

export const inMonth = <T extends Pick<Expense, 'date' | 'method' | 'invoiceMonth'>>(expenses: T[], month: MonthKey): T[] =>
  expenses.filter((expense) => monthCounted(expense) === month)

export const total = (expenses: { amountCents: Cents }[]): Cents => expenses.reduce((sum, e) => sum + e.amountCents, 0)

/** Lowercase, without accents or extra spaces: how rules and descriptions are compared. */
export const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The category for a description: the longest rule it contains (the most specific one), else the
 * category of the last expense with the same description, else none.
 */
export function suggestCategory(
  description: string,
  rules: Pick<Rule, 'pattern' | 'categoryId'>[],
  history: Pick<Expense, 'description' | 'categoryId' | 'updatedAt'>[] = [],
  categories?: Pick<Category, 'id' | 'deleted'>[],
): string | undefined {
  const text = normalize(description)
  if (!text) return undefined
  const alive = (id: string | undefined) => !categories || categories.some((c) => c.id === id && !c.deleted)
  const rule = rules
    .filter((r) => r.pattern && text.includes(normalize(r.pattern)) && alive(r.categoryId))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0]
  if (rule) return rule.categoryId
  const same = history
    .filter((e) => e.categoryId && normalize(e.description) === text && alive(e.categoryId))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return same?.categoryId
}

/** Spending per category in a month, the biggest first; `undefined` is "sem categoria". */
export function byCategory(expenses: Pick<Expense, 'categoryId' | 'amountCents'>[]): { categoryId?: string; cents: Cents }[] {
  const sums = new Map<string | undefined, Cents>()
  for (const e of expenses) sums.set(e.categoryId, (sums.get(e.categoryId) ?? 0) + e.amountCents)
  return [...sums].map(([categoryId, cents]) => ({ categoryId, cents })).sort((a, b) => b.cents - a.cents)
}
