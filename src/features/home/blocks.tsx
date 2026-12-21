import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { cx } from '../../components/ui'
import type { Average } from '../expenses/queries'
import type { Bill, BillPayment, Card, Category, Cents, DayKey, Expense, MonthKey, Product, ProductBalance, Settings } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel, shiftMonth } from '../../lib/months'
import { billsOfMonth, nextPayday, paydaysOf, paysItself, untilPayday, type MonthBill } from '../bills/logic'
import { invoiceDates, invoiceRows, openInvoice, sum } from '../cards/logic'
import { byCategory, total } from '../expenses/logic'
import { isClosed, latestBalance } from '../invest/logic'
import type { BlockKind, BlockSize } from './dashboard'
import { dailyAverage, dailySpending, limitsUsage, niceCeil } from './logic'

/** Everything the blocks show, read once by the page. */
export interface BoardData {
  month: MonthKey
  today: DayKey
  /** The month's expenses, as they count in it (card purchases by their invoice). */
  rows: Expense[]
  /** The purchases made in the month, by their day (for the chart). */
  monthDays: Expense[]
  /** The newest expenses, the most recent first. */
  latest: Expense[]
  average?: Average
  settings: Settings
  categories: Category[]
  cards: Card[]
  /** Card rows of the open invoices (from last month's on). */
  cardRows: Expense[]
  bills: Bill[]
  payments: BillPayment[]
  products: Product[]
  balances: ProductBalance[]
  hide: boolean
  money: (cents: Cents) => string
}

/** dd/MM, as the blocks write their days. */
const short = (day: DayKey) => formatDay(day, 'dd/MM')

/** The big number of a block: mono, as large as the block's width allows (a narrow block on the phone gets less). */
function Amount({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx('mt-2 font-mono text-[clamp(16px,10cqi,22px)] leading-tight font-medium whitespace-nowrap tabular-nums', className)}>
      {children}
    </p>
  )
}

function Sub({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('mt-1 text-[13px] text-ink-2', className)}>{children}</p>
}

/** A thin bar, at the bottom of a number block. */
function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const over = value > max
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="mt-auto h-1.5 overflow-hidden rounded-full bg-line"
    >
      <div className={cx('h-full rounded-full', over ? 'bg-critical' : 'bg-accent-mark')} style={{ width: `${Math.min(value / max, 1) * 100}%` }} />
    </div>
  )
}

/** A line of a block's list: a mark, the name, a day and the value, over a thin rule. */
function Row({ mark, name, note, value, late }: { mark?: ReactNode; name: ReactNode; note?: ReactNode; value: ReactNode; late?: boolean }) {
  return (
    <li className="flex min-h-[34px] items-center gap-2.5 border-t border-line py-1.5 text-sm">
      {mark}
      <span className={cx('min-w-0 flex-1 truncate', late && 'text-critical')}>{name}</span>
      {note && <span className={cx('shrink-0 font-mono text-xs tabular-nums', late ? 'text-critical' : 'text-ink-2')}>{note}</span>}
      <span className="shrink-0 text-right font-mono text-[13px] font-medium tabular-nums">{value}</span>
    </li>
  )
}

const Ring = () => <span aria-hidden className="size-2.5 shrink-0 rounded-full border-2 border-accent-mark" />

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-sm text-ink-2">{children}</p>
}

/** How many lines a list block shows, by its size. */
const lines = (size: BlockSize, p: number, m: number, g: number) => (size === 'p' ? p : size === 'm' ? m : g)

function Spent({ data, size }: { data: BoardData; size: BlockSize }) {
  const spent = total(data.rows)
  const limits = data.categories.reduce((s, c) => s + (c.monthlyLimitCents ?? 0), 0)
  const average = data.average && data.average.months > 0 ? data.average.totalCents : undefined
  const above = average !== undefined && !data.hide && spent > average
  return (
    <>
      <Amount>{data.money(spent)}</Amount>
      {limits > 0 ? (
        <Sub>
          de {data.money(limits)}
          {!data.hide && ` · ${Math.round((spent / limits) * 100)}%`}
        </Sub>
      ) : (
        average !== undefined && <Sub className={cx(above && 'text-critical')}>média de {data.money(average)}</Sub>
      )}
      {limits > 0 && size !== 'p' && average !== undefined && (
        <Sub className={cx(above && 'text-critical')}>média de {data.money(average)}</Sub>
      )}
      {limits > 0 && (
        <div className="mt-3 flex flex-1 flex-col">
          <Bar value={spent} max={limits} label="Gasto do mês contra a soma dos limites" />
        </div>
      )}
    </>
  )
}

