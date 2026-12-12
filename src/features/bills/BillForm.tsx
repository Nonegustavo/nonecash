import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, Field, Segmented, Select, Switch, TextInput } from '../../components/ui'
import { useCards, useCategories } from '../../db/hooks'
import { remove, restore, save } from '../../db/repo'
import { db } from '../../db/schema'
import type { Bill, PaymentMethod } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { METHODS } from '../expenses/logic'

type Due = 'day' | 'businessDay'
type Freq = 'monthly' | 'weekly'

const whole = (text: string, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number(text)) || min))

/** A recurring bill or subscription: rent, power, a streaming service. */
export function BillForm({ editing, onClose }: { editing?: Bill; onClose: () => void }) {
  const categories = useCategories() ?? []
  const cards = useCards() ?? []
  const [name, setName] = useState(editing?.name ?? '')
  const [cents, setCents] = useState(editing?.amountCents ?? 0)
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [method, setMethod] = useState<PaymentMethod>(editing?.method ?? 'boleto')
  const [cardId, setCardId] = useState(editing?.cardId ?? '')
  const [freq, setFreq] = useState<Freq>(editing?.recurrence.freq ?? 'monthly')
  const [interval, setInterval] = useState(String(editing?.recurrence.interval ?? 1))
  const [due, setDue] = useState<Due>(editing?.businessDay ? 'businessDay' : 'day')
  const [day, setDay] = useState(
    String(editing?.businessDay ?? (editing?.recurrence.freq === 'monthly' ? editing.recurrence.dayOfMonth : '') ?? ''),
  )
  const [start, setStart] = useState(editing?.start ?? dayKey())
  const [end, setEnd] = useState(editing?.end ?? '')
  const [autoDebit, setAutoDebit] = useState(editing?.autoDebit ?? false)
  const [estimated, setEstimated] = useState(editing?.estimated ?? false)

  const credit = method === 'credit'
  const card = cards.find((c) => c.id === cardId) ?? cards[0]
  const valid = name.trim() !== '' && cents > 0 && (!credit || card) && (freq === 'weekly' || day.trim() !== '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid) return
    const every = whole(interval, 1, 24)
    const n = whole(day, 1, due === 'day' ? 31 : 23)
    await save(db.bills, {
      id: editing?.id,
      name: name.trim(),
      amountCents: cents,
      categoryId: categoryId || undefined,
      method,
      cardId: credit ? card?.id : undefined,
      recurrence: freq === 'weekly' ? { freq, interval: every } : { freq, interval: every, dayOfMonth: due === 'day' ? n : 1 },
      start,
      end: end || undefined,
      count: editing?.count,
      businessDay: freq === 'monthly' && due === 'businessDay' ? n : undefined,
      autoDebit: autoDebit || undefined,
      estimated: estimated || undefined,
    })
    onClose()
  }

  async function drop() {
    if (!editing) return
    await remove(db.bills, editing.id)
    onClose()
    showToast({ message: 'Conta apagada', action: { label: 'Desfazer', onClick: () => void restore(db.bills, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar conta' : 'Nova conta'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required placeholder="Aluguel, luz, streaming…" />
        </Field>
        <Field label={estimated ? 'Valor (estimado)' : 'Valor'}>
          <MoneyInput value={cents} onChange={setCents} />
        </Field>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Valor muda todo mês
            <span className="block text-xs text-muted">Você confirma o valor certo ao pagar.</span>
          </span>
          <Switch checked={estimated} onChange={setEstimated} label="Valor muda todo mês" />
        </label>
        <Field label="Categoria">
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Forma de pagamento" group>
          <Segmented label="Forma de pagamento" value={method} options={METHODS} onChange={setMethod} />
        </Field>
        {credit &&
          (cards.length === 0 ? (
            <p className="text-sm text-critical">Cadastre um cartão em Ajustes para uma conta no crédito.</p>
          ) : (
            <Field label="Cartão" hint="Uma conta no cartão entra na fatura sozinha no dia dela.">
              <Select value={card?.id} onChange={(e) => setCardId(e.target.value)}>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        {!credit && (
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Débito automático
              <span className="block text-xs text-muted">Conta como paga no dia, sem você marcar.</span>
            </span>
            <Switch checked={autoDebit} onChange={setAutoDebit} label="Débito automático" />
          </label>
        )}
        <Field label="Repete" group>
          <Segmented
            label="Repete"
            value={freq}
            options={[
              { value: 'monthly', label: 'Por mês' },
              { value: 'weekly', label: 'Por semana' },
            ]}
            onChange={setFreq}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={freq === 'monthly' ? 'A cada quantos meses' : 'A cada quantas semanas'}>
            <TextInput inputMode="numeric" value={interval} onChange={(e) => setInterval(e.target.value)} />
          </Field>
          {freq === 'monthly' && (
            <Field label={due === 'day' ? 'Vence no dia' : 'Vence no dia útil nº'}>
              <TextInput inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} required />
            </Field>
          )}
        </div>
        {freq === 'monthly' && (
          <Segmented
            label="Como conta o vencimento"
            value={due}
            options={[
              { value: 'day', label: 'Dia do mês' },
              { value: 'businessDay', label: 'Dia útil' },
            ]}
            onChange={setDue}
          />
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={freq === 'weekly' ? 'Primeira vez' : 'A partir de'}>
            <TextInput type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <Field label="Até (opcional)">
            <TextInput type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <div className="flex gap-2">
          {editing && (
            <Button variant="ghost" onClick={() => void drop()}>
              Apagar
            </Button>
          )}
          <Button type="submit" variant="primary" className="flex-1" disabled={!valid}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
