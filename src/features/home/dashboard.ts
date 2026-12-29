import type { DashboardBlockSetting } from '../../db/types'

/**
 * The home's dashboard: the blocks the owner picks, in the order and size chosen (Folhas 2). Only the
 * arrangement lives here, as pure functions over a list; what each block shows is in blocks.tsx. The
 * arrangement is kept in the settings (`dashboard`), so it syncs with them.
 */

export type BlockKind = 'gasto' | 'pagar' | 'fatura' | 'grafico' | 'limites' | 'proximas' | 'categorias' | 'investimentos' | 'ultimos'

/**
 * P, M and G: a third of the row, a third and taller, two thirds (on the phone: half, whole, whole; on the
 * widest windows the row holds twice as many, so a sixth, a sixth and taller, a third).
 */
export type BlockSize = 'p' | 'm' | 'g'

export interface DashboardBlock {
  kind: BlockKind
  size: BlockSize
}

export interface BlockInfo {
  label: string
  /** What it shows, in the drawer of blocks to add. */
  description: string
  size: BlockSize
}

/** Every block there is, in the drawer's order. */
export const BLOCKS: Record<BlockKind, BlockInfo> = {
  gasto: { label: 'Gasto no mês', description: 'O total do mês contra os limites', size: 'p' },
  pagar: { label: 'A pagar', description: 'O que falta pagar até o salário', size: 'p' },
  fatura: { label: 'Fatura atual', description: 'A fatura aberta de cada cartão', size: 'p' },
  grafico: { label: 'Gastos por dia', description: 'O mês em barras, com a média', size: 'g' },
  limites: { label: 'Limites', description: 'As categorias com limite no mês', size: 'm' },
  proximas: { label: 'Próximas contas', description: 'As contas que vencem a seguir', size: 'g' },
  categorias: { label: 'Por categoria', description: 'Quanto foi para cada categoria', size: 'm' },
  investimentos: { label: 'Investimentos', description: 'O saldo e o próximo vencimento', size: 'p' },
  ultimos: { label: 'Últimos gastos', description: 'Os lançamentos mais recentes', size: 'm' },
}

export const BLOCK_KINDS = Object.keys(BLOCKS) as BlockKind[]

export const SIZES: BlockSize[] = ['p', 'm', 'g']

export const isBlockKind = (kind: unknown): kind is BlockKind => typeof kind === 'string' && Object.hasOwn(BLOCKS, kind)

const isSize = (size: unknown): size is BlockSize => size === 'p' || size === 'm' || size === 'g'

/** What a new install shows: the numbers of the month at the top, then the chart and the lists. */
export const DEFAULT_DASHBOARD: readonly DashboardBlock[] = [
  { kind: 'gasto', size: 'p' },
  { kind: 'pagar', size: 'p' },
  { kind: 'fatura', size: 'p' },
  { kind: 'grafico', size: 'g' },
  { kind: 'limites', size: 'm' },
  { kind: 'proximas', size: 'g' },
  { kind: 'investimentos', size: 'p' },
  { kind: 'categorias', size: 'g' },
]

/**
 * The dashboard to show from what is stored: the default one when nothing is (or it isn't a list);
 * otherwise the blocks this version knows, each once, with a size it knows. An empty list stays empty:
 * the owner took every block out.
 */
export function readDashboard(stored: unknown): DashboardBlock[] {
  if (!Array.isArray(stored)) return DEFAULT_DASHBOARD.map((block) => ({ ...block }))
  const seen = new Set<BlockKind>()
  const blocks: DashboardBlock[] = []
  for (const entry of stored as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const { kind, size } = entry as Record<string, unknown>
    if (!isBlockKind(kind) || seen.has(kind)) continue
    seen.add(kind)
    blocks.push({ kind, size: isSize(size) ? size : BLOCKS[kind].size })
  }
  return blocks
}

/**
 * What to store for an edited dashboard. Blocks a newer version of the app put there, which this one
 * doesn't know, are kept at the end instead of being lost.
 */
export function storeDashboard(blocks: readonly DashboardBlock[], stored: unknown): DashboardBlockSetting[] {
  const unknown = Array.isArray(stored)
    ? (stored as unknown[]).flatMap((entry) => {
        if (typeof entry !== 'object' || entry === null) return []
        const { kind, size } = entry as Record<string, unknown>
        return typeof kind === 'string' && !isBlockKind(kind) ? [{ kind, size: typeof size === 'string' ? size : 'p' }] : []
      })
    : []
  return [...blocks.map(({ kind, size }) => ({ kind, size })), ...unknown]
}

/** The blocks not on the dashboard, in the drawer's order. */
export const availableBlocks = (blocks: readonly DashboardBlock[]): BlockKind[] =>
  BLOCK_KINDS.filter((kind) => !blocks.some((block) => block.kind === kind))

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

/** Puts a block on the dashboard at `at` (the end when missing), in its usual size. Once only. */
export function addBlock(blocks: readonly DashboardBlock[], kind: BlockKind, at = blocks.length): DashboardBlock[] {
  if (blocks.some((block) => block.kind === kind)) return [...blocks]
  const next = [...blocks]
  next.splice(clamp(Math.trunc(at), 0, blocks.length), 0, { kind, size: BLOCKS[kind].size })
  return next
}

export const removeBlock = (blocks: readonly DashboardBlock[], kind: BlockKind): DashboardBlock[] =>
  blocks.filter((block) => block.kind !== kind)

export const resizeBlock = (blocks: readonly DashboardBlock[], kind: BlockKind, size: BlockSize): DashboardBlock[] =>
  blocks.map((block) => (block.kind === kind ? { ...block, size } : block))

/** Takes a block from where it is and puts it at position `to` of the list (clamped to the ends). */
export function moveBlock(blocks: readonly DashboardBlock[], kind: BlockKind, to: number): DashboardBlock[] {
  const from = blocks.findIndex((block) => block.kind === kind)
  if (from < 0) return [...blocks]
  const next = [...blocks]
  const [block] = next.splice(from, 1)
  next.splice(clamp(Math.trunc(to), 0, next.length), 0, block)
  return next
}

/** One place up (-1) or down (+1); at an end it stays. */
export function shiftBlock(blocks: readonly DashboardBlock[], kind: BlockKind, by: -1 | 1): DashboardBlock[] {
  const from = blocks.findIndex((block) => block.kind === kind)
  return from < 0 ? [...blocks] : moveBlock(blocks, kind, from + by)
}

/** Whether two arrangements are the same (to tell an edit that changed nothing). */
export const sameDashboard = (a: readonly DashboardBlock[], b: readonly DashboardBlock[]): boolean =>
  a.length === b.length && a.every((block, i) => block.kind === b[i].kind && block.size === b[i].size)
