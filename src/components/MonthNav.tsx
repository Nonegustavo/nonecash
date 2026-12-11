import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { MonthKey } from '../db/types'
import { monthLabel, shiftMonth } from '../lib/months'
import { IconButton } from './ui'

/** ‹ dezembro de 2026 › */
export function MonthNav({ month, onChange }: { month: MonthKey; onChange: (month: MonthKey) => void }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-line bg-surface px-1 py-1">
      <IconButton label="Mês anterior" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={20} />
      </IconButton>
      <span className="font-medium first-letter:uppercase">{monthLabel(month)}</span>
      <IconButton label="Próximo mês" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={20} />
      </IconButton>
    </div>
  )
}
