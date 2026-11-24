-- Agency profile shows everything the agency filled in (only WhatsApp waits until a pilgrim
-- connects, and that is decided in the app). Adds office address and licence details to the
-- two public views, and a column for the "please write your About" email.
-- Run in Supabase SQL editor. Safe to run twice.

alter table public.agents add column if not exists office_address text;
alter table public.agents add column if not exists licence_number text;
alter table public.agents add column if not exists licence_authority text;
alter table public.agents add column if not exists bio_nudged_at timestamptz;

create or replace view public.agent_lookup
with (security_invoker = true) as
select
  a.id,
  coalesce(a.business_name, a.agency_name) as business_name,
  a.logo_url,
  coalesce(a.license_number, a.licence_number) as license_number,
  a.country,
  a.cities,
  a.phone,
  a.whatsapp,
  a.email,
  a.website,
  coalesce(nullif(trim(a.description), ''), a.bio) as description,
  coalesce(a.agent_code, a.referral_code) as agent_code,
  case when a.plan = 'pro' then 'featured' else 'listed' end as plan,
  a.verified,
  a.created_at,
  a.owner_name,
  a.nationality,
  a.years_experience,
  a.pilgrims_managed,
  a.hidden,
  a.office_address,
  a.licence_authority,
  a.licence_number
from public.agents a
where public.agent_effective_status(a.status, a.paid_until) = 'active';

grant select on public.agent_lookup to anon, authenticated;

create or replace view public.active_agents
with (security_invoker = true) as
select
  a.id,
  coalesce(a.business_name, a.agency_name) as business_name,
  a.logo_url,
  coalesce(a.license_number, a.licence_number) as license_number,
  a.country,
  a.cities,
  a.phone,
  a.whatsapp,
  a.email,
  a.website,
  coalesce(nullif(trim(a.description), ''), a.bio) as description,
  coalesce(a.agent_code, a.referral_code) as agent_code,
  case when a.plan = 'pro' then 'featured' else 'listed' end as plan,
  a.verified,
  a.created_at,
  a.owner_name,
  a.nationality,
  a.years_experience,
  a.pilgrims_managed,
  a.hidden,
  a.office_address,
  a.licence_authority,
  a.licence_number
from public.agents a
where public.agent_effective_status(a.status, a.paid_until) = 'active'
  and not coalesce(a.hidden, false);

grant select on public.active_agents to anon, authenticated;

-- Quick check: verified agencies still without a description
select coalesce(business_name, agency_name) as agency, verified,
       coalesce(nullif(trim(description), ''), bio) is null as no_about
from public.agents
where verified
order by no_about desc, created_at;
