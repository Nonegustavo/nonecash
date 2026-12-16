import { Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, Field, Segmented, Select, TextInput, cx } from '../../components/ui'
import { useCards, useCategories, useRules, useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Expense, PaymentMethod } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { successFeedback } from '../../lib/haptics'
import { formatMoney, splitInstallments } from '../../lib/money'
import { METHODS, suggestCategory } from './logic'
import { relabelPurchase, rememberCategory, removePurchase, restoreRows, savePurchase } from './store'

/** What a new expense starts with: an expense that came in (a bank notification, the Claude connector). */
export type ExpensePrefill = Pick<Expense, 'date' | 'amountCents' | 'description' | 'source'> & Partial<Pick<Expense, 'method' | 'cardId'>>

/** Log a new expense, or edit one (an installment edits only the description and category of its purchase). */
export function ExpenseForm({
  editing,
  prefill,
  onSaved,
  onClose,
}: {
  editing?: Expense
  prefill?: ExpensePrefill
  /** After a new expense is stored (a pending one then goes away). */
  onSaved?: () => Promise<void>
  onClose: () => void
}) {
  const start = editing ?? prefill
  const settings = useSettings()
  const categories = useCategories() ?? []
  const cards = useCards() ?? []
  const rules = useRules() ?? []
  const history = useLiveQuery(() => db.expenses.orderBy('date').reverse().limit(500).toArray(), []) ?? []

  const installment = editing?.installment
  const [cents, setCents] = useState(start?.amountCents ?? 0)
  const [description, setDescription] = useState(start?.description ?? '')
  const [categoryId, setCategoryId] = useState<string | undefined>(editing?.categoryId)
  // Until a category is picked by hand, it follows the description (rules, then the same text before).
  const [picked, setPicked] = useState(Boolean(editing))
  const [method, setMethod] = useState<PaymentMethod>(start?.method ?? 'pix')
  const [cardId, setCardId] = useState(start?.cardId ?? settings.defaultCardId)
  const [installments, setInstallments] = useState(1)
  const [date, setDate] = useState(start?.date ?? dayKey())
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)

  const suggested = picked ? undefined : suggestCategory(description, rules, history, categories)
  const category = picked ? categoryId : suggested
  const card = cards.find((c) => c.id === (cardId ?? cards[0]?.id))
  const credit = method === 'credit'
  const valid = cents > 0 && description.trim() !== '' && (!credit || card !== undefined)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    try {
      if (installment && editing) {
        await relabelPurchase(editing, { description: description.trim(), categoryId: category })
      } else {
        await savePurchase(
          { id: editing?.id, date, totalCents: cents, description, categoryId: category, method, cardId: card?.id, installments: credit ? installments : 1, source: start?.source ?? 'manual' },
          credit ? card : undefined,
          editing,
        )
      }
      if (remember && category) await rememberCategory(description, category)
      if (!editing) await onSaved?.()
      successFeedback()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!editing) return
    const ids = await removePurchase(editing)
    onClose()
    showToast({
      message: ids.length > 1 ? `Compra apagada (${ids.length} parcelas)` : 'Gasto apagado',
      action: { label: 'Desfazer', onClick: () => void restoreRows(ids) },
    })
  }

  const parts = credit && installments > 1 ? splitInstallments(cents, installments) : []

  return (
    <Modal open title={editing ? 'Editar gasto' : prefill ? 'Confirmar gasto' : 'Novo gasto'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {installment ? (
          <p className="rounded-xl bg-surface-2 p-3 text-sm text-ink-2">
            Parcela {installment.n} de {installment.total}, {formatMoney(editing!.amountCents)}. Aqui você muda a descrição e a
            categoria de todas as parcelas. Para mudar o valor, apague a compra e lance de novo.
          </p>
        ) : (
          <MoneyInput value={cents} onChange={setCents} aria-label="Valor" autoFocus={!editing} />
        )}

        <Field label="Descrição">
          <TextInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mercado, Uber, farmácia…" required />
        </Field>

        <Field label="Categoria" group>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => {
                  setPicked(true)
                  setCategoryId(category === c.id ? undefined : c.id)
                }}
                className={cx(
                  'rounded-full border px-3 py-1.5 text-sm transition',
                  category === c.id ? 'border-accent-ink bg-accent text-on-accent' : 'border-line text-ink-2 hover:bg-surface-2',
                )}
              >
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
          {!picked && suggested && <span className="mt-1 block text-xs text-muted">Sugerida pela descrição.</span>}
        </Field>

        {picked && category && description.trim() && (
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Sempre usar esta categoria para “{description.trim()}”
          </label>
        )}

        {!installment && (
          <>
            <Field label="Forma de pagamento" group>
              <Segmented label="Forma de pagamento" value={method} options={METHODS} onChange={setMethod} />
            </Field>

            {credit &&
              (cards.length === 0 ? (
                <p className="text-sm text-critical">Cadastre um cartão em Ajustes para lançar no crédito.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Cartão">
                    <Select value={card?.id} onChange={(e) => setCardId(e.target.value)}>
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Parcelas">
                    <Select value={installments} onChange={(e) => setInstallments(Number(e.target.value))} disabled={Boolean(editing)}>
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? 'À vista' : `${n}x`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              ))}
            {parts.length > 1 && (
              <p className="text-sm text-ink-2">
                {installments}x de {formatMoney(parts[parts.length - 1])}
                {parts[0] !== parts[parts.length - 1] && ` (a primeira de ${formatMoney(parts[0])})`}, uma em cada fatura.
              </p>
            )}

            <Field label="Data">
              <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
          </>
        )}

        <div className="flex gap-2">
          {editing && (
            <Button variant="ghost" onClick={() => void remove()} aria-label="Apagar">
              <Trash2 size={18} /> Apagar
            </Button>
          )}
          <Button type="submit" variant="primary" className="flex-1" disabled={!valid || busy}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
