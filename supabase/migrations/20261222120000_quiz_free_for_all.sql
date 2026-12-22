-- Daily Quiz free for every logged-in user for a while (to engage people while we advertise it).
-- Switch OFF later (Premium only again), no app update needed:
--   update public.app_settings set value = 'false' where key = 'quiz_free';

-- Small key/value table for app switches. Everyone can read it, only the dashboard/admin can change it.
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists "app settings readable" on public.app_settings;
create policy "app settings readable" on public.app_settings for select to anon, authenticated using (true);
grant select on public.app_settings to anon, authenticated;

insert into public.app_settings (key, value) values ('quiz_free', 'true')
on conflict (key) do update set value = 'true', updated_at = now();

-- Same rule as before, plus: any logged-in user while quiz_free is on.
create or replace function public.quiz_allowed(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null and (
    exists (select 1 from public.app_settings where key = 'quiz_free' and value = 'true'::jsonb)
    or exists (select 1 from public.user_premium where user_id = uid and (premium_until >= current_date or store_until >= now()))
    or exists (select 1 from public.profiles where id = uid and role = 'admin')
    or exists (select 1 from public.agents where (owner_user_id = uid or user_id = uid) and verified = true and coalesce(status, '') <> 'suspended')
  )
$$;
revoke all on function public.quiz_allowed(uuid) from public, anon, authenticated;
grant execute on function public.quiz_allowed(uuid) to service_role;
