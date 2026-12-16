import { Card, Segmented } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { Theme } from '../../db/types'
import { applyTheme } from '../../lib/theme'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' },
]

/** Claro, Escuro ou Sistema: saved in the settings, so the other devices follow too. */
export function AppearanceCard() {
  const settings = useSettings()

  function choose(theme: Theme) {
    // Shown at once; the stored settings (App) say the same a moment later.
    applyTheme(theme)
    void updateSettings(() => ({ theme }))
  }

  return (
    <Card title="Aparência">
      <Segmented label="Tema" value={settings.theme ?? 'system'} options={THEMES} onChange={choose} />
      <p className="mt-2 text-xs text-muted">Sistema segue o modo claro ou escuro do aparelho.</p>
    </Card>
  )
}
