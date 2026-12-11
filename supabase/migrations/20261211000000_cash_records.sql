-- Server side of NoneCash's local-first sync, in the same Supabase project as NoneFit (its own table,
-- so neither app sees the other's records). Every row of every local table is one record here, keyed by
-- (user, collection, id). The client owns the schema; the server orders writes (rev) and keeps the
-- newest version of each record. Same design as NoneFit's public.records. Safe to run again.

create sequence if not exists public.cash_records_rev_seq;

create table if not exists public.cash_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null,
  deleted boolean not null default false,
  rev bigint not null default nextval('public.cash_records_rev_seq'),
  primary key (user_id, collection, id)
);

create index if not exists cash_records_user_rev_idx on public.cash_records (user_id, rev);

-- Every write gets a new rev, so a client can pull "everything after rev N". Revs follow the commit
-- order: each write of a user takes that user's transaction-level advisory lock before its rev and keeps
-- it until the commit, so a pull never moves past a rev that commits a moment later. Other users never
-- wait, and pulls never lock.
create or replace function public.cash_records_bump_rev()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  new.rev := nextval('public.cash_records_rev_seq');
  return new;
end;
$$;

drop trigger if exists cash_records_bump_rev on public.cash_records;
create trigger cash_records_bump_rev
  before insert or update on public.cash_records
  for each row execute function public.cash_records_bump_rev();

alter table public.cash_records enable row level security;

drop policy if exists "cash records are private" on public.cash_records;
create policy "cash records are private" on public.cash_records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.cash_records to authenticated;
grant usage, select on sequence public.cash_records_rev_seq to authenticated;

-- Upsert in which the newest client timestamp wins.
create or replace function public.push_cash_records(items jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.cash_records as r (user_id, collection, id, data, updated_at, deleted)
  select (select auth.uid()), i.collection, i.id, coalesce(i.data, '{}'::jsonb), i.updated_at, coalesce(i.deleted, false)
  from jsonb_to_recordset(items) as i (collection text, id text, data jsonb, updated_at bigint, deleted boolean)
  on conflict (user_id, collection, id) do update
    set data = excluded.data,
        updated_at = excluded.updated_at,
        deleted = excluded.deleted
    where r.updated_at < excluded.updated_at;
$$;

revoke execute on function public.push_cash_records(jsonb) from public, anon;
grant execute on function public.push_cash_records(jsonb) to authenticated;

-- Other apps signed in through Supabase Auth's OAuth 2.1 server (the Claude connector, see
-- supabase/functions/nonecash-mcp) get the user's own kind of token, with the app's client_id in it.
-- These restrictive policies, which every row must also pass, narrow such a token: it reads all of the
-- user's own records, adds only expenses ('expenses') and expenses waiting for a look ('pending'), none
-- already deleted, and changes or deletes nothing, not even what it added. The app's own sessions have no
-- client_id, so for them nothing changes.
drop policy if exists "other apps only add expenses" on public.cash_records;
create policy "other apps only add expenses" on public.cash_records
  as restrictive
  for insert to authenticated
  with check (
    ((select auth.jwt()) ->> 'client_id') is null
    or (collection in ('expenses', 'pending') and not deleted)
  );

drop policy if exists "other apps don't change cash records" on public.cash_records;
create policy "other apps don't change cash records" on public.cash_records
  as restrictive
  for update to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null)
  with check (((select auth.jwt()) ->> 'client_id') is null);

drop policy if exists "other apps don't delete cash records" on public.cash_records;
create policy "other apps don't delete cash records" on public.cash_records
  as restrictive
  for delete to authenticated
  using (((select auth.jwt()) ->> 'client_id') is null);
