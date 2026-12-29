import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CreditCard, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { AddAction } from '../../components/AddAction'
import { MonthNav } from '../../components/MonthNav'
import { showToast } from '../../components/Toast'
import { Button, Card, Columns, Empty, Meter, Page, SkeletonCard, Stack, cx } from '../../components/ui'
import { useBillPayments, useBills, useCategories, useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Bill, MonthKey } from '../../db/types'
import { dayKey, daysBetween, formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { methodLabel } from '../expenses/logic'
import { useMonth } from '../expenses/useMonth'
import { BillForm } from './BillForm'
import { monthsAhead } from './forecast'
import { billState, billsOfMonth, paydayLabel, paydaysOf, paysItself, untilPayday, upcomingPaydays, type BillState, type MonthBill } from './logic'
import { PayForm } from './PayForm'
import { SalaryForm } from './SalaryForm'
import { unpayBill } from './store'

const STATE: Record<BillState, { label: string; className: string }> = {
  paid: { label: 'paga', className: 'text-good' },
  late: { label: 'atrasada', className: 'text-critical' },
  today: { label: 'vence hoje', className: 'text-accent-ink' },
  soon: { label: 'vence logo', className: 'text-accent-ink' },
  later: { label: '', className: '' },
}

const shortDay = (day: string) => formatDay(day, "d 'de' MMM")

function SalaryCard({ onEdit }: { onEdit: () => void }) {
  const settings = useSettings()
  const bills = useBills()
  const payments = useBillPayments()
  const today = dayKey()
  const paydays = paydaysOf(settings)
  const [next, after] = upcomingPaydays(paydays, today, 2)
  if (!next)
    return (
      <Card title="Salário" tone="bills">
        <p className="text-sm text-ink-2">Diga os dias do salário para ver quanto das contas ainda sai antes do próximo.</p>
        <Button className="mt-3" onClick={onEdit}>
          Definir salário
        </Button>
      </Card>
    )
  if (!bills || !payments) return <SkeletonCard lines={2} />
  const left = untilPayday(bills, payments, today, next.day)
  const days = daysBetween(today, next.day)
  return (
    <Card
      title="Até o salário"
      tone="bills"
      action={
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Editar
        </Button>
      }
    >
      <p className="text-sm text-ink-2 first-letter:uppercase">
        {days === 0 ? 'Hoje' : formatDay(next.day, "EEEE, d 'de' MMMM")}
        {days > 0 && `, em ${days} ${days === 1 ? 'dia' : 'dias'}`} ({next.paydays.map(paydayLabel).join(' e ')})
      </p>
      <p className="mt-2 font-mono text-3xl font-medium tabular-nums">{formatMoney(left.totalCents)}</p>
      <p className="text-sm text-ink-2">
        {left.items.length === 0 ? 'Nenhuma conta para pagar antes dele.' : `em ${left.items.length} ${left.items.length === 1 ? 'conta' : 'contas'} até lá`}
        {next.amountCents > 0 ? ` · cai ${formatMoney(next.amountCents)}` : ''}
      </p>
      {after && paydays.length > 1 && (
        <p className="mt-1 text-sm text-ink-2">
          Depois: {shortDay(after.day)}
          {after.amountCents > 0 && `, ${formatMoney(after.amountCents)}`}
        </p>
      )}
      {left.items.length > 0 && (
        <ol className="mt-3 space-y-1 border-l-2 border-line pl-3 text-sm">
          {left.items.map((item) => (
            <li key={`${item.bill.id}:${item.due}`} className="flex justify-between gap-2">
              <span className={cx(item.due < today && 'text-critical')}>
                {shortDay(item.due)} · {item.bill.name}
              </span>
              <span className="font-mono tabular-nums">{formatMoney(item.amountCents)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function BillRow({ item, month, today, onEdit, onPay }: { item: MonthBill; month: MonthKey; today: string; onEdit: () => void; onPay: () => void }) {
  const categories = useCategories() ?? []
  const category = categories.find((c) => c.id === item.bill.categoryId)
  const state = STATE[billState(item, today)]
  const auto = paysItself(item.bill)
  async function undo() {
    await unpayBill(item.bill.id, month)
    showToast({ message: `${item.bill.name} voltou para a pagar` })
  }
  return (
    <li className="flex items-center gap-3 py-2">
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="text-xl" aria-hidden>
          {category?.emoji ?? '🧾'}
        </span>
        {/* The name and the amount share the first line; the second runs under both, so a phone shows it whole. */}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium">{item.bill.name}</span>
            <span className="shrink-0 font-mono tabular-nums">
              {item.bill.estimated && !item.payment && <span className="text-muted">~</span>}
              {formatMoney(item.amountCents)}
            </span>
          </span>
          <span className="block truncate text-xs text-ink-2">
            {item.payment ? `paga em ${shortDay(item.payment.paidOn)}` : `vence ${shortDay(item.due)}`}
            {item.days.length > 1 && ` · ${item.days.length}x no mês`}
            {auto ? (item.bill.method === 'credit' ? ' · no cartão' : ' · débito automático') : ` · ${methodLabel(item.bill.method)}`}
            {state.label && <span className={cx('font-medium', state.className)}> · {state.label}</span>}
          </span>
        </span>
      </button>
      {item.payment ? (
        <Button size="sm" variant="ghost" className="w-10 px-0" aria-label={`Desfazer pagamento de ${item.bill.name}`} onClick={() => void undo()}>
          <Undo2 size={16} />
        </Button>
      ) : (
        // On a phone the check alone, as wide as the undo that takes its place: the name keeps the room.
        <Button size="sm" className="max-sm:w-10 max-sm:px-0" aria-label={`Paguei ${item.bill.name}`} title="Paguei" onClick={onPay}>
          <Check size={16} /> <span className="max-sm:hidden">Paguei</span>
        </Button>
      )}
    </li>
  )
}

function AheadCard() {
  const bills = useBills()
  const payments = useBillPayments()
  const from = shiftMonth(monthOf(dayKey()), 1)
  const expenses = useLiveQuery(
    async () => [...(await db.expenses.where('invoiceMonth').aboveOrEqual(from).toArray()), ...(await db.expenses.where('date').aboveOrEqual(`${from}-01`).toArray())],
    [from],
  )
  if (!bills || !payments || !expenses) return <SkeletonCard />
  const unique = [...new Map(expenses.map((e) => [e.id, e])).values()]
  const months = monthsAhead(unique, bills, payments, from, 6)
  const max = Math.max(...months.map((m) => m.totalCents), 1)
  return (
    <Card title="Próximos meses" tone="bills">
      <p className="mb-3 text-xs text-muted">O que já está comprometido: parcelas nas faturas e contas que vão chegar.</p>
      <ul className="space-y-3">
        {months.map((m) => (
          <li key={m.month}>
            <div className="flex justify-between text-sm">
              <span className="first-letter:uppercase">{monthLabel(m.month)}</span>
              <span className="font-mono font-medium tabular-nums">{formatMoney(m.totalCents)}</span>
            </div>
            <Meter value={m.totalCents} max={max} label={`Comprometido em ${monthLabel(m.month)}`} tone="bills" />
            <p className="mt-0.5 text-xs text-ink-2">
              parcelas e cartão {formatMoney(m.installmentsCents)} · contas {formatMoney(m.billsCents)}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function BillsPage() {
  const [month, setMonth] = useMonth()
  const bills = useBills()
  const payments = useBillPayments()
  const [editing, setEditing] = useState<Bill | 'new' | undefined>()
  const [paying, setPaying] = useState<MonthBill | undefined>()
  const [salary, setSalary] = useState(false)
  const today = dayKey()
  const items = bills && payments ? billsOfMonth(bills, payments, month) : undefined
  const open = items?.filter((i) => !i.payment) ?? []

  return (
    <Page
      title="Contas"
      tone="bills"
      wide="full"
      actions={
        <AddAction label="Nova conta" onClick={() => setEditing('new')}>
          Conta
        </AddAction>
      }
    >
      {/* Three columns on the widest windows: the salary, the month and its bills, the cards and the months ahead. */}
      <Columns cols={3}>
        <Stack split={3}>
          <SalaryCard onEdit={() => setSalary(true)} />
          {/* The month and its bills stay together: one column. */}
          <Stack>
            <MonthNav month={month} onChange={setMonth} />
            {items === undefined ? (
              <SkeletonCard />
            ) : (
              <Card title={`Contas do mês · ${formatMoney(open.reduce((s, i) => s + i.amountCents, 0))} a pagar`}>
                {items.length === 0 ? (
                  <Empty>{bills?.length ? 'Nenhuma conta cai neste mês.' : 'Cadastre aluguel, luz, assinaturas: o app lembra do vencimento.'}</Empty>
                ) : (
                  <ul className="-my-2 divide-y divide-line">
                    {items.map((item) => (
                      <BillRow
                        key={item.bill.id}
                        item={item}
                        month={month}
                        today={today}
                        onEdit={() => setEditing(item.bill)}
                        onPay={() => setPaying(item)}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </Stack>
        </Stack>
        <Stack>
          <Link to="/cartoes" className="flex items-center gap-3 rounded-xl bg-surface p-4 hover:bg-surface-2">
            <CreditCard size={20} className="text-ink-2" />
            <span className="flex-1 font-medium">Cartões e faturas</span>
            <span className="text-sm text-ink-2">ver</span>
          </Link>
          <AheadCard />
        </Stack>
      </Columns>
      {editing && <BillForm key={editing === 'new' ? 'new' : editing.id} editing={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
      {paying && <PayForm bill={paying.bill} month={month} amountCents={paying.amountCents} onClose={() => setPaying(undefined)} />}
      {salary && <SalaryForm onClose={() => setSalary(false)} />}
    </Page>
  )
}
