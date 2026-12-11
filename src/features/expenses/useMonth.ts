import { useSearchParams } from 'react-router'
import type { MonthKey } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { monthOf } from '../../lib/months'

/** The month on screen, kept in the address (?mes=2026-12) so going back returns to it. */
export function useMonth(): [MonthKey, (month: MonthKey) => void] {
  const [params, setParams] = useSearchParams()
  const asked = params.get('mes')
  const month = asked && /^\d{4}-\d{2}$/.test(asked) ? asked : monthOf(dayKey())
  const setMonth = (next: MonthKey) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next === monthOf(dayKey())) copy.delete('mes')
        else copy.set('mes', next)
        return copy
      },
      { replace: true },
    )
  return [month, setMonth]
}
