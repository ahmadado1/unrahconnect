-- Family finder ("Find my family" for Umrah).
-- A son/daughter (the WATCHER, needs Premium) links to a parent (the SHARER, free).
-- The sharer's phone sends its location every few minutes while "Trip mode" is on,
-- and the watcher can open a map to see where they are. Nobody can be watched without
-- accepting a code on their own phone, and either side can stop it at any time.

-- Premium (or admin) check, same rule as the rest of the app.
create or replace function public.family_is_premium(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select uid is not null and (
    exists (select 1 from public.user_premium where user_id = uid and (premium_until >= current_date or store_until >= now()))
    or exists (select 1 from public.profiles where id = uid and role = 'admin')
  )
$$;
revoke all on function public.family_is_premium(uuid) from public, anon;
grant execute on function public.family_is_premium(uuid) to authenticated, service_role;

-- Display name of an account (their name, or a neutral word).
create or replace function public.family_name(uid uuid)
returns text language sql stable security definer set search_path = public, auth as $$
  select coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), nullif(trim(u.raw_user_meta_data->>'name'), ''), 'Family member')
  from auth.users u where u.id = uid
$$;
revoke all on function public.family_name(uuid) from public, anon, authenticated;

-- One-time codes the watcher gives to the sharer (valid 2 days).
create table if not exists public.family_invites (
  code text primary key,
  watcher_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 days'
);
alter table public.family_invites enable row level security;

-- Who can see whom.
create table if not exists public.family_links (
  id uuid primary key default gen_random_uuid(),
  watcher_id uuid not null references auth.users (id) on delete cascade,
  sharer_id uuid not null references auth.users (id) on delete cascade,
  label text, -- the watcher's own name for them, e.g. "Mama"
  last_ping_at timestamptz,
  created_at timestamptz not null default now(),
  unique (watcher_id, sharer_id)
);
alter table public.family_links enable row level security;
drop policy if exists "family links of mine" on public.family_links;
create policy "family links of mine" on public.family_links for select to authenticated
  using (watcher_id = auth.uid() or sharer_id = auth.uid());

-- Last known location of each sharer (one row per person, overwritten).
create table if not exists public.family_locations (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy real,
  battery real,
  sharing boolean not null default true,
  sos_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.family_locations enable row level security;
drop policy if exists "family location visible" on public.family_locations;
create policy "family location visible" on public.family_locations for select to authenticated
  using (
    user_id = auth.uid()
    or (public.family_is_premium(auth.uid())
        and exists (select 1 from public.family_links l where l.sharer_id = family_locations.user_id and l.watcher_id = auth.uid()))
  );

-- Watcher: make a new code (Premium). Old unused codes are removed.
create or replace function public.family_create_invite()
returns text language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  if uid is null then raise exception 'login required'; end if;
  if not public.family_is_premium(uid) then raise exception 'premium required'; end if;
  delete from public.family_invites where watcher_id = uid or expires_at < now();
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.family_invites where code = c);
  end loop;
  insert into public.family_invites (code, watcher_id) values (c, uid);
  return c;
end $$;
revoke all on function public.family_create_invite() from public, anon;
grant execute on function public.family_create_invite() to authenticated;

-- Sharer: accept a code. Returns the watcher's name.
create or replace function public.family_accept_invite(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  inv public.family_invites;
begin
  if uid is null then raise exception 'login required'; end if;
  select * into inv from public.family_invites where code = upper(trim(p_code));
  if inv.code is null then raise exception 'invalid code'; end if;
  if inv.expires_at < now() then raise exception 'expired code'; end if;
  if inv.watcher_id = uid then raise exception 'own code'; end if;
  insert into public.family_links (watcher_id, sharer_id) values (inv.watcher_id, uid)
  on conflict (watcher_id, sharer_id) do nothing;
  delete from public.family_invites where code = inv.code;
  return json_build_object('watcher', public.family_name(inv.watcher_id));
end $$;
revoke all on function public.family_accept_invite(text) from public, anon;
grant execute on function public.family_accept_invite(text) to authenticated;

-- Everything the Family screen needs, in one call.
create or replace function public.family_list()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'premium', public.family_is_premium(auth.uid()),
    'watching', coalesce((
      select json_agg(json_build_object(
        'linkId', l.id, 'userId', l.sharer_id,
        'name', coalesce(nullif(l.label, ''), public.family_name(l.sharer_id)),
        'lat', case when public.family_is_premium(auth.uid()) then f.lat end,
        'lng', case when public.family_is_premium(auth.uid()) then f.lng end,
        'accuracy', f.accuracy, 'battery', f.battery, 'sharing', coalesce(f.sharing, false),
        'sosAt', f.sos_at, 'updatedAt', f.updated_at
      ) order by l.created_at)
      from public.family_links l left join public.family_locations f on f.user_id = l.sharer_id
      where l.watcher_id = auth.uid()), '[]'::json),
    'watchers', coalesce((
      select json_agg(json_build_object('linkId', l.id, 'name', public.family_name(l.watcher_id)) order by l.created_at)
      from public.family_links l where l.sharer_id = auth.uid()), '[]'::json)
  )
$$;
revoke all on function public.family_list() from public, anon;
grant execute on function public.family_list() to authenticated;

-- Sharer's phone: save my location (also used when sharing is switched off, and for SOS).
create or replace function public.family_report(p_lat double precision, p_lng double precision, p_accuracy real default null,
  p_battery real default null, p_sharing boolean default true, p_sos boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  insert into public.family_locations (user_id, lat, lng, accuracy, battery, sharing, sos_at, updated_at)
  values (uid, p_lat, p_lng, p_accuracy, p_battery, p_sharing, case when p_sos then now() end, now())
  on conflict (user_id) do update set
    lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, battery = excluded.battery,
    sharing = excluded.sharing, sos_at = coalesce(excluded.sos_at, public.family_locations.sos_at), updated_at = now();
end $$;
revoke all on function public.family_report(double precision, double precision, real, real, boolean, boolean) from public, anon;
grant execute on function public.family_report(double precision, double precision, real, real, boolean, boolean) to authenticated;

-- Sharer switched Trip mode off: keep the last spot but mark it as not live.
create or replace function public.family_sharing_off()
returns void language sql security definer set search_path = public as $$
  update public.family_locations set sharing = false where user_id = auth.uid()
$$;
revoke all on function public.family_sharing_off() from public, anon;
grant execute on function public.family_sharing_off() to authenticated;

-- Either side can end a link. The watcher can also rename it.
create or replace function public.family_stop(p_link uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.family_links where id = p_link and (watcher_id = auth.uid() or sharer_id = auth.uid())
$$;
revoke all on function public.family_stop(uuid) from public, anon;
grant execute on function public.family_stop(uuid) to authenticated;

create or replace function public.family_rename(p_link uuid, p_label text)
returns void language sql security definer set search_path = public as $$
  update public.family_links set label = nullif(left(trim(p_label), 40), '') where id = p_link and watcher_id = auth.uid()
$$;
revoke all on function public.family_rename(uuid, text) from public, anon;
grant execute on function public.family_rename(uuid, text) to authenticated;
