import { registerPlugin } from '@capacitor/core'
import { liveQuery } from 'dexie'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import { dayKey } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthOf, shiftMonth } from '../../lib/months'
import { isAndroidApp } from '../../lib/platform'
import { billsOfMonth } from '../bills/logic'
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
    const spentToday = today.length ? `hoje ${formatMoney(total(today))}` : 'nada lançado hoje'
    const [bills, payments] = await Promise.all([db.bills.toArray(), db.billPayments.toArray()])
    const next = [month, shiftMonth(month, 1)]
      .flatMap((m) => billsOfMonth(alive(bills), payments, m))
      .find((item) => !item.payment && item.due >= dayKey())
    const bill = next ? ` · ${next.bill.name} dia ${Number(next.due.slice(8))}` : ''
    return { month, spent: formatMoney(total(rows)), detail: spentToday + bill }
  }).subscribe({
    next: (summary) => void Widget.update(summary).catch(() => undefined),
    error: () => undefined,
  })
}