/** The bills still to pay: until the salary when its day is known, else the rest of this month. */
function toPay(data: BoardData): { items: MonthBill[]; totalCents: Cents; until?: DayKey; payday: boolean } {
  const payday = nextPayday(paydaysOf(data.settings), data.today)?.day
  if (payday) {
    const left = untilPayday(data.bills, data.payments, data.today, payday)
    return { items: left.items, totalCents: left.totalCents, until: payday, payday: true }
  }
  const items = billsOfMonth(data.bills, data.payments, data.today.slice(0, 7)).filter((item) => !item.payment && !paysItself(item.bill))
  return { items, totalCents: items.reduce((s, item) => s + item.amountCents, 0), until: items.at(-1)?.due, payday: false }
}

function ToPay({ data, size }: { data: BoardData; size: BlockSize }) {
  const { items, totalCents, until, payday } = toPay(data)
  const count = `${items.length} ${items.length === 1 ? 'conta' : 'contas'}`
  return (
    <>
      <Amount>{data.money(totalCents)}</Amount>
      <Sub>
        {items.length === 0 ? (payday && until ? `nada até o salário (${short(until)})` : 'nada a pagar este mês') : payday && until ? `${count} até o salário (${short(until)})` : `${count} até ${short(until!)}`}
      </Sub>
      {size !== 'p' && items.length > 0 && (
        <ul className="mt-3">
          {items.slice(0, lines(size, 0, 3, 6)).map((item) => (
            <Row
              key={`${item.bill.id}:${item.due}`}
              mark={<Ring />}
              name={item.bill.name}
              note={short(item.due)}
              value={data.money(item.amountCents)}
              late={item.due < data.today}
            />
          ))}
        </ul>
      )}
    </>
  )
}

function Invoice({ data, size }: { data: BoardData; size: BlockSize }) {
  if (data.cards.length === 0) return <Note>Nenhum cartão. Cadastre em Ajustes.</Note>
  const invoices = data.cards.map((card) => {
    const open = openInvoice(card, data.today)
    return { card, ...invoiceDates(card, open), cents: sum(invoiceRows(data.cardRows, card.id, open)) }
  })
  const first = [...invoices].sort((a, b) => a.due.localeCompare(b.due))[0]
  return (
    <>
      <Amount>{data.money(invoices.reduce((s, i) => s + i.cents, 0))}</Amount>
      <Sub>{invoices.length === 1 ? `vence em ${short(first.due)}` : `${invoices.length} cartões · vence ${short(first.due)}`}</Sub>
      {size !== 'p' && (
        <ul className="mt-3">
          {invoices.map(({ card, closing, due, cents }) => (
            <Row
              key={card.id}
              mark={<span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: card.color }} />}
              name={card.name}
              note={`fecha ${short(closing)} · vence ${short(due)}`}
              value={data.money(cents)}
            />
          ))}
        </ul>
      )}
    </>
  )
}

/** The width of an element, followed as the window changes. */
function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

const AXIS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

