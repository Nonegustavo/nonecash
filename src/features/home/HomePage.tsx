import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, CreditCard, Eye, EyeOff, Inbox, Landmark, Plus, Wallet } from 'lucide-react'
import { Link } from 'react-router'
import { MonthNav } from '../../components/MonthNav'
import { Card, Empty, IconButton, Meter, Page, SkeletonCard, cx } from '../../components/ui'
import { useBillPayments, useBills, useCards, useCategories, usePending, useProductBalances, useProducts, useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import { updateSettings } from '../../db/settings'
import type { Cents } from '../../db/types'
import { dayKey, daysBetween, formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthOf, shiftMonth } from '../../lib/months'
import { billsOfMonth, nextRuleDay, paysItself, untilPayday } from '../bills/logic'
import { invoiceDates, invoiceRows, openInvoice, sum } from '../cards/logic'
import { byCategory, total } from '../expenses/logic'
import { useAverageBefore, useMonthExpenses } from '../expenses/queries'
import { useMonth } from '../expenses/useMonth'
import { latestBalance } from '../invest/logic'

const short = (day: string) => formatDay(day, "d 'de' MMM")

export default function HomePage() {
  const [month, setMonth] = useMonth()
  const rows = useMonthExpenses(month)
  const average = useAverageBefore(month)
  const settings = useSettings()
  const categories = useCategories() ?? []
  const cards = useCards() ?? []
  const pending = usePending() ?? []
  const bills = useBills() ?? []
  const payments = useBillPayments() ?? []
  const products = useProducts() ?? []
  const balances = useProductBalances() ?? []
  const today = dayKey()
  const cardRows = useLiveQuery(() => db.expenses.where('invoiceMonth').aboveOrEqual(shiftMonth(monthOf(today), -1)).toArray(), [today]) ?? []
  const hide = Boolean(settings.hideValues)
  const money = (cents: Cents) => (hide ? 'R$ ••••' : formatMoney(cents))

  const thisMonth = monthOf(today)
  const upcoming = [thisMonth, shiftMonth(thisMonth, 1)]
    .flatMap((m) => billsOfMonth(bills, payments, m).map((item) => ({ ...item, month: m })))
    .filter((item) => !item.payment && !paysItself(item.bill) && item.due <= shiftMonth(thisMonth, 1) + '-31' && daysBetween(today, item.due) <= 10)
    .slice(0, 4)
  const payday = settings.payday && nextRuleDay(settings.payday, today)
  const left = payday ? untilPayday(bills, payments, today, payday) : undefined
  const maturing = products
    .filter((p) => p.maturityDate && p.maturityDate >= today && daysBetween(today, p.maturityDate) <= 90)
    .sort((a, b) => a.maturityDate!.localeCompare(b.maturityDate!))[0]

  return (
    <Page
      title="NoneCash"
      icon={Wallet}
      tone="home"
      actions={
        <IconButton label={hide ? 'Mostrar valores' : 'Ocultar valores'} onClick={() => void updateSettings((s) => ({ hideValues: !s.hideValues }))}>
          {hide ? <EyeOff size={20} /> : <Eye size={20} />}
        </IconButton>
      }
    >
      <MonthNav month={month} onChange={setMonth} />
      {rows === undefined ? (
        <SkeletonCard />
      ) : (
        <>
          <Card>
            <p className="text-sm text-ink-2">Gasto no mês</p>
            <p className="text-3xl font-semibold tabular-nums">{money(total(rows))}</p>
            {average && average.months > 0 && (
              <p className={cx('text-sm', !hide && total(rows) > average.totalCents ? 'text-critical' : 'text-ink-2')}>
                média de {money(average.totalCents)}
              </p>
            )}
            <Link
              to="/gastos?novo=1"
              className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-white hover:brightness-110"
            >
              <Plus size={18} /> Lançar gasto
            </Link>
          </Card>

          {pending.length > 0 && (
            <Link to="/pendentes" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:bg-surface-2">
              <Inbox size={20} className="text-accent-ink" />
              <span className="flex-1 font-medium">
                {pending.length} {pending.length === 1 ? 'gasto para confirmar' : 'gastos para confirmar'}
              </span>
            </Link>
          )}

          {(left || upcoming.length > 0) && (
            <Card title="Contas" icon={CalendarClock} tone="bills" action={<Link to="/contas" className="text-sm text-accent-ink">ver todas</Link>}>
              {left && payday && (
                <p className="mb-2 text-sm">
                  Até o salário ({short(payday)}): <span className="font-semibold tabular-nums">{money(left.totalCents)}</span> em{' '}
                  {left.items.length} {left.items.length === 1 ? 'conta' : 'contas'}
                </p>
              )}
              {upcoming.length === 0 ? (
                <p className="text-sm text-ink-2">Nada vence nos próximos 10 dias.</p>
              ) : (
                <ul className="-my-1 divide-y divide-line text-sm">
                  {upcoming.map((item) => (
                    <li key={`${item.bill.id}:${item.month}`} className="flex justify-between py-1.5">
                      <span className={cx(item.due < today && 'text-critical')}>
                        {item.due === today ? 'hoje' : item.due < today ? `atrasada (${short(item.due)})` : short(item.due)} · {item.bill.name}
                      </span>
                      <span className="tabular-nums">{money(item.amountCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {cards.length > 0 && (
            <Card title="Faturas abertas" icon={CreditCard} tone="bills" action={<Link to="/cartoes" className="text-sm text-accent-ink">ver</Link>}>
              <ul className="-my-2 divide-y divide-line">
                {cards.map((card) => {
                  const open = openInvoice(card, today)
                  const { closing, due } = invoiceDates(card, open)
                  return (
                    <li key={card.id} className="flex items-center justify-between py-2">
                      <span>
                        <span className="mr-2 inline-block size-3 rounded-full" style={{ background: card.color }} aria-hidden />
                        {card.name}
                        <span className="block text-xs text-ink-2">
                          fecha {short(closing)} · vence {short(due)}
                        </span>
                      </span>
                      <span className="font-medium tabular-nums">{money(sum(invoiceRows(cardRows, card.id, open)))}</span>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          {maturing && (
            <Link to="/investimentos" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:bg-surface-2">
              <Landmark size={20} style={{ color: 'var(--tone-invest)' }} />
              <span className="flex-1 text-sm">
                <span className="font-medium">{maturing.name}</span> vence em {short(maturing.maturityDate!)}
                <span className="block text-xs text-ink-2">
                  {money(latestBalance(balances, maturing.id)?.balanceCents ?? 0)} · em {daysBetween(today, maturing.maturityDate!)} dias
                </span>
              </span>
            </Link>
          )}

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
                          {money(cents)}
                          {limit ? <span className="text-muted"> de {money(limit)}</span> : null}
                        </span>
                      </div>
                      {limit ? <Meter value={cents} max={limit} label={`${category?.name} contra o limite`} tone="expenses" /> : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </>
      )}
    </Page>
  )
}
