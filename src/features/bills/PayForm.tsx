import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { Button, Field, TextInput } from '../../components/ui'
import type { Bill, MonthKey } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { successFeedback } from '../../lib/haptics'
import { monthLabel } from '../../lib/months'
import { payBill } from './store'

/** "Paguei": the amount (it may differ from the estimate) and the day. */
export function PayForm({ bill, month, amountCents, onClose }: { bill: Bill; month: MonthKey; amountCents: number; onClose: () => void }) {
  const [cents, setCents] = useState(amountCents)
  const [date, setDate] = useState(dayKey())

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (cents <= 0) return
    await payBill(bill, month, cents, date)
    successFeedback()
    onClose()
  }

  return (
    <Modal open title={`Paguei ${bill.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-2 first-letter:uppercase">Conta de {monthLabel(month)}. Vira um gasto do dia em que você pagou.</p>
        <Field label="Valor pago">
          <MoneyInput value={cents} onChange={setCents} autoFocus={bill.estimated} />
        </Field>
        <Field label="Pago em">
          <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Button type="submit" variant="primary" className="w-full" disabled={cents <= 0}>
          Marcar como paga
        </Button>
      </form>
    </Modal>
  )
}
