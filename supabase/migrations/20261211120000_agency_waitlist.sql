-- "Agencies from your country are coming soon — Notify me".
-- A pilgrim taps Notify me on the agencies screen: one row here. When an agency from that
-- country is verified (website Admin → Verify), everyone waiting gets a notification once.
-- Run in the Supabase SQL editor. Safe to run twice.
create table if not exists public.agency_waitlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  country text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (user_id, country)
);
alter table public.agency_waitlist enable row level security;
drop policy if exists "Own agency waitlist" on public.agency_waitlist;
create policy "Own agency waitlist" on public.agency_waitlist for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Admins read agency waitlist" on public.agency_waitlist;
create policy "Admins read agency waitlist" on public.agency_waitlist for select to authenticated
  using (public.is_admin());
-- How many people wait per country (Admin): select country, count(*) from agency_waitlist where notified_at is null group by 1 order by 2 desc;
