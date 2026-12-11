import { notifyLocalChange } from '../../db/events'
import { db } from '../../db/schema'
import type { Card, Expense, Rule } from '../../db/types'
import { newId } from '../../lib/ids'
import { normalize, purchaseRows, type PurchaseDraft } from './logic'

/**
 * Stores a purchase (one row, or one per installment). When it replaces an expense being edited, the old
 * row goes away unless the purchase kept its id.
 */
export async function savePurchase(draft: PurchaseDraft, card: Card | undefined, replaces?: Expense): Promise<Expense[]> {
  const now = Date.now()
  const rows: Expense[] = purchaseRows(draft, card).map((row) => ({ ...row, updatedAt: now, deleted: 0, dirty: 1 }))
  await db.transaction('rw', db.expenses, async () => {
    if (replaces && !rows.some((row) => row.id === replaces.id)) {
      await db.expenses.update(replaces.id, { deleted: 1, updatedAt: now, dirty: 1 })
    }
    await db.expenses.bulkPut(rows)
  })
  notifyLocalChange()
  return rows
}

/** The rows of the same purchase: all its installments, or just itself. */
export async function purchaseOf(expense: Expense): Promise<Expense[]> {
  const group = expense.installment?.groupId
  if (!group) return [expense]
  return (await db.expenses.filter((e) => e.installment?.groupId === group && !e.deleted).toArray()).sort(
    (a, b) => (a.installment?.n ?? 0) - (b.installment?.n ?? 0),
  )
}

/** Changes the description and category of every row of a purchase (an installment edits them all). */
export async function relabelPurchase(expense: Expense, changes: Pick<Expense, 'description' | 'categoryId'>): Promise<void> {
  const rows = await purchaseOf(expense)
  const now = Date.now()
  await db.expenses.bulkPut(rows.map((row) => ({ ...row, ...changes, updatedAt: now, dirty: 1 })))
  notifyLocalChange()
}

/** Deletes the purchase (all its installments) and returns its ids, for the undo. */
export async function removePurchase(expense: Expense): Promise<string[]> {
  const rows = await purchaseOf(expense)
  const now = Date.now()
  await db.expenses.bulkPut(rows.map((row) => ({ ...row, deleted: 1, updatedAt: now, dirty: 1 })))
  notifyLocalChange()
  return rows.map((row) => row.id)
}

export async function restoreRows(ids: string[]): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.expenses, async () => {
    for (const id of ids) await db.expenses.update(id, { deleted: 0, updatedAt: now, dirty: 1 })
  })
  notifyLocalChange()
}

/** "Sempre usar esta categoria": a rule for this description, replacing one with the same text. */
export async function rememberCategory(description: string, categoryId: string): Promise<void> {
  const pattern = normalize(description)
  if (!pattern) return
  const existing = await db.rules.filter((r: Rule) => !r.deleted && normalize(r.pattern) === pattern).first()
  await db.rules.put({ id: existing?.id ?? newId(), pattern, categoryId, updatedAt: Date.now(), deleted: 0, dirty: 1 })
  notifyLocalChange()
}
