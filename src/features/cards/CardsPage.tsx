import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { Button, Card, Columns, Disclosure, Empty, Page, SkeletonCard, cx } from '../../components/ui'
import { useCards, useCategories } from '../../db/hooks'
import { remove, save } from '../../db/repo'
import { db } from '../../db/schema'
import type { Card as CreditCardRow, Expense, MonthKey, Statement } from '../../db/types'
import { dayKey, formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthLabel, shiftMonth } from '../../lib/months'
import { invoiceDates, invoiceRows, invoiceState, openInvoice, sum, type InvoiceState } from './logic'

const STATE_LABEL: Record<InvoiceState, string> = { open: 'aberta', closed: 'fechada', due: 'vence hoje', past: 'vencida' }
const short = (day: string) => formatDay(day, "d 'de' MMM")

/** The total the bank closed an invoice at, to see if something is missing in the app. */
function StatementForm({ card, month, current, onClose }: { card: CreditCardRow; month: MonthKey; current?: Statement; onClose: () => void }) {
  const [cents, setCents] = useState(current?.totalCents ?? 0)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (cents > 0) await save(db.statements, { id: `${card.id}:${month}`, cardId: card.id, month, totalCents: cents })
    else if (current) await remove(db.statements, current.id)
    onClose()
  }
  return (
    <Modal open title={`Fatura do ${card.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-2 first-letter:uppercase">
          Valor da fatura de {monthLabel(month)} que o banco mostra. O app compara com os gastos lançados.
        </p>
        <MoneyInput value={cents} onChange={setCents} aria-label="Total da fatura" autoFocus />
        <Button type="submit" variant="primary" className="w-full">
          Salvar
        </Button>
      </form>
    </Modal>
  )
}

function CardInvoices({ card, expenses, statements }: { card: CreditCardRow; expenses: Expense[]; statements: Statement[] }) {
  const categories = useCategories() ?? []
  const today = dayKey()
  const open = openInvoice(card, today)
  const [month, setMonth] = useState(open)
  const [typing, setTyping] = useState(false)
  const rows = invoiceRows(expenses, card.id, month).sort((a, b) => b.date.localeCompare(a.date))
  const total = sum(rows)
  const { closing, due } = invoiceDates(card, month)
  const state = invoiceState(card, month, today)
  const statement = statements.find((s) => s.id === `${card.id}:${month}` && !s.deleted)
  const diff = statement ? statement.totalCents - total : 0
  const ahead = [1, 2, 3].map((i) => shiftMonth(open, i)).map((m) => ({ month: m, cents: sum(invoiceRows(expenses, card.id, m)) }))

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ background: card.color }} aria-hidden />
          {card.name}
        </span>
      }
    >
      <div className="mb-3 flex gap-1 overflow-x-auto">
        {[-2, -1, 0, 1, 2].map((i) => {
          const m = shiftMonth(open, i)
          return (
            <button
              key={m}
              type="button"
              aria-pressed={m === month}
              onClick={() => setMonth(m)}
              className={cx('rounded-full px-3 py-1 text-sm whitespace-nowrap', m === month ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink-2')}
            >
              {monthLabel(m).replace(/ de \d+$/, '')}
            </button>
          )
        })}
      </div>
      <p className="font-mono text-3xl font-medium tabular-nums">{formatMoney(total)}</p>
      <p className="text-sm text-ink-2">
        Fatura {STATE_LABEL[state]} · fecha {short(closing)} · vence {short(due)}
      </p>
      {statement ? (
        <p className={cx('mt-1 text-sm', diff === 0 ? 'text-good' : 'text-critical')}>
          Banco: {formatMoney(statement.totalCents)}
          {diff === 0 ? ', bate com o app.' : diff > 0 ? `, faltam ${formatMoney(diff)} lançados aqui.` : `, o app tem ${formatMoney(-diff)} a mais.`}{' '}
          <button type="button" className="hit underline" onClick={() => setTyping(true)}>
            mudar
          </button>
        </p>
      ) : (
        state !== 'open' && (
          <button type="button" className="hit mt-1 text-sm text-accent-ink underline" onClick={() => setTyping(true)}>
            Conferir com o valor do banco
          </button>
        )
      )}
      {rows.length === 0 ? (
        <Empty>Nada nesta fatura.</Empty>
      ) : (
        <Disclosure
          summary={`${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}`}
          className="mt-3"
        >
          <ul className="mt-2 divide-y divide-line">
            {rows.map((e) => (
              <li key={e.id} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  {categories.find((c) => c.id === e.categoryId)?.emoji ?? '💸'} {e.description}
                  {e.installment && <span className="text-ink-2"> {e.installment.n}/{e.installment.total}</span>}
                </span>
                <span className="font-mono tabular-nums">{formatMoney(e.amountCents)}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      <div className="mt-3 border-t border-line pt-3 text-sm">
        <p className="mb-1 text-ink-2">Já comprometido nas próximas faturas</p>
        <ul className="grid grid-cols-3 gap-2">
          {ahead.map((a) => (
            <li key={a.month}>
              <span className="block text-xs text-muted first-letter:uppercase">{monthLabel(a.month).replace(/ de \d+$/, '')}</span>
              <span className="font-mono tabular-nums">{formatMoney(a.cents)}</span>
            </li>
          ))}
        </ul>
      </div>
      {typing && <StatementForm card={card} month={month} current={statement} onClose={() => setTyping(false)} />}
    </Card>
  )
}

export default function CardsPage() {
  const cards = useCards()
  const from = shiftMonth(dayKey().slice(0, 7), -3)
  const expenses = useLiveQuery(() => db.expenses.where('invoiceMonth').aboveOrEqual(from).toArray(), [from])
  const statements = useLiveQuery(() => db.statements.toArray(), [])
  return (
    <Page title="Cartões" tone="bills" back={{ to: '/contas', label: 'Contas' }} wide="columns">
      {!cards || !expenses || !statements ? (
        // Where the first card comes, as wide as it will be.
        <Columns cols={4}>
          <SkeletonCard />
        </Columns>
      ) : cards.length === 0 ? (
        <Empty>Cadastre seus cartões em Ajustes para ver as faturas aqui.</Empty>
      ) : (
        // On the computer the cards go side by side, one per column.
        <Columns cols={4}>
          {cards.map((card) => (
            <CardInvoices key={card.id} card={card} expenses={expenses} statements={statements} />
          ))}
        </Columns>
      )}
    </Page>
  )
}
