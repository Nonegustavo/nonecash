import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react'
import { BlockLabel, Skeleton, cx } from '../../components/ui'
import { screenScroller } from '../../lib/scroll'
import { BlockBody, BlockLink, type BoardData } from './blocks'
import {
  BLOCKS,
  SIZES,
  addBlock,
  availableBlocks,
  moveBlock,
  removeBlock,
  resizeBlock,
  shiftBlock,
  type BlockKind,
  type BlockSize,
  type DashboardBlock,
} from './dashboard'

/*
 * The dashboard's grid. Showing: two columns on the phone (a P block takes half the row, M and G the
 * whole of it), three on the computer (P and M a third, G two thirds). Editing: one column on the phone,
 * so each block has room for its controls, two on a small computer and three on a large one, next to the
 * drawer of blocks to add.
 *
 * On the widest windows (`4xl`), six columns, showing and editing: the blocks keep their width instead of
 * stretching (each is as wide there as one of three is at `lg`, and beside the drawer as one of three is at
 * `xl`), and a row holds what two rows of three did, side by side, in the same order.
 */
const VIEW_SPAN: Record<BlockSize, string> = {
  p: 'min-h-[112px] lg:min-h-[136px]',
  m: 'col-span-2 lg:col-span-1 lg:min-h-[236px]',
  g: 'col-span-2 lg:min-h-[236px]',
}
const EDIT_SPAN: Record<BlockSize, string> = {
  p: 'lg:min-h-[136px]',
  m: 'lg:col-span-2 lg:min-h-[236px] xl:col-span-1',
  g: 'lg:col-span-2 lg:min-h-[236px]',
}

const SIZE_NAMES: Record<BlockSize, string> = { p: 'pequeno', m: 'médio', g: 'grande' }

/** Where a drag is: what it carries, where it came from, the pointer, and what is under it. */
interface Drag {
  kind: BlockKind
  source: 'board' | 'drawer'
  x: number
  y: number
  /** Past the few pixels a tap may wander: only then is it a drag. */
  moved: boolean
  /** The block under the pointer (the drop goes before it), or the empty place at the end. */
  over?: BlockKind | 'end'
}

/** The six dots of a handle, as in the family's screens. */
function Grip() {
  return (
    <svg aria-hidden width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
      {[2, 7, 12].flatMap((cy) => [2, 8].map((cx) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.4} />))}
    </svg>
  )
}

/**
 * Puts the focus back on a control of a block after it moved (moving it in the page drops the focus); on
 * the block's handle when that control can't take it any more (the arrow up, once the block is first).
 */
const refocus = (selector: string, kind: BlockKind) =>
  requestAnimationFrame(() => {
    const control = document.querySelector<HTMLButtonElement>(selector)
    const target = control && !control.disabled ? control : document.querySelector<HTMLElement>(`[data-handle="${kind}"]`)
    target?.focus()
  })

