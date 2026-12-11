import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { showToast } from '../../components/Toast'
import { Button, Card } from '../../components/ui'
import { db } from '../../db/schema'
import { convertOldBackup, importOldBackup, parseOldBackup, type Converted } from './oldBackup'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function summary(c: Converted): string {
  const purchases = new Set(c.expenses.map((e) => e.installment?.groupId ?? e.id)).size
  return [
    plural(purchases, 'gasto', 'gastos'),
    plural(c.bills.length, 'conta recorrente', 'contas recorrentes'),
    plural(c.cards.length, 'cartão', 'cartões'),
    plural(c.categories.length, 'categoria', 'categorias'),
    plural(c.banks.length, 'banco', 'bancos'),
    plural(c.products.length, 'investimento', 'investimentos'),
  ].join(', ')
}

/** Ajustes → "Importar do app antigo": reads controle-financeiro-backup.json and adds what isn't here yet. */
export function ImportCard() {
  const input = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<Converted | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function read(file: File) {
    setError(null)
    setFound(null)
    try {
      setFound(convertOldBackup(parseOldBackup(await file.text())))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function run() {
    if (!found) return
    setBusy(true)
    try {
      const added = await importOldBackup(db, found)
      const total = Object.values(added).reduce((sum, n) => sum + n, 0)
      showToast({ message: total === 0 ? 'Tudo já estava aqui: nada novo para importar.' : 'Backup importado.' })
      setFound(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Importar do app antigo">
      <p className="text-sm text-ink-2">
        Escolha o arquivo controle-financeiro-backup.json. Importar de novo o mesmo arquivo não duplica nada, e o que você já editou aqui
        fica como está.
      </p>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void read(file)
          event.target.value = ''
        }}
      />
      {found ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm">Encontrei {summary(found)}.</p>
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy} onClick={() => void run()}>
              Importar
            </Button>
            <Button variant="ghost" onClick={() => setFound(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3" onClick={() => input.current?.click()}>
          <Upload size={16} /> Escolher arquivo
        </Button>
      )}
      {error && <p className="mt-2 text-sm text-critical">{error}</p>}
    </Card>
  )
}
