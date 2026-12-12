// The connector's calls to the project's API, always with the signed-in user's own token: the database's
// row level security keeps every read and write to that user's rows, and its restrictive policies let a
// token given to Claude only read, add expenses and mark bills paid (supabase/migrations/20261211000000_cash_records.sql,
// 20261212000000_claude_pays_bills.sql).
import { lastDay } from './finance.ts'
import { RefusedWrite, type Backend, type NewRecord, type RecordQuery } from './mcp.ts'
import type { Row } from './finance.ts'

/** The project's publishable key (SUPABASE_PUBLISHABLE_KEYS, a JSON object by key name), or the legacy anon key. */
export function publishableKey(env: (name: string) => string | undefined): string | undefined {
  try {
    const keys = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, unknown>
    const key = keys.default ?? Object.values(keys)[0]
    if (typeof key === 'string' && key) return key
  } catch {
    // Falls back to the legacy key.
  }
  return env('SUPABASE_ANON_KEY') || undefined
}

/** Only plain values go into a filter: PostgREST reads commas and parentheses in them. */
const safe = (value: string): string => {
  if (!/^[\w:.-]+$/.test(value)) throw new Error('Unexpected characters in a filter value')
  return value
}

export function supabaseBackend(url: string, apikey: string, fetcher: typeof fetch = fetch): Backend {
  const base = url.replace(/\/+$/, '')
  const headers = (token: string) => ({ apikey, Authorization: `Bearer ${token}` })
  return {
    async user(token) {
      const response = await fetcher(`${base}/auth/v1/user`, { headers: headers(token) })
      if (response.status === 401 || response.status === 403) return undefined
      if (!response.ok) throw new Error(`Supabase Auth answered ${response.status}`)
      const user = (await response.json()) as { id?: unknown }
      return typeof user.id === 'string' ? { id: user.id } : undefined
    },
    async records(token: string, query: RecordQuery): Promise<Row[]> {
      const params = new URLSearchParams({ select: 'id,data', collection: `eq.${safe(query.collection)}`, deleted: 'is.false' })
      if (query.id !== undefined) params.append('id', `eq.${safe(query.id)}`)
      if (query.month !== undefined) {
        const month = safe(query.month)
        params.append('or', `(data->>invoiceMonth.eq.${month},and(data->>date.gte.${month}-01,data->>date.lte.${lastDay(month)}))`)
      }
      if (query.dayField !== undefined) {
        const field = `data->>${safe(query.dayField)}`
        if (query.from !== undefined) params.append(field, `gte.${safe(query.from)}`)
        if (query.to !== undefined) params.append(field, `lte.${safe(query.to)}`)
        params.set('order', `${field}.asc,id.asc`)
      } else params.set('order', 'id.asc')
      params.set('offset', String(query.offset))
      params.set('limit', String(query.limit))
      const response = await fetcher(`${base}/rest/v1/cash_records?${params}`, { headers: headers(token) })
      if (!response.ok) throw new Error(`The database answered ${response.status}`)
      const rows = (await response.json()) as { id?: unknown; data?: unknown }[]
      return rows.map(({ id, data }) => ({
        id: String(id),
        data: data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
      }))
    },
    async add(token: string, records: NewRecord[], updatedAt: number): Promise<boolean> {
      // As the app's push would store them, the user_id from the token (the column's default). One
      // statement, so all go in or none. A plain insert: the same call sent twice finds its ids (23505).
      const rows = records.map(({ collection, id, data }) => ({ collection, id, data, updated_at: updatedAt, deleted: false }))
      const response = await fetcher(`${base}/rest/v1/cash_records`, {
        method: 'POST',
        headers: { ...headers(token), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(rows),
      })
      if (response.ok) return true
      const problem = (await response.json().catch(() => null)) as { code?: unknown; message?: unknown } | null
      if (problem?.code === '23505') return false
      if (problem?.code === '42501' || response.status === 404) throw new RefusedWrite(String(problem?.message ?? 'refused'))
      throw new Error(`The database answered ${response.status}${typeof problem?.message === 'string' ? `: ${problem.message}` : ''}`)
    },
  }
}
