import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { Button, Field, IconButton, Segmented, Switch, TextInput } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { Payday } from '../../db/types'
import { newId } from '../../lib/ids'
import { paydayFromDraft, paydaysOf, type PaydayDraft } from './logic'

const toDraft = (payday: Payday): PaydayDraft => ({
  id: payday.id,
  cents: payday.amountCents ?? 0,
  kind: payday.rule.kind,
  n: String(payday.rule.kind === 'day' ? payday.rule.day : payday.rule.n),
  previousBusinessDay: Boolean(payday.previousBusinessDay),
})

const blank = (day: number, cents = 0): PaydayDraft => ({ id: newId(), cents, kind: 'day', n: String(day), previousBusinessDay: true })

function PaydayFields({ draft, index, onChange, onRemove }: { draft: PaydayDraft; index: number; onChange: (draft: PaydayDraft) => void; onRemove: () => void }) {
  const set = (change: Partial<PaydayDraft>) => onChange({ ...draft, ...change })
  return (
    <div role="group" aria-label={`${index + 1}º pagamento`} className="space-y-3 rounded-2xl border border-line p-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">{index + 1}º pagamento</span>
        <IconButton label={`Tirar o ${index + 1}º pagamento`} onClick={onRemove}>
          <Trash2 size={18} />
        </IconButton>
      </div>
      <Field label="Valor líquido" hint="O que cai na conta. Pode deixar em 0,00 e usar só o dia.">
        <MoneyInput value={draft.cents} onChange={(cents) => set({ cents })} />
      </Field>
      <Field label="Cai no" group>
        <Segmented
          label="Como conta o dia do pagamento"
          value={draft.kind}
          options={[
            { value: 'day', label: 'Dia do mês' },
            { value: 'businessDay', label: 'Dia útil' },
          ]}
          onChange={(kind) => set({ kind })}
        />
      </Field>
      <Field label={draft.kind === 'day' ? 'Dia do mês' : 'Qual dia útil'} hint={draft.kind === 'businessDay' ? 'Conta de segunda a sexta, sem os feriados nacionais.' : undefined}>
        <TextInput inputMode="numeric" value={draft.n} onChange={(e) => set({ n: e.target.value })} required />
      </Field>
      {draft.kind === 'day' && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            Antecipa se não for dia útil
            <span className="block text-xs text-muted">No sábado, domingo ou feriado nacional, cai no dia útil anterior.</span>
          </span>
          <Switch checked={draft.previousBusinessDay} onChange={(previousBusinessDay) => set({ previousBusinessDay })} label="Antecipa se não for dia útil" />
        </label>
      )}
    </div>
  )
}

/** The salary's payments and the days they come, for "até o salário". */
export function SalaryForm({ onClose }: { onClose: () => void }) {
  const settings = useSettings()
  const [drafts, setDrafts] = useState<PaydayDraft[]>(() => {
    const saved = paydaysOf(settings)
    return saved.length > 0 ? saved.map(toDraft) : [blank(5, settings.netSalaryCents ?? 0)]
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const paydays = drafts.map(paydayFromDraft)
    // The old single salary and day give way to the list, so only one of them says when it comes.
    await updateSettings(() => ({ paydays, payday: undefined, netSalaryCents: undefined }))
    onClose()
  }

  return (
    <Modal open title="Salário" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {drafts.map((draft, index) => (
          <PaydayFields
            key={draft.id}
            draft={draft}
            index={index}
            onChange={(next) => setDrafts((all) => all.map((d) => (d.id === draft.id ? next : d)))}
            onRemove={() => setDrafts((all) => all.filter((d) => d.id !== draft.id))}
          />
        ))}
        <Button type="button" className="w-full" onClick={() => setDrafts((all) => [...all, blank(all.length === 0 ? 5 : 15)])}>
          <Plus size={18} /> Outro pagamento
        </Button>
        <Button type="submit" variant="primary" className="w-full">
          Salvar
        </Button>
      </form>
    </Modal>
  )
}
