import { LocalNotifications, type ActionPerformed } from '@capacitor/local-notifications'
import { liveQuery } from 'dexie'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import { SETTINGS_ID } from '../../db/schema'
import { dayKey, dayTime } from '../../lib/dates'
import { monthOf } from '../../lib/months'
import { isAndroidApp } from '../../lib/platform'
import { payAutomaticBills, payBill } from '../bills/store'
import { monthExpenses } from '../expenses/queries'
import { noteId, planNotes, REMIND_HOUR, type PlannedNote } from './plan'

const BILL_ACTIONS = 'bill'
const PAID = 'paid'
/** Notes shown at once (a limit) are shown once: their keys are kept here. */
const SHOWN_KEY = 'nonecash:notes-shown'

const pad = (n: number) => String(n).padStart(2, '0')

function shownKeys(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

async function permitted(): Promise<boolean> {
  return (await LocalNotifications.checkPermissions()).display === 'granted'
}

/** Asks the phone for permission to show notifications; true when it's given. */
export async function askPermission(): Promise<boolean> {
  if (!isAndroidApp()) return false
  if (await permitted()) return true
  return (await LocalNotifications.requestPermissions()).display === 'granted'
}

export async function notificationsAllowed(): Promise<boolean> {
  return isAndroidApp() && permitted().catch(() => false)
}

async function plan(): Promise<PlannedNote[]> {
  const today = dayKey()
  const [settings, bills, payments, products, balances, categories, monthRows] = await Promise.all([
    db.settings.get(SETTINGS_ID),
    db.bills.toArray(),
    db.billPayments.toArray(),
    db.products.toArray(),
    db.productBalances.toArray(),
    db.categories.toArray(),
    monthExpenses(monthOf(today)),
  ])
  return planNotes({
    today,
    notify: settings?.notify,
    bills: alive(bills),
    payments,
    products: alive(products),
    balances: alive(balances),
    categories: alive(categories),
    monthRows,
  })
}

/** Puts the planned reminders on the phone in place of the ones this app left there before. */
async function reschedule(): Promise<void> {
  if (!(await permitted())) return
  const notes = await plan()
  const now = Date.now()
  const shown = shownKeys()
  const pending = await LocalNotifications.getPending()
  const ours = pending.notifications.filter((n) => (n.extra as { nonecash?: boolean } | undefined)?.nonecash)
  if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) })

  const items = notes.flatMap((note) => {
    const at = note.day ? dayTime(note.day, `${pad(REMIND_HOUR)}:00`) : undefined
    if (at !== undefined && at <= now) return []
    if (at === undefined && shown.has(note.key)) return []
    return [
      {
        id: noteId(note.key),
        title: note.title,
        body: note.body,
        smallIcon: 'ic_stat_nonecash',
        schedule: at === undefined ? undefined : { at: new Date(at), allowWhileIdle: true },
        actionTypeId: note.bill ? BILL_ACTIONS : undefined,
        extra: { nonecash: true, key: note.key, bill: note.bill },
      },
    ]
  })
  if (items.length) await LocalNotifications.schedule({ notifications: items })
  const shownNow = notes.filter((n) => !n.day).map((n) => n.key)
  // Only the current ones are kept, so the list doesn't grow month after month.
  localStorage.setItem(SHOWN_KEY, JSON.stringify(shownNow))
}

async function onAction(event: ActionPerformed): Promise<void> {
  const extra = event.notification.extra as { bill?: { billId: string; month: string; amountCents: number } } | undefined
  if (event.actionId !== PAID || !extra?.bill) return
  const bill = await db.bills.get(extra.bill.billId)
  if (!bill || bill.deleted) return
  if ((await db.billPayments.get(`${bill.id}:${extra.bill.month}`))?.deleted === 0) return
  await payBill(bill, extra.bill.month, extra.bill.amountCents, dayKey())
}

let timer: ReturnType<typeof setTimeout> | undefined
function soon(): void {
  clearTimeout(timer)
  timer = setTimeout(() => void reschedule().catch(() => undefined), 1500)
}

/**
 * In the Android app: marks the bills that pay themselves, keeps the reminders on the phone in step with
 * the data, and makes the "Paguei" button on a bill's reminder record the payment.
 */
export function startNotifications(): void {
  if (!isAndroidApp()) return
  void LocalNotifications.registerActionTypes({ types: [{ id: BILL_ACTIONS, actions: [{ id: PAID, title: 'Paguei' }] }] }).catch(() => undefined)
  void LocalNotifications.addListener('localNotificationActionPerformed', (event) => void onAction(event).catch(() => undefined))

  const daily = () => void payAutomaticBills(dayKey()).catch(() => undefined)
  daily()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    daily()
    soon()
  })

  liveQuery(async () => {
    // Read only to be told when any of these change.
    await Promise.all([db.settings.get(SETTINGS_ID), db.bills.count(), db.billPayments.count(), db.products.count(), db.categories.count(), db.expenses.count()])
    return Date.now()
  }).subscribe({ next: soon, error: () => undefined })
}

/** Called after the permission is given, so the reminders show without waiting for a change. */
export const refreshNotifications = (): void => soon()
