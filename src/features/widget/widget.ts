import { registerPlugin } from '@capacitor/core'
import { liveQuery } from 'dexie'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import { dayKey } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthOf, shiftMonth } from '../../lib/months'
import { isAndroidApp } from '../../lib/platform'
import { inMonth, total } from '../expenses/logic'

/** The native side lives in android/app/src/main/java/.../WidgetPlugin.kt. */
interface WidgetPlugin {
  update(summary: { month: string; spent: string; detail: string }): Promise<void>
}

const Widget = registerPlugin<WidgetPlugin>('Widget')

/** Keeps the home-screen widget showing the month's spending, redrawn whenever the expenses change. */
export function startWidgetSync(): void {
  if (!isAndroidApp()) return
  liveQuery(async () => {
    const month = monthOf(dayKey())
    const [byDate, byInvoice] = await Promise.all([
      db.expenses.where('date').between(`${shiftMonth(month, -2)}-01`, `${month}-31`, true, true).toArray(),
      db.expenses.where('invoiceMonth').equals(month).toArray(),
    ])
    const rows = inMonth(alive([...new Map([...byDate, ...byInvoice].map((e) => [e.id, e])).values()]), month)
    const today = rows.filter((e) => e.date === dayKey() && e.method !== 'credit')
    return { month, spent: formatMoney(total(rows)), detail: today.length ? `hoje ${formatMoney(total(today))}` : 'nada lançado hoje' }
  }).subscribe({
    next: (summary) => void Widget.update(summary).catch(() => undefined),
    error: () => undefined,
  })
}
