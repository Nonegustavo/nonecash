import Dexie, { type Table } from 'dexie'
import type {
  Bank,
  Bill,
  BillPayment,
  Card,
  Category,
  Expense,
  Goal,
  Income,
  Pending,
  Product,
  ProductBalance,
  Rule,
  Settings,
  Statement,
  Synced,
} from './types'

/** Tables mirrored to the server. Each name doubles as the remote `collection`. */
export const SYNCED_TABLES = [
  'settings',
  'banks',
  'cards',
  'categories',
  'expenses',
  'pending',
  'rules',
  'bills',
  'billPayments',
  'incomes',
  'products',
  'productBalances',
  'statements',
  'goals',
] as const

export type SyncedTableName = (typeof SYNCED_TABLES)[number]

export const isSyncedTable = (name: string): name is SyncedTableName =>
  (SYNCED_TABLES as readonly string[]).includes(name)

/** Local-only key/value rows (sync cursor and the like). */
export interface MetaRow {
  key: string
  value: unknown
}

export const SETTINGS_ID = 'settings'

/** Meta key holding the last server rev this device has pulled. */
export const PULL_CURSOR = 'pullCursor'

export const DEFAULT_SETTINGS: Omit<Settings, keyof Synced> = {
  theme: 'system',
  fgcLimitCents: 25_000_000,
}

// Seeded rows use fixed ids and updatedAt 0: every device creates the same rows,
// and any edit synced from another device replaces them.
const seedMeta = { updatedAt: 0, deleted: 0, dirty: 0 } as const

export const DEFAULT_CATEGORIES: Category[] = [
  ['mercado', 'Mercado', '🛒'],
  ['restaurante', 'Restaurante', '🍽️'],
  ['transporte', 'Transporte', '🚗'],
  ['casa', 'Casa', '🏠'],
  ['saude', 'Saúde', '💊'],
  ['lazer', 'Lazer', '🎮'],
  ['assinaturas', 'Assinaturas', '🔁'],
  ['compras', 'Compras', '📦'],
  ['outros', 'Outros', '💸'],
].map(([id, name, emoji], order) => ({ id: `default-${id}`, name, emoji, order, ...seedMeta }))

export class NoneCashDB extends Dexie {
  settings!: Table<Settings, string>
  banks!: Table<Bank, string>
  cards!: Table<Card, string>
  categories!: Table<Category, string>
  expenses!: Table<Expense, string>
  pending!: Table<Pending, string>
  rules!: Table<Rule, string>
  bills!: Table<Bill, string>
  billPayments!: Table<BillPayment, string>
  incomes!: Table<Income, string>
  products!: Table<Product, string>
  productBalances!: Table<ProductBalance, string>
  statements!: Table<Statement, string>
  goals!: Table<Goal, string>
  meta!: Table<MetaRow, string>

  constructor(name = 'nonecash') {
    super(name)
    // When adding a synced table, bump the version and delete the pull cursor in
    // the upgrade, so records that newer clients already pushed get pulled again.
    this.version(1).stores({
      settings: 'id, dirty',
      banks: 'id, dirty',
      cards: 'id, dirty',
      categories: 'id, dirty',
      expenses: 'id, date, invoiceMonth, dirty',
      pending: 'id, dirty',
      rules: 'id, dirty',
      bills: 'id, dirty',
      billPayments: 'id, month, dirty',
      incomes: 'id, date, dirty',
      products: 'id, dirty',
      productBalances: 'id, productId, date, dirty',
      statements: 'id, dirty',
      goals: 'id, dirty',
      meta: 'key',
    })
    // Runs instead of the upgrades when the database is created from scratch.
    this.on('populate', (tx) => {
      tx.table('settings').add({ id: SETTINGS_ID, ...DEFAULT_SETTINGS, ...seedMeta })
      tx.table('categories').bulkAdd(DEFAULT_CATEGORIES)
    })
  }
}

export const db = new NoneCashDB()
