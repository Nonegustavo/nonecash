import { Plus } from 'lucide-react'
import { useState } from 'react'
import { AddAction } from '../../components/AddAction'
import { Button, Card, Columns, Disclosure, Empty, Meter, Page, SkeletonCard, Stack, TableView, cx } from '../../components/ui'
import { useBanks, useGoals, useProductBalances, useProducts, useSettings } from '../../db/hooks'
import type { Bank, DayKey, Goal, Product, ProductBalance } from '../../db/types'
import { dayKey, daysBetween, formatDay } from '../../lib/dates'
import { formatNumber } from '../../lib/format'
import { formatMoney } from '../../lib/money'
import { monthLabel, monthOf } from '../../lib/months'
import { BalanceForm, CdiForm, GoalForm, ProductForm } from './forms'
import { fgcGroups, goalSaved, isClosed, latestBalance, monthlyYieldCents, netWorthSeries } from './logic'

/** Bars of the total invested at the end of each month. */
function NetWorthChart({ series }: { series: { month: string; cents: number }[] }) {
  const max = Math.max(...series.map((s) => s.cents), 1)
  return (
    <>
      <div className="flex h-32 items-end gap-1" role="img" aria-label="Patrimônio no fim de cada mês">
        {series.map((s) => (
          <div key={s.month} className="flex flex-1 flex-col items-center gap-1">
            <div className="w-full rounded-t bg-series-1" style={{ height: `${Math.max(2, (s.cents / max) * 100)}%`, background: 'var(--tone-invest)' }} />
            <span className="text-[10px] text-muted">{monthLabel(s.month).slice(0, 3)}</span>
          </div>
        ))}
      </div>
      <TableView>
        <table className="w-full">
          <tbody>
            {[...series].reverse().map((s) => (
              <tr key={s.month} className="border-b border-line">
                <td className="py-1 first-letter:uppercase">{monthLabel(s.month)}</td>
                <td className="py-1 text-right font-mono tabular-nums">{formatMoney(s.cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </>
  )
}

/** One investment: its name and terms open the form, its balance opens the balance form. */
function ProductRow({
  product: p,
  last,
  today,
  bank,
  onEdit,
  onBalance,
}: {
  product: Product
  last: ProductBalance | undefined
  today: DayKey
  /** Shown in the closed list, where the rows are not grouped by bank. */
  bank?: Bank
  onEdit: (p: Product) => void
  onBalance: (p: Product) => void
}) {
  const closed = isClosed(last)
  const days = p.maturityDate ? daysBetween(today, p.maturityDate) : undefined
  return (
    <li className="flex items-center gap-3 py-2">
      <button type="button" onClick={() => onEdit(p)} className="min-w-0 flex-1 text-left">
        <span className={cx('block truncate font-medium', closed && 'text-ink-2')}>{p.name}</span>
        <span className="block truncate text-xs text-ink-2">
          {closed ? (
            <>
              {bank && `${bank.name} · `}
              {p.cdiRate !== undefined && `${formatNumber(p.cdiRate, 2)}% do CDI · `}
              {p.maturityDate && days !== undefined && days < 0 ? `venceu ${formatDay(p.maturityDate, 'dd/MM/yyyy')}` : 'resgatado'}
            </>
          ) : (
            <>
              {p.cdiRate !== undefined && `${formatNumber(p.cdiRate, 2)}% do CDI · `}
              {p.dailyLiquidity ? 'liquidez diária' : 'no vencimento'}
              {p.maturityDate && (
                <span className={cx(days !== undefined && days <= 60 && 'font-medium text-critical')}>
                  {' '}
                  · {days !== undefined && days < 0 ? 'venceu' : 'vence'} {formatDay(p.maturityDate, 'dd/MM/yyyy')}
                </span>
              )}
            </>
          )}
        </span>
      </button>
      <button type="button" onClick={() => onBalance(p)} className="text-right" aria-label={`Atualizar saldo de ${p.name}`}>
        <span className={cx('block font-mono font-medium tabular-nums', closed && 'text-ink-2')}>{last ? formatMoney(last.balanceCents) : 'sem saldo'}</span>
        <span className="block text-xs text-muted">
          {!last ? 'informar' : closed ? `zerado em ${formatDay(last.date, 'dd/MM/yyyy')}` : `em ${formatDay(last.date, 'dd/MM')} · atualizar`}
        </span>
      </button>
    </li>
  )
}

export default function InvestPage() {
  const settings = useSettings()
  const banks = useBanks()
  const products = useProducts()
  const balances = useProductBalances()
  const goals = useGoals()
  const [editing, setEditing] = useState<Product | 'new' | undefined>()
  const [balanceOf, setBalanceOf] = useState<Product | undefined>()
  const [goal, setGoal] = useState<Goal | 'new' | undefined>()
  const [cdi, setCdi] = useState(false)
  const today = dayKey()

  if (!banks || !products || !balances || !goals)
    return (
      // As wide as the screen it becomes, the placeholder where its first card comes: the title doesn't move when the data arrives.
      <Page title="Investimentos" tone="invest" wide="full">
        <Columns cols={4}>
          <SkeletonCard />
        </Columns>
      </Page>
    )

  const rows = products.map((p) => ({ product: p, last: latestBalance(balances, p.id) }))
  const total = rows.reduce((s, r) => s + (r.last?.balanceCents ?? 0), 0)
  const yieldCents = rows.reduce((s, r) => s + monthlyYieldCents(r.last?.balanceCents ?? 0, settings.cdiAnnual, r.product), 0)
  const groups = fgcGroups(products, balances, banks, settings.fgcLimitCents)
  const series = netWorthSeries(products, balances, monthOf(today), 12)
  // Matured or redeemed products (balance zero) leave the main list; they stay in the patrimônio's history.
  const open = rows.filter((r) => !isClosed(r.last))
  const closed = rows.filter((r) => isClosed(r.last)).sort((a, b) => (b.last?.date ?? '').localeCompare(a.last?.date ?? ''))
  const byBank = new Map<string, typeof rows>()
  for (const r of open) {
    const key = r.product.bankId ?? ''
    byBank.set(key, [...(byBank.get(key) ?? []), r])
  }

  return (
    <Page
      title="Investimentos"
      tone="invest"
      wide="full"
      actions={
        <AddAction label="Novo investimento" onClick={() => setEditing('new')}>
          Investimento
        </AddAction>
      }
    >
      {/* On the widest windows the banks' cards go two by two (a third column), and then the cards beside them too (a fourth). */}
      <Columns cols={4}>
        <Stack split={3}>
          <Card>
            <p className="text-sm text-ink-2">Total investido</p>
            <p className="font-mono text-3xl font-medium tabular-nums">{formatMoney(total)}</p>
            <p className="mt-1 text-sm text-ink-2">
              {settings.cdiAnnual ? (
                <>
                  Rende cerca de {formatMoney(yieldCents)} por mês com o CDI a {formatNumber(settings.cdiAnnual, 2)}% ao ano.{' '}
                </>
              ) : (
                'Diga o CDI para estimar o rendimento. '
              )}
              <button type="button" className="hit text-accent-ink underline" onClick={() => setCdi(true)}>
                {settings.cdiAnnual ? 'mudar CDI' : 'informar CDI'}
              </button>
            </p>
          </Card>

          {products.length === 0 ? (
            <Card>
              <Empty>Nenhum investimento ainda. O backup do app antigo traz os seus (Ajustes → Importar).</Empty>
            </Card>
          ) : open.length === 0 ? (
            <Card>
              <Empty>Nenhum investimento com saldo. Os encerrados estão logo abaixo.</Empty>
            </Card>
          ) : (
            [...byBank].map(([bankId, list]) => {
              const bank = banks.find((b) => b.id === bankId)
              return (
                <Card
                  key={bankId || 'none'}
                  title={
                    <span className="flex items-center gap-2">
                      {bank && <span className="size-3 rounded-full" style={{ background: bank.color }} aria-hidden />}
                      {bank?.name ?? 'Sem banco'}
                    </span>
                  }
                >
                  <ul className="-my-2 divide-y divide-line">
                    {list.map(({ product: p, last }) => (
                      <ProductRow key={p.id} product={p} last={last} today={today} onEdit={setEditing} onBalance={setBalanceOf} />
                    ))}
                  </ul>
                </Card>
              )
            })
          )}

          {closed.length > 0 && (
            <Card>
              <Disclosure
                summary={
                  <>
                    Encerrados ({closed.length}) <span className="text-muted">· saldo zerado, ficam no histórico do patrimônio</span>
                  </>
                }
              >
                <ul className="mt-2 divide-y divide-line">
                  {closed.map(({ product: p, last }) => (
                    <ProductRow
                      key={p.id}
                      product={p}
                      last={last}
                      today={today}
                      bank={banks.find((b) => b.id === p.bankId)}
                      onEdit={setEditing}
                      onBalance={setBalanceOf}
                    />
                  ))}
                </ul>
              </Disclosure>
            </Card>
          )}
        </Stack>
        <Stack split={4}>
          <Card title="Garantia do FGC por instituição" tone="invest">
            {groups.length === 0 ? (
              <Empty>Aparece quando houver saldos.</Empty>
            ) : (
              <ul className="space-y-3">
                {groups.map((g) => (
                  <li key={g.key}>
                    <div className="flex justify-between text-sm">
                      <span>{g.name}</span>
                      <span className={cx('font-mono tabular-nums', g.totalCents > g.limitCents && 'text-critical')}>
                        {formatMoney(g.totalCents)} <span className="text-muted">de {formatMoney(g.limitCents)}</span>
                      </span>
                    </div>
                    <Meter value={g.totalCents} max={g.limitCents} label={`${g.name} contra a garantia do FGC`} tone="invest" />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Bancos do mesmo grupo dividem a garantia: marque o conglomerado em Ajustes → Bancos.</p>
          </Card>

          <Card title="Patrimônio investido" tone="invest">
            <NetWorthChart series={series} />
          </Card>

          <Card
            title="Metas"
            tone="invest"
            action={
              <Button size="sm" onClick={() => setGoal('new')}>
                <Plus size={16} /> Meta
              </Button>
            }
          >
            {goals.length === 0 ? (
              <Empty>Uma reserva, uma viagem: o app mostra quanto falta.</Empty>
            ) : (
              <ul className="space-y-3">
                {goals.map((g) => {
                  const saved = goalSaved(g, balances)
                  const left = Math.max(0, g.targetCents - saved)
                  const months = g.by ? Math.max(1, Math.ceil(daysBetween(today, g.by) / 30)) : undefined
                  return (
                    <li key={g.id}>
                      <button type="button" className="w-full text-left" onClick={() => setGoal(g)}>
                        <div className="flex justify-between text-sm">
                          <span className="font-medium">{g.name}</span>
                          <span className="font-mono tabular-nums">
                            {formatMoney(saved)} <span className="text-muted">de {formatMoney(g.targetCents)}</span>
                          </span>
                        </div>
                        <Meter value={saved} max={g.targetCents} label={`${g.name}: guardado contra a meta`} tone="invest" />
                        <p className="mt-0.5 text-xs text-ink-2">
                          {left === 0
                            ? 'Meta alcançada.'
                            : months
                              ? `Faltam ${formatMoney(left)}, uns ${formatMoney(Math.ceil(left / months))} por mês até ${formatDay(g.by!, 'MM/yyyy')}.`
                              : `Faltam ${formatMoney(left)}.`}
                        </p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </Stack>
      </Columns>
      {editing && <ProductForm key={editing === 'new' ? 'new' : editing.id} editing={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
      {balanceOf && <BalanceForm product={balanceOf} last={latestBalance(balances, balanceOf.id)} onClose={() => setBalanceOf(undefined)} />}
      {goal && <GoalForm key={goal === 'new' ? 'new' : goal.id} editing={goal === 'new' ? undefined : goal} onClose={() => setGoal(undefined)} />}
      {cdi && <CdiForm onClose={() => setCdi(false)} />}
    </Page>
  )
}
