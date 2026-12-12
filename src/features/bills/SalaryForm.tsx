import { useState, type FormEvent } from 'react'
import { MoneyInput } from '../../components/MoneyInput'
import { Modal } from '../../components/Modal'
import { Button, Field, Segmented, TextInput } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'

/** The salary and the day it comes, for "até o salário" and the timeline. */
export function SalaryForm({ onClose }: { onClose: () => void }) {
  const settings = useSettings()
  const [cents, setCents] = useState(settings.netSalaryCents ?? 0)
  const [kind, setKind] = useState<'day' | 'businessDay'>(settings.payday?.kind ?? 'businessDay')
  const [n, setN] = useState(String(settings.payday ? (settings.payday.kind === 'day' ? settings.payday.day : settings.payday.n) : 5))

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = Math.min(kind === 'day' ? 31 : 23, Math.max(1, Math.floor(Number(n)) || 1))
    await updateSettings(() => ({
      netSalaryCents: cents || undefined,
      payday: kind === 'day' ? { kind, day: value } : { kind, n: value },
    }))
    onClose()
  }

  return (
    <Modal open title="Salário" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Salário líquido" hint="O que cai na conta. Pode deixar em 0,00 e usar só o dia.">
          <MoneyInput value={cents} onChange={setCents} />
        </Field>
        <Field label="Cai no" group>
          <Segmented
            label="Como conta o dia do salário"
            value={kind}
            options={[
              { value: 'businessDay', label: 'Dia útil' },
              { value: 'day', label: 'Dia do mês' },
            ]}
            onChange={setKind}
          />
        </Field>
        <Field label={kind === 'day' ? 'Dia do mês' : 'Qual dia útil'} hint={kind === 'businessDay' ? 'Conta de segunda a sexta, sem os feriados nacionais.' : undefined}>
          <TextInput inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} required />
        </Field>
        <Button type="submit" variant="primary" className="w-full">
          Salvar
        </Button>
      </form>
    </Modal>
  )
}
