import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, Card, Empty, Field, TextInput } from '../../components/ui'
import { useBanks } from '../../db/hooks'
import { remove, restore, save } from '../../db/repo'
import { db } from '../../db/schema'
import type { Bank } from '../../db/types'

const COLORS = ['#8B5CF6', '#F97316', '#EF4444', '#0EA5E9', '#22C55E', '#EAB308', '#EC4899', '#14B8A6', '#6366F1', '#64748B']

function BankForm({ editing, onClose }: { editing?: Bank; onClose: () => void }) {
  const [name, setName] = useState(editing?.name ?? '')
  const [group, setGroup] = useState(editing?.conglomerate ?? '')
  const [color, setColor] = useState(editing?.color ?? COLORS[0])

  async function submit(event: FormEvent) {
    event.preventDefault()
    await save(db.banks, { id: editing?.id, name: name.trim(), conglomerate: group.trim() || undefined, color })
    onClose()
  }
  async function drop() {
    if (!editing) return
    await remove(db.banks, editing.id)
    onClose()
    showToast({ message: 'Banco apagado', action: { label: 'Desfazer', onClick: () => void restore(db.banks, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar banco' : 'Novo banco'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Conglomerado (opcional)" hint="Bancos com o mesmo nome aqui dividem a garantia de R$ 250 mil do FGC.">
          <TextInput value={group} onChange={(e) => setGroup(e.target.value)} />
        </Field>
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

export function BanksCard() {
  const banks = useBanks()
  const [editing, setEditing] = useState<Bank | 'new' | undefined>()
  return (
    <Card
      title="Bancos"
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={16} /> Banco
        </Button>
      }
    >
      {banks?.length === 0 ? (
        <Empty>Nenhum banco ainda.</Empty>
      ) : (
        <ul className="-my-2 divide-y divide-line">
          {banks?.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => setEditing(b)} className="flex w-full items-center gap-3 py-2 text-left">
                <span className="size-3 rounded-full" style={{ background: b.color }} aria-hidden />
                <span className="flex-1">{b.name}</span>
                {b.conglomerate && <span className="text-xs text-ink-2">{b.conglomerate}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <BankForm key={editing === 'new' ? 'new' : editing.id} editing={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </Card>
  )
}