function DailyChart({ data, size }: { data: BoardData; size: BlockSize }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const days = dailySpending(data.monthDays, data.month)
  const average = dailyAverage(days, data.month, data.today)
  const top = niceCeil(Math.max(...days, average))
  const height = size === 'g' ? 150 : size === 'm' ? 130 : 96
  const left = data.hide ? 8 : 40
  const bottom = 18
  const plot = height - bottom - 4
  const y = (cents: Cents) => 4 + plot - (cents / top) * plot
  const slot = width > left ? (width - left) / days.length : 0
  const barWidth = Math.max(2, Math.min(22, slot * 0.6))
  // Day numbers far enough apart not to run into each other.
  const every = slot >= 22 ? 2 : slot >= 11 ? 5 : 10
  const label = `Gastos por dia em ${monthLabel(data.month)}${data.hide ? '' : `, média de ${data.money(average)} por dia`}`
  return (
    <>
      <Sub className="mb-2 text-xs">{data.hide ? 'tracejado = média por dia' : `tracejado = média de ${data.money(average)} por dia`}</Sub>
      <div ref={ref} className="min-w-0 flex-1">
        {width > 0 && (
          <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block font-mono">
            {[0, 0.5, 1].map((share) => (
              <g key={share}>
                <line x1={left} x2={width} y1={y(top * share)} y2={y(top * share)} stroke="var(--line)" />
                {!data.hide && (
                  <text x={left - 8} y={y(top * share) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
                    {AXIS.format((top * share) / 100)}
                  </text>
                )}
              </g>
            ))}
            {days.map((cents, i) =>
              cents > 0 ? (
                <rect
                  key={i}
                  x={left + slot * i + (slot - barWidth) / 2}
                  y={y(cents)}
                  width={barWidth}
                  height={Math.max(1, y(0) - y(cents))}
                  rx={Math.min(4, barWidth / 2)}
                  fill="var(--series-1)"
                >
                  <title>{`Dia ${i + 1}: ${data.money(cents)}`}</title>
                </rect>
              ) : null,
            )}
            {average > 0 && (
              <line x1={left} x2={width} y1={y(average)} y2={y(average)} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.7} />
            )}
            {days.map((_, i) =>
              i % every === 0 ? (
                <text key={i} x={left + slot * i + slot / 2} y={height - 3} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
                  {i + 1}
                </text>
              ) : null,
            )}
          </svg>
        )}
      </div>
    </>
  )
}

