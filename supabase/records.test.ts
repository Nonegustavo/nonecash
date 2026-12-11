import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

// Minimal stand-ins for what Supabase provides: the API roles, auth.users, auth.uid() and auth.jwt()
// (as Supabase defines it).
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb $$;
  grant usage on schema auth, public to anon, authenticated;
`

const USER_A = '00000000-0000-0000-0000-00000000000a'
const USER_B = '00000000-0000-0000-0000-00000000000b'
const CLAUDE = 'claude-client'
const migrationsDir = fileURLToPath(new URL('./migrations/', import.meta.url))

let pg: PGlite

async function applyMigrations() {
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await pg.exec(readFileSync(migrationsDir + file, 'utf8'))
  }
}

/** Runs `sql` as `user`: signed in to the app, or through another app (OAuth) with its `client`. */
async function asUser<T>(user: string, sql: string, params: unknown[] = [], client?: string): Promise<T[]> {
  const claims = { sub: user, role: 'authenticated', ...(client && { client_id: client }) }
  await pg.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
    user,
    JSON.stringify(claims),
  ])
  await pg.exec('set role authenticated')
  try {
    return (await pg.query<T>(sql, params)).rows
  } finally {
    await pg.exec('reset role')
  }
}

const push = (user: string, items: object[], client?: string) =>
  asUser(user, 'select public.push_cash_records($1::jsonb)', [JSON.stringify(items)], client)

interface Row {
  collection: string
  id: string
  data: { amountCents: number }
  updated_at: number | string
  deleted: boolean
  rev: number | string
}

const records = (user: string, client?: string) =>
  asUser<Row>(user, 'select collection, id, data, updated_at, deleted, rev from public.cash_records order by rev', [], client)

const expense = (amountCents: number, updatedAt: number, deleted = false, id = 'e1') => ({
  collection: 'expenses',
  id,
  data: { amountCents },
  updated_at: updatedAt,
  deleted,
})

beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(SUPABASE_STUBS)
  await pg.exec(`insert into auth.users values ('${USER_A}'), ('${USER_B}')`)
  await applyMigrations()
})

describe('cash_records migration', () => {
  it('stores pushed records for the logged-in user', async () => {
    await push(USER_A, [expense(4500, 1000)])
    expect(await records(USER_A)).toEqual([expect.objectContaining({ id: 'e1', data: { amountCents: 4500 } })])
  })

  it('ignores a push older than the stored version', async () => {
    const [before] = await records(USER_A)
    await push(USER_A, [expense(1, 500)])
    const [after] = await records(USER_A)
    expect(after.data.amountCents).toBe(4500)
    expect(Number(after.rev)).toBe(Number(before.rev))
  })

  it('applies a newer push and gives it a higher rev', async () => {
    const [before] = await records(USER_A)
    await push(USER_A, [expense(4600, 2000, true)])
    const [after] = await records(USER_A)
    expect(after).toMatchObject({ data: { amountCents: 4600 }, deleted: true })
    expect(Number(after.rev)).toBeGreaterThan(Number(before.rev))
  })

  it('keeps each user’s records private', async () => {
    await push(USER_B, [expense(100, 1000)])
    expect(await records(USER_B)).toEqual([expect.objectContaining({ data: { amountCents: 100 } })])
    expect((await records(USER_A))[0].data.amountCents).toBe(4600)
  })

  it('rejects pushes without a logged-in user', async () => {
    await pg.exec('set role anon')
    try {
      await expect(pg.query('select public.push_cash_records($1::jsonb)', ['[]'])).rejects.toThrow()
    } finally {
      await pg.exec('reset role')
    }
  })

  it('can run again', async () => {
    await applyMigrations()
    expect(await records(USER_A)).toHaveLength(1)
  })
})

describe('another app (the Claude connector)', () => {
  it('reads all of the user’s own records, and only theirs', async () => {
    await push(USER_A, [{ collection: 'cards', id: 'c1', data: {}, updated_at: 1, deleted: false }])
    const rows = await records(USER_A, CLAUDE)
    expect(rows.map((r) => r.collection).sort()).toEqual(['cards', 'expenses'])
  })

  it('adds new expenses and pending ones', async () => {
    await asUser(USER_A, `insert into public.cash_records (collection, id, data, updated_at) values ('expenses', 'e2', '{}', 1)`, [], CLAUDE)
    await asUser(USER_A, `insert into public.cash_records (collection, id, data, updated_at) values ('pending', 'p1', '{}', 1)`, [], CLAUDE)
    expect((await records(USER_A)).map((r) => r.id)).toEqual(expect.arrayContaining(['e2', 'p1']))
  })

  it('adds nothing else, nothing deleted, and changes or deletes nothing', async () => {
    const insert = (collection: string, deleted = false) =>
      asUser(
        USER_A,
        `insert into public.cash_records (collection, id, data, updated_at, deleted) values ($1, 'x-' || $1 || $2::text, '{}', 1, $2)`,
        [collection, deleted],
        CLAUDE,
      )
    await expect(insert('cards')).rejects.toThrow()
    await expect(insert('expenses', true)).rejects.toThrow()
    // A push of a newer version of a record that exists is an update: refused.
    await expect(push(USER_A, [expense(1, 9999, false, 'e2')], CLAUDE)).rejects.toThrow()
    await asUser(USER_A, `update public.cash_records set deleted = true where id = 'e2'`, [], CLAUDE)
    await asUser(USER_A, `delete from public.cash_records where id = 'e2'`, [], CLAUDE)
    const e2 = (await records(USER_A)).find((r) => r.id === 'e2')
    expect(e2).toMatchObject({ deleted: false })
  })
})
