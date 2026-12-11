import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, Card, Field, TextInput } from '../../components/ui'
import { useCategories, useRules } from '../../db/hooks'
import { remove, restore, save } from '../../db/repo'
import { db } from '../../db/schema'
import type { Category } from '../../db/types'
import { formatMoney } from '../../lib/money'

function CategoryForm({ editing, order, onClose }: { editing?: Category; order: number; onClose: () => void }) {
  const [name, setName] = useState(editing?.name ?? '')
  const [emoji, setEmoji] = useState(editing?.emoji ?? '💸')
  const [limit, setLimit] = useState(editing?.monthlyLimitCents ?? 0)
  const rules = (useRules() ?? []).filter((r) => editing && r.categoryId === editing.id)

  async function submit(event: FormEvent) {
    event.preventDefault()
    await save(db.categories, { id: editing?.id, name: name.trim(), emoji: emoji.trim() || '💸', order: editing?.order ?? order, monthlyLimitCents: limit || undefined })
    onClose()
  }

  async function drop() {
    if (!editing) return
    await remove(db.categories, editing.id)
    onClose()
    showToast({ message: 'Categoria apagada', action: { label: 'Desfazer', onClick: () => void restore(db.categories, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar categoria' : 'Nova categoria'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-[5rem_1fr] gap-3">
          <Field label="Emoji">
            <TextInput value={emoji} onChange={(e) => setEmoji(e.target.value)} className="text-center text-xl" />
          </Field>
          <Field label="Nome">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
        </div>
        <Field label="Limite por mês" hint="Deixe em 0,00 para não ter limite.">
          <MoneyInput value={limit} onChange={setLimit} />
        </Field>
        {rules.length > 0 && (
          <div className="text-sm">
            <p className="font-medium text-ink-2">Descrições que caem aqui</p>
            <ul className="mt-1 flex flex-wrap gap-2">
              {rules.map((r) => (
                <li key={r.id} className="flex items-center gap-1 rounded-full bg-surface-2 py-1 pr-1 pl-3">
                  {r.pattern}
                  <button type="button" aria-label={`Tirar ${r.pattern}`} className="rounded-full px-2 text-muted hover:text-ink" onClick={() => void remove(db.rules, r.id)}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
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

export function CategoriesCard() {
  const categories = useCategories() ?? []
  const [editing, setEditing] = useState<Category | 'new' | undefined>()
  return (
    <Card
      title="Categorias"
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={16} /> Categoria
        </Button>
      }
    >
      <ul className="-my-2 divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setEditing(c)} className="flex w-full items-center gap-3 py-2 text-left">
              <span className="text-xl" aria-hidden>
                {c.emoji}
              </span>
              <span className="flex-1">{c.name}</span>
              {c.monthlyLimitCents ? <span className="text-xs text-ink-2">até {formatMoney(c.monthlyLimitCents)}/mês</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {editing && (
        <CategoryForm editing={editing === 'new' ? undefined : editing} order={categories.length} onClose={() => setEditing(undefined)} />
      )}
    </Card>
  )
}