function Limits({ data, size }: { data: BoardData; size: BlockSize }) {
  const uses = limitsUsage(data.rows, data.categories)
  if (uses.length === 0) return <Note>Nenhuma categoria com limite. Defina em Ajustes.</Note>
  return (
    <ul className="mt-3 space-y-3">
      {uses.slice(0, lines(size, 2, 4, 8)).map(({ category, cents, limitCents }) => {
        const over = cents > limitCents
        return (
          <li key={category.id}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">
                  {category.emoji} {category.name}
                </span>
                {over && (
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-critical">
                    <svg aria-hidden width="10" height="10" viewBox="0 0 12 12">
                      <path d="M6 1.5l4.8 9H1.2z" fill="currentColor" />
                    </svg>
                    acima
                  </span>
                )}
              </span>
              <span className="shrink-0 font-mono text-[13px] font-medium tabular-nums">{data.money(cents)}</span>
            </div>
            <div className="mt-1.5">
              <Bar value={cents} max={limitCents} label={`${category.name} contra o limite de ${data.money(limitCents)}`} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Upcoming({ data, size }: { data: BoardData; size: BlockSize }) {
  const month = data.today.slice(0, 7)
  const items = [month, shiftMonth(month, 1)]
    .flatMap((m) => billsOfMonth(data.bills, data.payments, m))
    .filter((item) => !item.payment && !paysItself(item.bill))
    .slice(0, lines(size, 3, 4, 6))
  if (items.length === 0) return <Note>Nenhuma conta a pagar por agora.</Note>
  return (
    <ul className="mt-2">
      {items.map((item) => (
        <Row
          key={`${item.bill.id}:${item.due}`}
          mark={<Ring />}
          name={item.bill.name}
          note={item.due === data.today ? 'hoje' : short(item.due)}
          value={data.money(item.amountCents)}
          late={item.due < data.today}
        />
      ))}
    </ul>
  )
}

function Categories({ data, size }: { data: BoardData; size: BlockSize }) {
  if (data.rows.length === 0) return <Note>Nada lançado neste mês.</Note>
  const all = byCategory(data.rows)
  const shown = all.slice(0, lines(size, 3, 5, 12))
  return (
    <ul className="mt-3 space-y-3">
      {shown.map(({ categoryId, cents }) => {
        const category = data.categories.find((c) => c.id === categoryId)
        const limit = category?.monthlyLimitCents
        return (
          <li key={categoryId ?? 'none'}>
            <div className="flex justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                {category?.emoji ?? '💸'} {category?.name ?? 'Sem categoria'}
              </span>
              <span className="shrink-0 font-mono text-[13px] font-medium tabular-nums">
                {data.money(cents)}
                {limit ? <span className="font-normal text-ink-2"> de {data.money(limit)}</span> : null}
              </span>
            </div>
            {limit ? (
              <div className="mt-1.5">
                <Bar value={cents} max={limit} label={`${category?.name} contra o limite`} />
              </div>
            ) : null}
          </li>
        )
      })}
      {all.length > shown.length && <li className="text-xs text-ink-2">e mais {all.length - shown.length}</li>}
    </ul>
  )
}

function Investments({ data, size }: { data: BoardData; size: BlockSize }) {
  const open = data.products
    .map((product) => ({ product, last: latestBalance(data.balances, product.id) }))
    .filter(({ last }) => !isClosed(last))
    .map(({ product, last }) => ({ product, cents: last?.balanceCents ?? 0 }))
    .sort((a, b) => b.cents - a.cents)
  if (open.length === 0) return <Note>Nenhum investimento ainda.</Note>
  const maturing = open
    .filter(({ product }) => product.maturityDate && product.maturityDate >= data.today)
    .sort((a, b) => a.product.maturityDate!.localeCompare(b.product.maturityDate!))[0]
  return (
    <>
      <Amount>{data.money(open.reduce((s, p) => s + p.cents, 0))}</Amount>
      <Sub>
        {maturing
          ? `${maturing.product.name} vence ${formatDay(maturing.product.maturityDate!, "d 'de' MMM")}`
          : `${open.length} ${open.length === 1 ? 'investimento' : 'investimentos'}`}
      </Sub>
      {size !== 'p' && (
        <ul className="mt-3">
          {open.slice(0, lines(size, 0, 3, 6)).map(({ product, cents }) => (
            <Row key={product.id} name={product.name} note={product.maturityDate ? short(product.maturityDate) : undefined} value={data.money(cents)} />
          ))}
        </ul>
      )}
    </>
  )
}

function Latest({ data, size }: { data: BoardData; size: BlockSize }) {
  const rows = data.latest.slice(0, lines(size, 3, 5, 8))
  if (rows.length === 0) return <Note>Nenhum gasto lançado ainda.</Note>
  return (
    <ul className="mt-2">
      {rows.map((e) => {
        const category = data.categories.find((c) => c.id === e.categoryId)
        return (
          <Row
            key={e.id}
            mark={
              <span aria-hidden className="w-5 shrink-0 text-center">
                {category?.emoji ?? '💸'}
              </span>
            }
            name={e.description}
            note={short(e.date)}
            value={data.money(e.amountCents)}
          />
        )
      })}
    </ul>
  )
}

/** Where a block leads, for its "ver" link. */
export const BLOCK_LINKS: Partial<Record<BlockKind, string>> = {
  gasto: '/gastos',
  pagar: '/contas',
  fatura: '/cartoes',
  grafico: '/gastos',
  limites: '/gastos',
  proximas: '/contas',
  categorias: '/gastos',
  investimentos: '/investimentos',
  ultimos: '/gastos',
}

export function BlockLink({ kind, label, className }: { kind: BlockKind; label: string; className?: string }) {
  const to = BLOCK_LINKS[kind]
  if (!to) return null
  return (
    <Link
      to={to}
      aria-label={`Abrir: ${label}`}
      className={cx('hit shrink-0 rounded-md px-1.5 py-0.5 text-xs text-ink-2 transition hover:bg-surface-2 hover:text-ink', className)}
    >
      ver
    </Link>
  )
}

/** What a block shows under its label. */
export function BlockBody({ kind, size, data }: { kind: BlockKind; size: BlockSize; data: BoardData }) {
  switch (kind) {
    case 'gasto':
      return <Spent data={data} size={size} />
    case 'pagar':
      return <ToPay data={data} size={size} />
    case 'fatura':
      return <Invoice data={data} size={size} />
    case 'grafico':
      return <DailyChart data={data} size={size} />
    case 'limites':
      return <Limits data={data} size={size} />
    case 'proximas':
      return <Upcoming data={data} size={size} />
    case 'categorias':
      return <Categories data={data} size={size} />
    case 'investimentos':
      return <Investments data={data} size={size} />
    case 'ultimos':
      return <Latest data={data} size={size} />
  }
}
