import { useEffect, useState } from 'react'
import { Button, Card, Switch } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { NotifySettings } from '../../db/types'
import { isAndroidApp } from '../../lib/platform'
import { askPermission, notificationsAllowed, refreshNotifications } from '../notify/notify'

const ROWS: { key: keyof NotifySettings; label: string; hint: string }[] = [
  { key: 'bills', label: 'Contas a vencer', hint: 'Na véspera e no dia, às 9h, com o botão Paguei.' },
  { key: 'maturities', label: 'Investimentos a vencer', hint: 'Uma semana antes do vencimento.' },
  { key: 'limits', label: 'Limite de categoria', hint: 'Ao chegar a 80% do limite do mês e ao passar dele.' },
]

export function NotifyCard() {
  const settings = useSettings()
  const [allowed, setAllowed] = useState<boolean>()

  useEffect(() => {
    void notificationsAllowed().then(setAllowed)
  }, [])

  if (!isAndroidApp()) {
    return (
      <Card title="Lembretes">
        <p className="text-sm text-ink-2">Os lembretes de contas, vencimentos e limites aparecem no app Android.</p>
      </Card>
    )
  }

  async function allow() {
    const ok = await askPermission().catch(() => false)
    setAllowed(ok)
    if (ok) refreshNotifications()
  }

  const toggle = (key: keyof NotifySettings, value: boolean) =>
    void updateSettings((current) => ({ notify: { ...current.notify, [key]: value } }))

  return (
    <Card title="Lembretes">
      {allowed === false && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
          <p className="text-sm text-ink-2">O celular ainda não deixa o NoneCash mostrar notificações.</p>
          <Button onClick={() => void allow()}>Permitir</Button>
        </div>
      )}
      <ul className="space-y-3">
        {ROWS.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">{row.label}</p>
              <p className="text-xs text-ink-2">{row.hint}</p>
            </div>
            <Switch checked={settings.notify?.[row.key] !== false} onChange={(value) => toggle(row.key, value)} label={row.label} />
          </li>
        ))}
      </ul>
    </Card>
  )
}
