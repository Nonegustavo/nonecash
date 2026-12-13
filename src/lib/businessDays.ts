import type { DayKey, MonthKey } from '../db/types'
import { shiftDay } from './dates'
import { daysInMonth, dayOfMonth } from './months'

const pad = (n: number) => String(n).padStart(2, '0')

/** Easter Sunday of a year (the Gregorian computation), which moves Sexta-feira Santa. */
function easter(year: number): DayKey {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${pad(month)}-${pad(day)}`
}

const FIXED = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']

/** The national holidays of a year (fixed ones and Sexta-feira Santa). State and city holidays aren't in it. */
export function nationalHolidays(year: number): Set<DayKey> {
  const goodFriday = new Date(`${easter(year)}T12:00:00Z`)
  goodFriday.setUTCDate(goodFriday.getUTCDate() - 2)
  return new Set([...FIXED.map((md) => `${year}-${md}`), goodFriday.toISOString().slice(0, 10)])
}

/** Monday to Friday and not a national holiday. */
export function isBusinessDay(day: DayKey): boolean {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  return !nationalHolidays(Number(day.slice(0, 4))).has(day)
}

/** The n-th business day of a month (5 = quinto dia útil); the last one when the month has fewer. */
export function nthBusinessDay(month: MonthKey, n: number): DayKey {
  let found: DayKey = dayOfMonth(month, 1)
  let count = 0
  for (let d = 1; d <= daysInMonth(month); d++) {
    const day = dayOfMonth(month, d)
    if (!isBusinessDay(day)) continue
    found = day
    if (++count === Math.max(1, n)) break
  }
  return found
}

/** The day itself when it is a business day, or else the last business day before it (a Saturday the 5th → Friday the 4th). */
export function businessDayOnOrBefore(day: DayKey): DayKey {
  let found = day
  while (!isBusinessDay(found)) found = shiftDay(found, -1)
  return found
}
