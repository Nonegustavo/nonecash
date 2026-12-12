-- The Claude connector may also mark a bill paid ('billPayments'), as the app's "Paguei" does: a new
-- payment row and the expense it becomes, never one already deleted. It still changes and deletes
-- nothing (see 20261211000000_cash_records.sql), so taking a payment back stays in the app.
drop policy if exists "other apps only add expenses" on public.cash_records;
create policy "other apps only add expenses" on public.cash_records
  as restrictive
  for insert to authenticated
  with check (
    ((select auth.jwt()) ->> 'client_id') is null
    or (collection in ('expenses', 'pending', 'billPayments') and not deleted)
  );
