/**
 * The backup of the old finance app (controle-financeiro-backup.json, version 1), turned into NoneCash's
 * rows. Values there are reais with decimals; here they become whole cents. The ids stay the same, so
 * importing the same file again adds nothing twice.
 */
import { DEFAULT_SETTINGS, SETTINGS_ID, type NoneCashDB, type SyncedTableName } from '../../db/schema'
import type { Bank, Bill, Card, Category, Expense, Product, ProductBalance, Settings, Synced } from '../../db/types'
import { notifyLocalChange } from '../../db/events'
import { reaisToCents } from '../../lib/money'
import { invoiceMonth, shiftMonth } from '../../lib/months'

interface OldRecurrence {
  freq: 'weekly' | 'monthly'
  interval?: number
  dayOfMonth?: number | null
  endType?: 'never' | 'date' | 'count'
  endDate?: string | null
  count?: number | null
}

interface OldExpense {
  id: string
  name: string
  amount: number
  date: string
  categoryId?: string | null
  method: 'pix' | 'card'
  cardId?: string | null
  installments?: number
  recurrence?: OldRecurrence | null
}

interface OldBackup {
  version: 1
  cards?: { id: string; name: string; closingDay: number; paymentDay: number; color?: string }[]
  categories?: { id: string; name: string; emoji?: string }[]
  expenses?: OldExpense[]
  banks?: { id: string; name: string; color?: string }[]
  products?: {
    id: string
    bankId?: string | null
    name: string
    cdiRate?: number | null
    cdiRateAbove?: number | null
    maxInvestment?: number | null
    maturityMonths?: number | null
    maturityDate?: string | null
    dailyLiquidity?: boolean
    acceptsContributions?: boolean
    balances?: Record<string, number | null>
  }[]
  settings?: {
    cdiAnnual?: number
    theme?: string
    defaultCardId?: string | null
    netSalary?: number
    hoursPerWeek?: number
  }
}

type Fields<T extends Synced> = Omit<T, 'updatedAt' | 'deleted' | 'dirty'>

/** Rows ready to store, per table, and the settings' fields that come with them. */
export interface Converted {
  banks: Fields<Bank>[]
  cards: Fields<Card>[]
  categories: Fields<Category>[]
  expenses: Fields<Expense>[]
  bills: Fields<Bill>[]
  products: Fields<Product>[]
  productBalances: Fields<ProductBalance>[]
  settings: Partial<Omit<Settings, keyof Synced>>
}

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const isMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}$/.test(value)
const nonEmpty = (value: string | null | undefined): string | undefined => value || undefined
const positive = (value: number | null | undefined): number | undefined =>
  typeof value === 'number' && value > 0 ? value : undefined
const GRAY = '#64748b'

/** Reads the file's text; a clear message in Portuguese when it isn't the old app's backup. */
export function parseOldBackup(text: string): OldBackup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('O arquivo não é um JSON válido.')
  }
  if (!data || typeof data !== 'object' || (data as { version?: unknown }).version !== 1 || !Array.isArray((data as OldBackup).expenses)) {
    throw new Error('Este arquivo não parece ser o backup do app antigo (controle-financeiro-backup.json).')
  }
  return data as OldBackup
}

