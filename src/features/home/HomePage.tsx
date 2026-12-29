import { useLiveQuery } from 'dexie-react-hooks'
import { Eye, EyeOff, Inbox, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AddAction } from '../../components/AddAction'
import { MonthNav } from '../../components/MonthNav'
import { Button, Card, IconButton, Page } from '../../components/ui'
import { useBillPayments, useBills, useCards, useCategories, usePending, useProductBalances, useProducts, useSettings } from '../../db/hooks'
import { alive } from '../../db/repo'
import { db } from '../../db/schema'
import { updateSettings } from '../../db/settings'
import type { Cents } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { daysInMonth, monthOf, shiftMonth } from '../../lib/months'
import { useAverageBefore, useMonthExpenses } from '../expenses/queries'
import { useMonth } from '../expenses/useMonth'
import { Board } from './Board'
import type { BoardData } from './blocks'
import { DEFAULT_DASHBOARD, readDashboard, sameDashboard, storeDashboard, type DashboardBlock } from './dashboard'

/** How many of the newest expenses the "Últimos gastos" block may show. */
const LATEST = 8

export default function HomePage() {
  const navigate = useNavigate()
  const [month, setMonth] = useMonth()
  const rows = useMonthExpenses(month)
  const average = useAverageBefore(month)
  const settings = useSettings()
  const categories = useCategories()
  const cards = useCards()
  const pending = usePending() ?? []
  const bills = useBills()
  const payments = useBillPayments()
  const products = useProducts()
  const balances = useProductBalances()
  const today = dayKey()
  const cardRows = useLiveQuery(() => db.expenses.where('invoiceMonth').aboveOrEqual(shiftMonth(monthOf(today), -1)).toArray(), [today])
  const monthDays = useLiveQuery(
    async () => alive(await db.expenses.where('date').between(`${month}-01`, `${month}-${daysInMonth(month)}`, true, true).toArray()),
    [month],
  )
  const latest = useLiveQuery(
    () =>
      db.expenses
        .orderBy('date')
        .reverse()
        .filter((e) => !e.deleted)
        .limit(LATEST)
        .toArray(),
    [],
  )
  const hide = Boolean(settings.hideValues)
  const money = (cents: Cents) => (hide ? 'R$ ••••' : formatMoney(cents))

  // The dashboard as stored, and, while it is being arranged, the arrangement not saved yet.
  const saved = readDashboard(settings.dashboard)
  const [draft, setDraft] = useState<DashboardBlock[]>()
  const editing = draft !== undefined
  const blocks = draft ?? saved

  const save = () => {
    const edited = draft
    setDraft(undefined)
    if (!edited || sameDashboard(edited, saved)) return
    void updateSettings((current) => ({ dashboard: storeDashboard(edited, current.dashboard) }))
  }

  const data: BoardData | undefined =
    rows && monthDays && latest && categories && cards && cardRows && bills && payments && products && balances
      ? { month, today, rows, monthDays, latest, average, settings, categories, cards, cardRows, bills, payments, products, balances, hide, money }
      : undefined

  return (
    <Page
      title="Painel"
      subtitle={
        editing ? (
          <span className="text-accent-ink">
            Personalizando<span className="hidden sm:inline"> o painel</span>
          </span>
        ) : undefined
      }
      tone="home"
      wide="full"
      actions={
        editing ? (
          <>
            <Button size="sm" onClick={() => setDraft(undefined)}>
              Cancelar
            </Button>
            <Button size="sm" variant="primary" onClick={save}>
              <span className="sm:hidden">Salvar</span>
              <span className="hidden sm:inline">Salvar painel</span>
            </Button>
          </>
        ) : (
          <>
            <IconButton label={hide ? 'Mostrar valores' : 'Ocultar valores'} onClick={() => void updateSettings((s) => ({ hideValues: !s.hideValues }))}>
              {hide ? <EyeOff size={20} /> : <Eye size={20} />}
            </IconButton>
            {/* The way into the panel's editor, in sight as in the family's screens; on the phone, its icon alone. */}
            <Button size="sm" className="relative max-sm:w-10 max-sm:px-0" title="Personalizar painel" onClick={() => setDraft(saved)}>
              <SlidersHorizontal size={16} aria-hidden />
              <span className="max-sm:sr-only">Personalizar painel</span>
            </Button>
            <AddAction label="Novo gasto" onClick={() => void navigate('/gastos?novo=1')}>
              Gasto
            </AddAction>
          </>
        )
      }
    >
      {!editing && pending.length > 0 && (
        // On the computer the screen takes the whole window, and what is one short line (this, the month under it,
        // the empty dashboard's card) keeps to the month's width instead of crossing it.
        <Link to="/pendentes" className="flex items-center gap-3 rounded-xl bg-surface p-4 hover:bg-surface-2 lg:max-w-sm">
          <Inbox size={20} className="text-accent-ink" />
          <span className="flex-1 font-medium">
            {pending.length} {pending.length === 1 ? 'gasto para confirmar' : 'gastos para confirmar'}
          </span>
          <span className="text-sm text-ink-2">ver</span>
        </Link>
      )}
      {!editing && (
        <div className="lg:max-w-sm">
          <MonthNav month={month} onChange={setMonth} />
        </div>
      )}

      {!editing && blocks.length === 0 ? (
        <Card className="lg:max-w-sm">
          <p className="text-sm text-ink-2">O painel está vazio.</p>
          <Button variant="primary" className="mt-3" onClick={() => setDraft([])}>
            Personalizar painel
          </Button>
        </Card>
      ) : (
        <Board blocks={blocks} data={data} editing={editing} onChange={setDraft} />
      )}

      {editing && (
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button variant="ghost" onClick={() => setDraft(DEFAULT_DASHBOARD.map((block) => ({ ...block })))}>
            Voltar ao painel padrão
          </Button>
          <span className="ml-auto flex gap-2">
            <Button onClick={() => setDraft(undefined)}>Cancelar</Button>
            <Button variant="primary" onClick={save}>
              Salvar painel
            </Button>
          </span>
        </div>
      )}
      {!editing && blocks.length > 0 && (
        <div className="flex justify-center pt-2 lg:hidden">
          <Button size="sm" variant="ghost" onClick={() => setDraft(saved)}>
            <SlidersHorizontal size={16} /> Personalizar painel
          </Button>
        </div>
      )}
    </Page>
  )
}
