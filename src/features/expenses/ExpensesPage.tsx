import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Receipt } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { MonthNav } from '../../components/MonthNav'
import { Button, Card, Empty, Page, SkeletonCard } from '../../components/ui'
import { useCards, useCategories } from '../../db/hooks'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import type { Expense, MonthKey } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { shiftMonth } from '../../lib/months'
import { ExpenseForm } from './ExpenseForm'
import { inMonth, methodLabel, total } from './logic'
import { useMonth } from './useMonth'

/** The month's expenses: card rows by their invoice, the rest by the day of the purchase. */
async function monthExpenses(month: MonthKey): Promise<Expense[]> {
  // A card purchase can sit in an invoice up to two months after its day; installments, much later.
  const [byDate, byInvoice] = await Promise.all([
    db.expenses.where('date').between(`${shiftMonth(month, -2)}-01`, `${month}-31`, true, true).toArray(),
    db.expenses.where('invoiceMonth').equals(month).toArray(),
  ])
  const unique = new Map([...byDate, ...byInvoice].map((e) => [e.id, e]))
  return inMonth(alive([...unique.values()]), month).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
}

export default function ExpensesPage() {
  const [month, setMonth] = useMonth()
  const [params, setParams] = useSearchParams()
  const expenses = useLiveQuery(() => monthExpenses(month), [month])
  const categories = useCategories() ?? []
  const cards = useCards() ?? []
  const [editing, setEditing] = useState<Expense | undefined>()
  const adding = params.get('novo') === '1'

  const closeForm = () => {
    setEditing(undefined)
    if (adding)
      setParams(
        (current) => {
          const copy = new URLSearchParams(current)
          copy.delete('novo')
          return copy
        },
        { replace: true },
      )
  }
  const openNew = () =>
    setParams((current) => {
      const copy = new URLSearchParams(current)
      copy.set('novo', '1')
      return copy
    })

  const days = new Map<string, Expense[]>()
  for (const e of expenses ?? []) days.set(e.date, [...(days.get(e.date) ?? []), e])

  return (
    <Page
      title="Gastos"
      icon={Receipt}
      tone="expenses"
      actions={
        <Button variant="primary" onClick={openNew}>
          <Plus size={18} /> Gasto
        </Button>
      }
    >
      <MonthNav month={month} onChange={setMonth} />
      {expenses === undefined ? (
        <SkeletonCard />
      ) : (
        <>
          <Card>
            <p className="text-sm text-ink-2">Total do mês</p>
            <p className="text-3xl font-semibold tabular-nums">{formatMoney(total(expenses))}</p>
            <p className="mt-1 text-xs text-muted">No crédito, conta o mês em que a fatura é paga.</p>
          </Card>
          {expenses.length === 0 ? (
            <Empty>Nenhum gasto neste mês.</Empty>
          ) : (
            [...days].map(([day, rows]) => (
              <Card key={day} title={<span className="first-letter:uppercase">{formatDay(day, "EEEE, d 'de' MMMM")}</span>}>
                <ul className="-my-2 divide-y divide-line">
                  {rows.map((e) => {
                    const category = categories.find((c) => c.id === e.categoryId)
                    const card = cards.find((c) => c.id === e.cardId)
                    const how = e.method === 'credit' ? (card?.name ?? 'Crédito') : methodLabel(e.method)
                    const part = e.installment ? ` · ${e.installment.n}/${e.installment.total}` : ''
                    return (
                      <li key={e.id}>
                        <button type="button" onClick={() => setEditing(e)} className="flex w-full items-center gap-3 py-2 text-left">
                          <span className="text-xl" aria-hidden>
                            {category?.emoji ?? '💸'}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{e.description}</span>
                            <span className="block truncate text-xs text-ink-2">
                              {category?.name ?? 'Sem categoria'} · {how}
                              {part}
                            </span>
                          </span>
                          <span className="font-medium tabular-nums">{formatMoney(e.amountCents)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
      {(adding || editing) && <ExpenseForm key={editing?.id ?? 'new'} editing={editing} onClose={closeForm} />}
    </Page>
  )
}