export function convertOldBackup(backup: OldBackup): Converted {
  const cards = (backup.cards ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    closingDay: c.closingDay,
    paymentDay: c.paymentDay,
    color: c.color || GRAY,
  }))
  const cardById = new Map(cards.map((c) => [c.id, c]))
  // The old app's fallback for a card that was deleted.
  const cardDays = (id?: string | null) => cardById.get(id ?? '') ?? { closingDay: 1, paymentDay: 10 }

  const expenses: Fields<Expense>[] = []
  const bills: Fields<Bill>[] = []
  for (const e of backup.expenses ?? []) {
    if (!isDay(e.date) || typeof e.amount !== 'number') continue
    const method = e.method === 'card' ? 'credit' : 'pix'
    const cardId = method === 'credit' ? nonEmpty(e.cardId) : undefined
    const categoryId = nonEmpty(e.categoryId)
    const amountCents = reaisToCents(e.amount)
    const r = e.recurrence
    if (r) {
      const interval = Math.max(1, r.interval ?? 1)
      bills.push({
        id: e.id,
        name: e.name,
        amountCents,
        categoryId,
        method,
        cardId,
        recurrence:
          r.freq === 'weekly'
            ? { freq: 'weekly', interval }
            : { freq: 'monthly', interval, dayOfMonth: r.dayOfMonth || Number(e.date.slice(8, 10)) },
        start: e.date,
        end: r.endType === 'date' && isDay(r.endDate) ? r.endDate : undefined,
        count: r.endType === 'count' ? positive(r.count) : undefined,
      })
      continue
    }
    const base = { date: e.date, description: e.name, categoryId, method, cardId, source: 'import' } as const
    if (method === 'pix') {
      expenses.push({ ...base, id: e.id, amountCents })
      continue
    }
    const n = Math.max(1, Math.floor(e.installments ?? 1))
    const first = invoiceMonth(e.date, cardDays(e.cardId))
    if (n === 1) {
      expenses.push({ ...base, id: e.id, amountCents, invoiceMonth: first })
      continue
    }
    // Same split as the old app: whole cents, the leftover on the first installments.
    const each = Math.floor(amountCents / n)
    const rest = amountCents - each * n
    for (let i = 0; i < n; i++) {
      expenses.push({
        ...base,
        id: `${e.id}:${i + 1}`,
        amountCents: each + (i < rest ? 1 : 0),
        invoiceMonth: shiftMonth(first, i),
        installment: { n: i + 1, total: n, groupId: e.id },
      })
    }
  }

  const products: Fields<Product>[] = []
  const productBalances: Fields<ProductBalance>[] = []
  for (const p of backup.products ?? []) {
    products.push({
      id: p.id,
      bankId: nonEmpty(p.bankId),
      name: p.name,
      cdiRate: p.cdiRate ?? undefined,
      cdiRateAbove: p.cdiRateAbove ?? undefined,
      maxInvestmentCents: positive(p.maxInvestment) && reaisToCents(p.maxInvestment!),
      maturityMonths: positive(p.maturityMonths),
      maturityDate: isDay(p.maturityDate) ? p.maturityDate : undefined,
      dailyLiquidity: Boolean(p.dailyLiquidity),
      acceptsContributions: Boolean(p.acceptsContributions),
    })
    // The old app kept one balance per month; here it is the balance on that month's first day.
    for (const [month, reais] of Object.entries(p.balances ?? {})) {
      if (!isMonth(month) || typeof reais !== 'number') continue
      const date = `${month}-01`
      productBalances.push({ id: `${p.id}:${date}`, productId: p.id, date, balanceCents: reaisToCents(reais) })
    }
  }

  const s = backup.settings ?? {}
  const settings: Converted['settings'] = {}
  if (typeof s.cdiAnnual === 'number') settings.cdiAnnual = s.cdiAnnual
  if (s.theme === 'light' || s.theme === 'dark') settings.theme = s.theme
  if (positive(s.netSalary)) settings.netSalaryCents = reaisToCents(s.netSalary!)
  if (positive(s.hoursPerWeek)) settings.hoursPerWeek = s.hoursPerWeek
  if (s.defaultCardId && cardById.has(s.defaultCardId)) settings.defaultCardId = s.defaultCardId

  return {
    banks: (backup.banks ?? []).map((b) => ({ id: b.id, name: b.name, color: b.color || GRAY })),
    cards,
    categories: (backup.categories ?? []).map((c, order) => ({ id: c.id, name: c.name, emoji: c.emoji || '💸', order })),
    expenses,
    bills,
    products,
    productBalances,
    settings,
  }
}

export type ImportCounts = Record<'banks' | 'cards' | 'categories' | 'expenses' | 'bills' | 'products' | 'productBalances', number>

const TABLES = ['banks', 'cards', 'categories', 'expenses', 'bills', 'products', 'productBalances'] as const satisfies readonly SyncedTableName[]

/**
 * Stores what isn't here yet: a row with the same id (imported before, maybe edited since) stays as it
 * is. When the backup brings categories, the app's starting ones that were never touched step aside.
 * Returns how many rows of each kind were added.
 */
export async function importOldBackup(database: NoneCashDB, converted: Converted): Promise<ImportCounts> {
  const now = Date.now()
  const counts = Object.fromEntries(TABLES.map((t) => [t, 0])) as ImportCounts
  await database.transaction('rw', [...TABLES.map((t) => database.table(t)), database.settings], async () => {
    for (const name of TABLES) {
      const table = database.table<Synced, string>(name)
      const rows = converted[name] as { id: string }[]
      const existing = new Set((await table.bulkGet(rows.map((r) => r.id))).flatMap((row) => (row ? [row.id] : [])))
      const fresh = rows.filter((r) => !existing.has(r.id)).map((r) => ({ ...r, updatedAt: now, deleted: 0 as const, dirty: 1 as const }))
      await table.bulkPut(fresh)
      counts[name] = fresh.length
    }
    if (converted.categories.length > 0) {
      const untouched = await database.categories.filter((c) => c.id.startsWith('default-') && c.updatedAt === 0 && !c.deleted).toArray()
      for (const c of untouched) await database.categories.put({ ...c, deleted: 1, updatedAt: now, dirty: 1 })
    }
    if (Object.keys(converted.settings).length > 0) {
      const current: Settings = (await database.settings.get(SETTINGS_ID)) ?? {
        id: SETTINGS_ID,
        ...DEFAULT_SETTINGS,
        updatedAt: 0,
        deleted: 0,
        dirty: 0,
      }
      // Only what this device hasn't set yet: a setting changed here wins over the old app's.
      const missing = Object.fromEntries(
        Object.entries(converted.settings).filter(([key]) => current.updatedAt === 0 || current[key as keyof Settings] === undefined),
      )
      if (Object.keys(missing).length > 0) await database.settings.put({ ...current, ...missing, updatedAt: now, dirty: 1 })
    }
  })
  notifyLocalChange()
  return counts
}
