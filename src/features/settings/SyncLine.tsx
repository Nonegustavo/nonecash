import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react'
import { format } from 'date-fns'
import type { ReactNode } from 'react'
import { cx } from '../../components/ui'
import { useSyncState } from '../../sync/controller'

interface SyncView {
  icon: ReactNode
  text: string
  className: string
  detail?: string
}

/** What the sync is doing, as an icon and a sentence. */
function useSyncView(): SyncView {
  const sync = useSyncState()
  if (!sync.configured) return { icon: <CloudOff size={14} />, text: 'Só neste aparelho', className: 'text-muted' }
  if (sync.expired) return { icon: <TriangleAlert size={14} />, text: 'Sua sessão expirou. Entre de novo.', className: 'text-critical' }
  if (!sync.email) return { icon: <CloudOff size={14} />, text: 'Sincronização desligada', className: 'text-muted' }
  switch (sync.phase) {
    case 'syncing':
      return { icon: <RefreshCw size={14} className="animate-spin" />, text: 'Sincronizando…', className: 'text-ink-2' }
    case 'offline':
      return { icon: <CloudOff size={14} />, text: 'Sem internet', className: 'text-ink-2' }
    case 'error':
      return {
        icon: <TriangleAlert size={14} />,
        text: sync.error ?? 'Erro ao sincronizar.',
        className: 'text-critical',
        detail: sync.errorDetail,
      }
    default:
      return {
        icon: <Cloud size={14} />,
        text: sync.lastOkAt ? `Sincronizado em ${format(sync.lastOkAt, "dd/MM 'às' HH:mm")}` : 'Conectado',
        className: 'text-ink-2',
      }
  }
}

/**
 * The sync's state in one line, with when it last worked. `compact` is the foot of the computer's menu:
 * the icon with the sentence beside it on a wide window; on a narrower one the icon alone, the sentence
 * on hover and for screen readers.
 */
export function SyncLine({ compact }: { compact?: boolean }) {
  const { icon, text, className, detail } = useSyncView()
  if (compact) {
    return (
      <span
        role="status"
        title={detail ? `${text}\n${detail}` : text}
        className={cx('relative flex size-11 shrink-0 items-center justify-center xl:h-9 xl:w-full xl:justify-start xl:gap-3 xl:px-3', className)}
      >
        <span className="flex w-[18px] shrink-0 justify-center">{icon}</span>
        <span className="sr-only xl:hidden">{text}</span>
        <span className="hidden min-w-0 truncate text-xs xl:block">{text}</span>
      </span>
    )
  }
  return (
    <span className="block">
      <span className={cx('flex items-center gap-1.5', className)}>
        {icon}
        <span className="min-w-0">{text}</span>
      </span>
      {detail && <span className="mt-0.5 block text-xs break-words text-muted">{detail}</span>}
    </span>
  )
}
