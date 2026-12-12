import { Inbox, X } from 'lucide-react'
import { useState } from 'react'
import { showToast } from '../../components/Toast'
import { Button, Card, Empty, Page, SkeletonCard } from '../../components/ui'
import { useCards, usePending } from '../../db/hooks'
import { remove, restore } from '../../db/repo'
import { db } from '../../db/schema'
import type { Pending } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { ExpenseForm } from '../expenses/ExpenseForm'
import { methodLabel } from '../expenses/logic'

const SOURCE: Record<string, string> = { notification: 'notificação do banco', claude: 'Claude', statement: 'fatura', manual: 'lançado', import: 'importado' }

/** Expenses that came in by themselves and wait for a yes: nothing becomes an expense without it. */
export default function PendingPage() {
  const pending = usePending()
  const cards = useCards() ?? []
  const [confirming, setConfirming] = useState<Pending | undefined>()

  async function discard(p: Pending) {
    await remove(db.pending, p.id)
    showToast({ message: 'Descartado', action: { label: 'Desfazer', onClick: () => void restore(db.pending, p.id) } })
  }

  return (
    <Page title="Para confirmar" icon={Inbox} tone="expenses" back={{ to: '/gastos', label: 'Gastos' }}>
      {pending === undefined ? (
        <SkeletonCard />
      ) : pending.length === 0 ? (
        <Card>
          <Empty>Nada esperando. Gastos que chegarem pelo Claude (e, no futuro, pelas notificações do banco) aparecem aqui para você confirmar.</Empty>
        </Card>
      ) : (
        <Card>
          <ul className="-my-2 divide-y divide-line">
            {pending.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.description}</p>
                    <p className="text-xs text-ink-2">
                      {formatDay(p.date, "d 'de' MMM")}
                      {p.method && ` · ${p.method === 'credit' ? (cards.find((c) => c.id === p.cardId)?.name ?? 'crédito') : methodLabel(p.method)}`}
                      {` · veio de ${SOURCE[p.source] ?? p.source}`}
                    </p>
                    {p.raw && <p className="mt-1 line-clamp-2 text-xs text-muted">{p.raw}</p>}
                  </div>
                  <span className="font-medium tabular-nums">{formatMoney(p.amountCents)}</span>
                </div>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => setConfirming(p)}>
                    Confirmar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void discard(p)}>
                    <X size={16} /> Descartar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {confirming && (
        <ExpenseForm
          key={confirming.id}
          prefill={confirming}
          onSaved={() => remove(db.pending, confirming.id)}
          onClose={() => setConfirming(undefined)}
        />
      )}
    </Page>
  )
}