export function Board({
  blocks,
  data,
  editing,
  onChange,
}: {
  blocks: DashboardBlock[]
  /** Undefined while the data loads. */
  data?: BoardData
  editing: boolean
  onChange: (blocks: DashboardBlock[]) => void
}) {
  const [drag, setDrag] = useState<Drag>()
  // The drag's listeners live on the window for its whole length, so they read the latest of these.
  const latest = useRef({ blocks, onChange })
  latest.current = { blocks, onChange }
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])
  const drawer = useRef<HTMLElement>(null)

  /**
   * A drag from a block's handle (mouse, pen or finger: the handle doesn't scroll the page) or from a row
   * of the drawer (mouse and pen; on a touch screen the row's + adds it). A block follows the pointer
   * through the grid, taking the place of the block it passes over; one from the drawer goes in where
   * it is let go: before the block under it, or at the end.
   */
  const startDrag = (event: ReactPointerEvent, kind: BlockKind, source: Drag['source']) => {
    if (event.button !== 0 || (source === 'drawer' && event.pointerType === 'touch')) return
    if (source === 'drawer' && (event.target as Element).closest('button')) return
    event.preventDefault()
    stop.current?.()
    const startX = event.clientX
    const startY = event.clientY
    let current: Drag = { kind, source, x: startX, y: startY, moved: false }
    // The last block this one took the place of: it isn't taken again until the pointer leaves it,
    // which keeps two blocks of different sizes from trading places back and forth.
    let swapped: BlockKind | 'end' | undefined
    setDrag(current)

    const move = (e: PointerEvent) => {
      const moved = current.moved || Math.hypot(e.clientX - startX, e.clientY - startY) > 6
      const under = document.elementFromPoint(e.clientX, e.clientY)
      const end = under?.closest('[data-drop-end]')
      const target = under?.closest<HTMLElement>('[data-block-kind]')?.dataset.blockKind as BlockKind | undefined
      const over = !moved ? undefined : end ? 'end' : target && target !== kind ? target : undefined
      if (source === 'board' && moved) {
        if (over && over !== swapped) {
          const list = latest.current.blocks
          const to = over === 'end' ? list.length - 1 : list.findIndex((block) => block.kind === over)
          latest.current.onChange(moveBlock(list, kind, to))
          swapped = over
        } else if (!over) swapped = undefined
      }
      current = { ...current, x: e.clientX, y: e.clientY, moved, over }
      setDrag(current)
      // Near the top or the bottom of the screen, the page scrolls along.
      if (moved && e.clientY < 72) screenScroller().scrollBy(0, -12)
      else if (moved && e.clientY > window.innerHeight - 96) screenScroller().scrollBy(0, 12)
    }
    const finish = (dropped: boolean) => {
      if (dropped && source === 'drawer' && current.moved && current.over) {
        const list = latest.current.blocks
        const at = current.over === 'end' ? list.length : list.findIndex((block) => block.kind === current.over)
        latest.current.onChange(addBlock(list, kind, at))
      }
      cleanup()
    }
    const up = () => finish(true)
    const cancel = () => finish(false)
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') finish(false)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape)
      stop.current = undefined
      setDrag(undefined)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape)
    stop.current = cleanup
  }

  /** The handle on the keyboard: the arrows move the block one place. */
  const handleKey = (event: KeyboardEvent, kind: BlockKind) => {
    const by = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : 0
    if (!by) return
    event.preventDefault()
    onChange(shiftBlock(blocks, kind, by))
    refocus(`[data-handle="${kind}"]`, kind)
  }

  const shift = (kind: BlockKind, by: -1 | 1) => {
    onChange(shiftBlock(blocks, kind, by))
    refocus(`[data-shift="${kind}:${by}"]`, kind)
  }

  const showDrawer = () => {
    drawer.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    drawer.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }

  const dragged = drag?.moved ? drag : undefined

  return (
    <div className={cx(editing && 'lg:flex lg:items-start lg:gap-4')}>
      <div
        className={cx(
          'grid min-w-0 gap-3 lg:gap-3.5',
          editing ? 'grid-cols-1 lg:flex-1 lg:grid-cols-2 xl:grid-cols-3 4xl:grid-cols-6' : 'grid-flow-row-dense grid-cols-2 lg:grid-flow-row lg:grid-cols-3 4xl:grid-cols-6',
        )}
      >
        {blocks.map(({ kind, size }, index) => {
          const { label } = BLOCKS[kind]
          return (
            <section
              key={kind}
              data-block-kind={kind}
              aria-label={label}
              className={cx(
                '@container flex min-w-0 flex-col overflow-hidden rounded-xl bg-surface p-4 transition-[opacity,box-shadow]',
                editing ? EDIT_SPAN[size] : VIEW_SPAN[size],
                editing && 'outline-[1.5px] -outline-offset-1 outline-accent-mark/50 outline-dashed',
                dragged?.source === 'board' && dragged.kind === kind && 'opacity-50',
                dragged?.source === 'drawer' && dragged.over === kind && 'ring-2 ring-accent-mark',
              )}
            >
              {editing ? (
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 lg:flex-nowrap">
                  <button
                    type="button"
                    data-handle={kind}
                    aria-label={`Mover ${label}`}
                    title="Arraste para mover (ou use as setas)"
                    onPointerDown={(event) => startDrag(event, kind, 'board')}
                    onKeyDown={(event) => handleKey(event, kind)}
                    className="order-1 -ml-1.5 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink active:cursor-grabbing"
                  >
                    <Grip />
                  </button>
                  <BlockLabel as="h2" className="order-last basis-full lg:order-2 lg:flex-1 lg:basis-auto">
                    {label}
                  </BlockLabel>
                  <span className="order-2 flex gap-1 lg:hidden">
                    <SmallButton label={`Subir ${label}`} data={`${kind}:-1`} disabled={index === 0} onClick={() => shift(kind, -1)}>
                      <ArrowUp size={15} />
                    </SmallButton>
                    <SmallButton label={`Descer ${label}`} data={`${kind}:1`} disabled={index === blocks.length - 1} onClick={() => shift(kind, 1)}>
                      <ArrowDown size={15} />
                    </SmallButton>
                  </span>
                  <span className="order-3 flex-1 lg:hidden" />
                  <span role="radiogroup" aria-label={`Tamanho de ${label}`} className="order-4 flex gap-0.5 rounded-lg border border-line p-0.5">
                    {SIZES.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={size === option}
                        aria-label={SIZE_NAMES[option]}
                        title={SIZE_NAMES[option]}
                        onClick={() => onChange(resizeBlock(blocks, kind, option))}
                        className={cx(
                          'flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-semibold uppercase transition lg:h-[22px] lg:w-5',
                          size === option ? 'bg-accent text-on-accent' : 'text-ink-2 hover:text-ink',
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </span>
                  <button
                    type="button"
                    aria-label={`Tirar ${label}`}
                    title={`Tirar ${label}`}
                    onClick={() => onChange(removeBlock(blocks, kind))}
                    className="order-5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-line text-ink-2 transition hover:text-ink"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="flex h-7 shrink-0 items-center justify-between gap-2">
                  <BlockLabel as="h2">{label}</BlockLabel>
                  <BlockLink kind={kind} label={label} className={cx(size === 'p' && 'hidden lg:inline')} />
                </div>
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                {data ? (
                  <BlockBody kind={kind} size={size} data={data} />
                ) : (
                  <div className="mt-3 space-y-2">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                )}
              </div>
            </section>
          )
        })}
        {editing && (
          <button
            type="button"
            data-drop-end=""
            onClick={showDrawer}
            className={cx(
              'flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed p-3 text-center text-[13px] transition lg:min-h-[136px]',
              dragged?.over === 'end' ? 'border-accent-mark text-ink' : 'border-line text-ink-2 hover:text-ink',
            )}
          >
            <Plus size={22} strokeWidth={1.6} />
            Solte um bloco aqui
          </button>
        )}
      </div>

      {editing && (
        <Drawer
          ref={drawer}
          blocks={blocks}
          onAdd={(kind) => onChange(addBlock(blocks, kind))}
          onDragStart={(event, kind) => startDrag(event, kind, 'drawer')}
          dragging={dragged?.source === 'drawer' ? dragged.kind : undefined}
        />
      )}

      {dragged && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 rounded-lg border border-accent-mark bg-surface-2 px-3 py-1.5 text-xs font-semibold tracking-[0.08em] text-ink uppercase shadow-lg shadow-shade"
          style={{ left: dragged.x + 14, top: dragged.y - 34 }}
        >
          {BLOCKS[dragged.kind].label}
        </div>
      )}
    </div>
  )
}

function SmallButton({ label, data, disabled, onClick, children }: { label: string; data: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-shift={data}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-md border border-line text-ink-2 transition hover:text-ink disabled:opacity-35"
    >
      {children}
    </button>
  )
}

/** The blocks that aren't on the dashboard, to drag onto it or add with the +. */
function Drawer({
  ref,
  blocks,
  onAdd,
  onDragStart,
  dragging,
}: {
  ref: Ref<HTMLElement>
  blocks: DashboardBlock[]
  onAdd: (kind: BlockKind) => void
  onDragStart: (event: ReactPointerEvent, kind: BlockKind) => void
  dragging?: BlockKind
}) {
  const free = availableBlocks(blocks)
  return (
    <aside ref={ref} aria-label="Adicionar bloco" className="mt-4 flex flex-col rounded-xl bg-surface p-[18px] lg:sticky lg:top-8 lg:mt-0 lg:w-[230px] lg:shrink-0">
      <BlockLabel as="h2">Adicionar bloco</BlockLabel>
      <p className="mt-1.5 mb-2.5 text-[13px] leading-snug text-ink-2">
        {free.length === 0 ? (
          'Todos os blocos já estão no painel.'
        ) : (
          <>
            <span className="lg:hidden">Toque no + para pôr no painel.</span>
            <span className="hidden lg:inline">Arraste para o painel ou clique no +.</span>
          </>
        )}
      </p>
      <ul>
        {free.map((kind) => (
          <li
            key={kind}
            onPointerDown={(event) => onDragStart(event, kind)}
            className={cx('flex items-center gap-2.5 border-t border-line py-2.5 lg:cursor-grab', dragging === kind && 'opacity-50')}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{BLOCKS[kind].label}</span>
              <span className="text-xs text-ink-2">{BLOCKS[kind].description}</span>
            </span>
            <button
              type="button"
              aria-label={`Pôr ${BLOCKS[kind].label} no painel`}
              title={`Pôr ${BLOCKS[kind].label} no painel`}
              onClick={() => onAdd(kind)}
              className="flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-accent-mark text-accent-ink transition hover:bg-accent/15"
            >
              <Plus size={17} />
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
