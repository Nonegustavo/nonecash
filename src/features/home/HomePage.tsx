import { useLiveQuery } from 'dexie-react-hooks'
import { CreditCard, Plus, Wallet } from 'lucide-react'
import { Link } from 'react-router'
import { MonthNav } from '../../components/MonthNav'
import { Card, Empty, Meter, Page, SkeletonCard } from '../../components/ui'
import { useCards, useCategories } from '../../db/hooks'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import type { MonthKey } from '../../db/types'
import { formatMoney } from '../../lib/money'
import { dayOfMonth, shiftMonth } from '../../lib/months'
import { byCategory, inMonth, total } from '../expenses/logic'
import { useMonth } from '../expenses/useMonth'

async function monthRows(month: MonthKey) {
  const [byDate, byInvoice] = await Promise.all([
    db.expenses.where('date').between(`${shiftMonth(month, -2)}-01`, `${month}-31`, true, true).toArray(),
    db.expenses.where('invoiceMonth').equals(month).toArray(),
  ])
  return inMonth(alive([...new Map([...byDate, ...byInvoice].map((e) => [e.id, e])).values()]), month)
}

export default function HomePage() {
  const [month, setMonth] = useMonth()
  const rows = useLiveQuery(() => monthRows(month), [month])
  const categories = useCategories() ?? []
  const cards = useCards() ?? []

  return (
    <Page title="NoneCash" icon={Wallet} tone="home">
      <MonthNav month={month} onChange={setMonth} />
      {rows === undefined ? (
        <SkeletonCard />
      ) : (
        <>
          <Card>
            <p className="text-sm text-ink-2">Gasto no mês</p>
            <p className="text-3xl font-semibold tabular-nums">{formatMoney(total(rows))}</p>
            <Link
              to="/gastos?novo=1"
              className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-white hover:brightness-110"
            >
              <Plus size={18} /> Lançar gasto
            </Link>
          </Card>

          <Card title="Por categoria">
            {rows.length === 0 ? (
              <Empty>Nada lançado neste mês.</Empty>
            ) : (
              <ul className="space-y-3">
                {byCategory(rows).map(({ categoryId, cents }) => {
                  const category = categories.find((c) => c.id === categoryId)
                  const limit = category?.monthlyLimitCents
                  return (
                    <li key={categoryId ?? 'none'}>
                      <div className="flex justify-between text-sm">
                        <span>
                          {category?.emoji ?? '💸'} {category?.name ?? 'Sem categoria'}
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(cents)}
                          {limit ? <span className="text-muted"> de {formatMoney(limit)}</span> : null}
                        </span>
                      </div>
                      {limit ? <Meter value={cents} max={limit} label={`${category?.name} contra o limite`} tone="expenses" /> : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {cards.length > 0 && (
            <Card title="Faturas deste mês" icon={CreditCard} tone="bills">
              <ul className="-my-2 divide-y divide-line">
                {cards.map((card) => {
                  const invoice = rows.filter((e) => e.method === 'credit' && e.cardId === card.id)
                  return (
                    <li key={card.id} className="flex items-center justify-between py-2">
                      <span>
                        <span className="mr-2 inline-block size-3 rounded-full" style={{ background: card.color }} aria-hidden />
                        {card.name}
                        <span className="block text-xs text-ink-2">vence em {dayOfMonth(month, card.paymentDay).split('-').reverse().slice(0, 2).join('/')}</span>
                      </span>
                      <span className="font-medium tabular-nums">{formatMoney(total(invoice))}</span>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </>
      )}
    </Page>
  )
}
