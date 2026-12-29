import { ChevronDown, Inbox } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AddAction } from '../../components/AddAction'
import { MonthNav } from '../../components/MonthNav'
import { Card, Columns, Empty, Meter, Page, SkeletonCard, Stack, cx } from '../../components/ui'
import { useCards, useCategories, usePending } from '../../db/hooks'
import type { Expense, PaymentMethod } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { ExpenseForm } from './ExpenseForm'
import { byCategory, METHODS, methodLabel, total } from './logic'
import { useAverageBefore, useMonthExpenses } from './queries'
import { useMonth } from './useMonth'

/**
 * One filter of the list. Closed, it says what it filters, in a word that fits half a phone's width, or
 * what it is showing, in the color; a tap opens the device's own list, with every option written out.
 */
function Filter({
  label,
  all,
  short,
  chosen,
  value,
  onChange,
  children,
}: {
  label: string
  /** The option that shows everything, as the list names it, and the word for it where room is short. */
  all: string
  short: string
  /** What the filter is showing; nothing when it shows everything. */
  chosen?: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label
      className={cx(
        'relative flex h-11 min-w-0 items-center gap-1 rounded-[10px] border bg-plane pr-2.5 pl-3 text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-accent/30',
        chosen ? 'border-accent-mark font-medium text-accent-ink' : 'border-line text-ink',
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        {chosen ?? (
          <>
            <span className="sm:hidden">{short}</span>
            <span className="max-sm:hidden">{all}</span>
          </>
        )}
      </span>
      <ChevronDown size={16} aria-hidden className="shrink-0 text-ink-2" />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
      >
        <option value="">{all}</option>
        {children}
      </select>
    </label>
  )
}

export default function ExpensesPage() {
  const [month, setMonth] = useMonth()
  const [params, setParams] = useSearchParams()
  const all = useMonthExpenses(month)
  const average = useAverageBefore(month)
  const categories = useCategories() ?? []
  const cards = useCards() ?? []
  const pending = usePending() ?? []
  const [category, setCategory] = useState('')
  const [method, setMethod] = useState('')
  const filtered = Boolean(category || method)
  const chosenCategory = categories.find((c) => c.id === category)
  const chosenCard = cards.find((c) => `card:${c.id}` === method)
  const expenses = all?.filter(
    (e) =>
      (!category || (category === 'none' ? !e.categoryId : e.categoryId === category)) &&
      (!method || (method.startsWith('card:') ? e.cardId === method.slice(5) : e.method === (method as PaymentMethod))),
  )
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
      tone="expenses"
      wide="columns"
      actions={
        <AddAction label="Novo gasto" onClick={openNew}>
          Gasto
        </AddAction>
      }
    >
      {/* On the computer, the month at the left (its filters, its total, its categories) and its days beside it,
          over every column the window adds. */}
      <Columns cols={4}>
        <Stack>
          {pending.length > 0 && (
            <Link to="/pendentes" className="flex items-center gap-3 rounded-xl bg-surface p-4 hover:bg-surface-2">
              <Inbox size={20} className="text-accent-ink" />
              <span className="flex-1 font-medium">
                {pending.length} {pending.length === 1 ? 'gasto para confirmar' : 'gastos para confirmar'}
              </span>
              <span className="text-sm text-ink-2">ver</span>
            </Link>
          )}
          <MonthNav month={month} onChange={setMonth} />
          <div className="grid grid-cols-2 gap-2">
            <Filter
              label="Filtrar por categoria"
              all="Todas as categorias"
              short="Categorias"
              chosen={category === 'none' ? 'Sem categoria' : chosenCategory && `${chosenCategory.emoji} ${chosenCategory.name}`}
              value={category}
              onChange={setCategory}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
              <option value="none">Sem categoria</option>
            </Filter>
            <Filter
              label="Filtrar por forma de pagamento"
              all="Todas as formas"
              short="Pagamento"
              chosen={method.startsWith('card:') ? chosenCard && `Cartão ${chosenCard.name}` : method ? methodLabel(method as PaymentMethod) : undefined}
              value={method}
              onChange={setMethod}
            >
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
              {cards.map((c) => (
                <option key={c.id} value={`card:${c.id}`}>
                  Cartão {c.name}
                </option>
              ))}
            </Filter>
          </div>
          {expenses === undefined || all === undefined ? (
            <SkeletonCard />
          ) : (
            <>
              <Card>
                <p className="text-sm text-ink-2">{filtered ? 'Total com o filtro' : 'Total do mês'}</p>
                <p className="font-mono text-3xl font-medium tabular-nums">{formatMoney(total(expenses))}</p>
                {!filtered && average && average.months > 0 && (
                  <p className={cx('mt-1 text-sm', total(all) > average.totalCents ? 'text-critical' : 'text-ink-2')}>
                    Média dos {average.months === 1 ? 'último mês' : `últimos ${average.months} meses`}: {formatMoney(average.totalCents)}
                  </p>
                )}
                <p className="mt-1 text-xs text-muted">No crédito, conta o mês em que a fatura é paga.</p>
              </Card>
              {!filtered && all.length > 0 && (
                <Card title="Por categoria, contra a média">
                  <ul className="space-y-3">
                    {byCategory(all).map(({ categoryId, cents }) => {
                      const c = categories.find((x) => x.id === categoryId)
                      const avg = average?.byCategory.get(categoryId) ?? 0
                      const limit = c?.monthlyLimitCents
                      const top = Math.max(limit ?? 0, avg, cents)
                      return (
                        <li key={categoryId ?? 'none'}>
                          <button type="button" className="w-full text-left" onClick={() => setCategory(categoryId ?? 'none')}>
                            <div className="flex justify-between text-sm">
                              <span>
                                {c?.emoji ?? '💸'} {c?.name ?? 'Sem categoria'}
                              </span>
                              <span className={cx('font-mono tabular-nums', Boolean(limit) && cents > limit! && 'text-critical')}>{formatMoney(cents)}</span>
                            </div>
                            <Meter value={cents} max={top} label={`${c?.name ?? 'Sem categoria'} no mês`} tone="expenses" />
                            <p className="mt-0.5 text-xs text-ink-2">
                              {avg ? `média ${formatMoney(avg)}` : 'sem média ainda'}
                              {limit ? ` · limite ${formatMoney(limit)}` : ''}
                            </p>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}
            </>
          )}
        </Stack>
        {expenses !== undefined && all !== undefined && (
          <Stack split="both">
            {expenses.length === 0 ? (
              <Empty>{filtered ? 'Nenhum gasto com esse filtro.' : 'Nenhum gasto neste mês.'}</Empty>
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
                            <span className="font-mono font-medium tabular-nums">{formatMoney(e.amountCents)}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              ))
            )}
          </Stack>
        )}
      </Columns>
      {(adding || editing) && <ExpenseForm key={editing?.id ?? 'new'} editing={editing} onClose={closeForm} />}
    </Page>
  )
}
