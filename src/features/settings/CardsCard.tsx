import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, Card, Empty, Field, TextInput } from '../../components/ui'
import { useCards } from '../../db/hooks'
import { remove, restore, save } from '../../db/repo'
import { db } from '../../db/schema'
import type { Card as CreditCard } from '../../db/types'

const COLORS = ['#6366F1', '#8B5CF6', '#EC4899', '#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#0EA5E9', '#64748B']

const day = (text: string) => Math.min(31, Math.max(1, Math.floor(Number(text)) || 1))

function CardForm({ editing, onClose }: { editing?: CreditCard; onClose: () => void }) {
  const [name, setName] = useState(editing?.name ?? '')
  const [closing, setClosing] = useState(String(editing?.closingDay ?? ''))
  const [payment, setPayment] = useState(String(editing?.paymentDay ?? ''))
  const [color, setColor] = useState(editing?.color ?? COLORS[0])

  async function submit(event: FormEvent) {
    event.preventDefault()
    await save(db.cards, { id: editing?.id, bankId: editing?.bankId, name: name.trim(), closingDay: day(closing), paymentDay: day(payment), color })
    onClose()
  }

  async function drop() {
    if (!editing) return
    await remove(db.cards, editing.id)
    onClose()
    showToast({ message: 'Cartão apagado', action: { label: 'Desfazer', onClick: () => void restore(db.cards, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar cartão' : 'Novo cartão'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required placeholder="Nubank, Inter…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha no dia" hint="Compras depois dele vão para a fatura seguinte.">
            <TextInput inputMode="numeric" value={closing} onChange={(e) => setClosing(e.target.value)} required />
          </Field>
          <Field label="Vence no dia">
            <TextInput inputMode="numeric" value={payment} onChange={(e) => setPayment(e.target.value)} required />
          </Field>
        </div>
        <Field label="Cor" group>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className="size-8 rounded-full ring-offset-2 ring-offset-surface aria-pressed:ring-2 aria-pressed:ring-accent-ink"
                style={{ background: c }}
              />
            ))}
          </div>
        </Field>
        <div className="flex gap-2">
          {editing && (
            <Button variant="ghost" onClick={() => void drop()}>
              Apagar
            </Button>
          )}
          <Button type="submit" variant="primary" className="flex-1">
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function CardsCard() {
  const cards = useCards()
  const [editing, setEditing] = useState<CreditCard | 'new' | undefined>()
  return (
    <Card
      title="Cartões de crédito"
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={16} /> Cartão
        </Button>
      }
    >
      {cards?.length === 0 ? (
        <Empty>Nenhum cartão ainda.</Empty>
      ) : (
        <ul className="-my-2 divide-y divide-line">
          {cards?.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setEditing(c)} className="flex w-full items-center gap-3 py-2 text-left">
                <span className="size-3 rounded-full" style={{ background: c.color }} aria-hidden />
                <span className="flex-1">{c.name}</span>
                <span className="text-xs text-ink-2">
                  fecha dia {c.closingDay}, vence dia {c.paymentDay}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <CardForm editing={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </Card>
  )
}
