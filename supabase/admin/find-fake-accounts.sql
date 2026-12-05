-- FIND FAKE ACCOUNTS (read only: this changes nothing).
-- Run in the Supabase SQL editor. Three result tables: run each query on its own
-- (select the query, then Run selected) or run them one after the other.
--
-- A "suspicious" email = not from a known email provider (Gmail, Yahoo, Outlook, iCloud...).
-- Temp-mail sites use random new domains (vecroniyt.com, matzava.com...), so we look for
-- "unknown domain" rather than a blacklist.

-- ── 1. Every account with an unknown email domain, newest first ─────────────────────────────
with known(domain) as (
  values ('gmail.com'),('googlemail.com'),('yahoo.com'),('yahoo.fr'),('yahoo.co.uk'),('ymail.com'),('rocketmail.com'),
         ('hotmail.com'),('hotmail.fr'),('hotmail.co.uk'),('outlook.com'),('outlook.fr'),('live.com'),('live.fr'),('msn.com'),
         ('icloud.com'),('me.com'),('mac.com'),('aol.com'),('proton.me'),('protonmail.com'),('zoho.com'),('yandex.com'),('yandex.ru'),
         ('mail.ru'),('gmx.com'),('gmx.de'),('web.de'),('orange.fr'),('free.fr'),('laposte.net'),('sfr.fr'),('wanadoo.fr'),
         ('qq.com'),('163.com'),('rediffmail.com'),('privaterelay.appleid.com'),('myumrahconnect.com')
)
select
  u.email,
  u.raw_user_meta_data->>'full_name' as name,
  u.raw_user_meta_data->>'phone'     as phone,
  u.created_at,
  u.last_sign_in_at,
  coalesce(a.agency_name, a.business_name) as agency_joined,
  u.raw_user_meta_data->>'agent_code' as code_used,
  u.id                                as user_id
from auth.users u
left join public.agent_pilgrims ap on ap.user_id = u.id
left join public.agents a on a.id = ap.agent_id
where u.email is not null
  and split_part(lower(u.email), '@', 2) not in (select domain from known)
order by u.created_at desc;

-- ── 2. Which agency got them (how many suspicious "pilgrims" each agency has) ────────────────
with known(domain) as (
  values ('gmail.com'),('googlemail.com'),('yahoo.com'),('yahoo.fr'),('yahoo.co.uk'),('ymail.com'),('rocketmail.com'),
         ('hotmail.com'),('hotmail.fr'),('hotmail.co.uk'),('outlook.com'),('outlook.fr'),('live.com'),('live.fr'),('msn.com'),
         ('icloud.com'),('me.com'),('mac.com'),('aol.com'),('proton.me'),('protonmail.com'),('zoho.com'),('yandex.com'),('yandex.ru'),
         ('mail.ru'),('gmx.com'),('gmx.de'),('web.de'),('orange.fr'),('free.fr'),('laposte.net'),('sfr.fr'),('wanadoo.fr'),
         ('qq.com'),('163.com'),('rediffmail.com'),('privaterelay.appleid.com'),('myumrahconnect.com')
)
select
  coalesce(a.agency_name, a.business_name, '(no agency)') as agency,
  count(*) filter (where split_part(lower(u.email), '@', 2) not in (select domain from known)) as suspicious,
  count(*) as all_pilgrims
from auth.users u
left join public.agent_pilgrims ap on ap.user_id = u.id
left join public.agents a on a.id = ap.agent_id
group by 1
having count(*) filter (where split_part(lower(u.email), '@', 2) not in (select domain from known)) > 0
order by suspicious desc;

-- ── 3. Same phone number on several accounts ─────────────────────────────────────────────────
select
  regexp_replace(u.raw_user_meta_data->>'phone', '[^0-9]', '', 'g') as phone,
  count(*) as accounts,
  string_agg(u.email, ', ' order by u.created_at) as emails
from auth.users u
where coalesce(u.raw_user_meta_data->>'phone', '') <> ''
group by 1
having count(*) > 1
order by accounts desc;
