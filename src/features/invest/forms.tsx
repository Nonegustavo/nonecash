import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { showToast } from '../../components/Toast'
import { Button, DecimalInput, Field, Select, Switch, TextInput } from '../../components/ui'
import { useBanks, useProducts, useSettings } from '../../db/hooks'
import { remove, restore, save } from '../../db/repo'
import { db } from '../../db/schema'
import { updateSettings } from '../../db/settings'
import type { Goal, Product, ProductBalance } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { formatNumber, parseDecimal } from '../../lib/format'
import { formatMoney } from '../../lib/money'

const percent = (value?: number) => (value === undefined ? '' : formatNumber(value, 2))

export function ProductForm({ editing, onClose }: { editing?: Product; onClose: () => void }) {
  const banks = useBanks() ?? []
  const [name, setName] = useState(editing?.name ?? '')
  const [bankId, setBankId] = useState(editing?.bankId ?? '')
  const [rate, setRate] = useState(percent(editing?.cdiRate))
  const [maturity, setMaturity] = useState(editing?.maturityDate ?? '')
  const [daily, setDaily] = useState(editing?.dailyLiquidity ?? true)
  const [max, setMax] = useState(editing?.maxInvestmentCents ?? 0)
  const [rateAbove, setRateAbove] = useState(percent(editing?.cdiRateAbove))

  async function submit(event: FormEvent) {
    event.preventDefault()
    await save(db.products, {
      ...editing,
      id: editing?.id,
      name: name.trim(),
      bankId: bankId || undefined,
      cdiRate: parseDecimal(rate),
      maturityDate: maturity || undefined,
      dailyLiquidity: daily,
      acceptsContributions: editing?.acceptsContributions ?? true,
      maxInvestmentCents: max || undefined,
      cdiRateAbove: max ? parseDecimal(rateAbove) : undefined,
    })
    onClose()
  }

  async function drop() {
    if (!editing) return
    await remove(db.products, editing.id)
    onClose()
    showToast({ message: 'Investimento apagado', action: { label: 'Desfazer', onClick: () => void restore(db.products, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar investimento' : 'Novo investimento'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required placeholder="CDB 110%, caixinha…" />
        </Field>
        <Field label="Banco" hint={banks.length === 0 ? 'Cadastre bancos em Ajustes.' : undefined}>
          <Select value={bankId} onChange={(e) => setBankId(e.target.value)}>
            <option value="">Sem banco</option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="% do CDI">
            <DecimalInput value={rate} onChange={(e) => setRate(e.target.value)} placeholder="100" />
          </Field>
          <Field label="Vence em">
            <TextInput type="date" value={maturity} onChange={(e) => setMaturity(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          Liquidez diária
          <Switch checked={daily} onChange={setDaily} label="Liquidez diária" />
        </label>
        <Field label="Rende esse % só até (opcional)" hint="Para caixinhas que pagam menos acima de um valor.">
          <MoneyInput value={max} onChange={setMax} />
        </Field>
        {max > 0 && (
          <Field label="% do CDI acima disso">
            <DecimalInput value={rateAbove} onChange={(e) => setRateAbove(e.target.value)} placeholder="0" />
          </Field>
        )}
        <div className="flex gap-2">
          {editing && (
            <Button variant="ghost" onClick={() => void drop()}>
              Apagar
            </Button>
          )}
          <Button type="submit" variant="primary" className="flex-1">
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** A product's balance on a day: one per day, so typing it again replaces it. */
export function BalanceForm({ product, last, onClose }: { product: Product; last?: ProductBalance; onClose: () => void }) {
  const [cents, setCents] = useState(last?.balanceCents ?? 0)
  const [date, setDate] = useState(dayKey())
  async function submit(event: FormEvent) {
    event.preventDefault()
    await save(db.productBalances, { id: `${product.id}:${date}`, productId: product.id, date, balanceCents: cents })
    onClose()
  }
  return (
    <Modal open title={`Saldo de ${product.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {last && (
          <p className="text-sm text-ink-2">
            Último: {formatMoney(last.balanceCents)} em {last.date.split('-').reverse().join('/')}.
          </p>
        )}
        <MoneyInput value={cents} onChange={setCents} aria-label="Saldo" autoFocus />
        <Field label="Dia">
          <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Button type="submit" variant="primary" className="w-full">
          Salvar saldo
        </Button>
      </form>
    </Modal>
  )
}

export function CdiForm({ onClose }: { onClose: () => void }) {
  const settings = useSettings()
  const [cdi, setCdi] = useState(percent(settings.cdiAnnual))
  async function submit(event: FormEvent) {
    event.preventDefault()
    await updateSettings(() => ({ cdiAnnual: parseDecimal(cdi) }))
    onClose()
  }
  return (
    <Modal open title="CDI" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="CDI ao ano (%)" hint="Usado para estimar o rendimento. Mude quando a Selic mudar.">
          <DecimalInput value={cdi} onChange={(e) => setCdi(e.target.value)} placeholder="14,9" autoFocus />
        </Field>
        <Button type="submit" variant="primary" className="w-full">
          Salvar
        </Button>
      </form>
    </Modal>
  )
}

export function GoalForm({ editing, onClose }: { editing?: Goal; onClose: () => void }) {
  const products = useProducts() ?? []
  const [name, setName] = useState(editing?.name ?? '')
  const [target, setTarget] = useState(editing?.targetCents ?? 0)
  const [by, setBy] = useState(editing?.by ?? '')
  const [linked, setLinked] = useState<string[]>(editing?.productIds ?? [])
  const [saved, setSaved] = useState(editing?.savedCents ?? 0)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (target <= 0) return
    await save(db.goals, {
      id: editing?.id,
      name: name.trim(),
      targetCents: target,
      by: by || undefined,
      productIds: linked.length ? linked : undefined,
      savedCents: linked.length ? undefined : saved || undefined,
    })
    onClose()
  }
  async function drop() {
    if (!editing) return
    await remove(db.goals, editing.id)
    onClose()
    showToast({ message: 'Meta apagada', action: { label: 'Desfazer', onClick: () => void restore(db.goals, editing.id) } })
  }

  return (
    <Modal open title={editing ? 'Editar meta' : 'Nova meta'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required placeholder="Reserva, viagem…" />
        </Field>
        <Field label="Quanto">
          <MoneyInput value={target} onChange={setTarget} />
        </Field>
        <Field label="Até (opcional)">
          <TextInput type="date" value={by} onChange={(e) => setBy(e.target.value)} />
        </Field>
        {products.length > 0 && (
          <Field label="Investimentos que contam para ela" group>
            <div className="flex flex-wrap gap-2">
              {products.map((p) => {
                const on = linked.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLinked(on ? linked.filter((id) => id !== p.id) : [...linked, p.id])}
                    className={on ? 'rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-on-accent' : 'rounded-full border border-line px-3 py-1.5 text-sm text-ink-2'}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>
          </Field>
        )}
        {linked.length === 0 && (
          <Field label="Guardado até agora" hint="Ou escolha investimentos acima para somar sozinho.">
            <MoneyInput value={saved} onChange={setSaved} />
          </Field>
        )}
        <div className="flex gap-2">
          {editing && (
            <Button variant="ghost" onClick={() => void drop()}>
              Apagar
            </Button>
          )}
          <Button type="submit" variant="primary" className="flex-1" disabled={target <= 0 || !name.trim()}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
