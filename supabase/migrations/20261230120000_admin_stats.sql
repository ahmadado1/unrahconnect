-- =============================================================================
-- Admin numbers for the in-app Admin dashboard (Me tab → Admin dashboard).
-- Named app_admin_stats so it never replaces the website's own admin_stats() (Reports page).
-- Only accounts with profiles.role = 'admin' can call it; everyone else gets an error.
-- Counts only, never names, emails or locations.
-- Run in Supabase SQL editor. Safe to run twice.
-- =============================================================================
create or replace function public.app_admin_stats()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result json;
begin
  if not public.is_admin() then
    raise exception 'admins only';
  end if;

  select json_build_object(
    -- Users
    'users_total',      (select count(*) from auth.users),
    'users_today',      (select count(*) from auth.users where created_at >= date_trunc('day', now())),
    'users_7d',         (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'users_30d',        (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'active_today',     (select count(distinct user_id) from account_active_days where day = current_date),
    'active_7d',        (select count(distinct user_id) from account_active_days where day > current_date - 7),
    'active_30d',       (select count(distinct user_id) from account_active_days where day > current_date - 30),
    'push_devices',     (select count(*) from push_tokens),
    'platforms',        (select coalesce(json_object_agg(p, n), '{}'::json) from (
                           select coalesce(platform, 'unknown') p, count(distinct user_id) n
                           from account_devices where last_seen >= now() - interval '30 days' group by 1) x),
    'signups_14d',      (select json_agg(n order by d) from (
                           select d::date d, (select count(*) from auth.users u where u.created_at::date = d::date) n
                           from generate_series(current_date - 13, current_date, interval '1 day') d) x),
    'top_countries',    (select coalesce(json_agg(json_build_object('country', c, 'n', n) order by n desc), '[]'::json) from (
                           select coalesce(nullif(raw_user_meta_data->>'nationality', ''), 'Not set') c, count(*) n
                           from auth.users group by 1 order by 2 desc limit 8) x),
    -- Premium
    'premium_active',   (select count(*) from user_premium where premium_until >= current_date or store_until >= now()),
    'premium_store',    (select count(*) from user_premium where store_until >= now()),
    'premium_web',      (select count(*) from user_premium where premium_until >= current_date and not coalesce(store_until >= now(), false)),
    -- Agencies
    'agencies_total',   (select count(*) from agents),
    'agencies_live',    (select count(*) from agents where verified and agent_effective_status(status, paid_until) = 'active'),
    'agencies_pending', (select count(*) from agents where status = 'pending'),
    'agencies_featured',(select count(*) from agents where plan = 'pro' and agent_effective_status(status, paid_until) = 'active'),
    'agencies_ready',   (select count(*) from agents where status = 'pending' and not verified
                           and coalesce(licence_number, '') <> '' and coalesce(licence_authority, '') <> ''
                           and coalesce(doc_business_reg, '') <> '' and coalesce(doc_licence, '') <> '' and coalesce(doc_owner_id, '') <> ''),
    'pilgrims_referred',(select count(*) from pilgrim_referrals),
    'commission_pending',(select coalesce(sum(commission), 0) from agent_commissions where status = 'earned'),
    -- Engagement
    'quiz_today',       (select count(*) from quiz_attempts where day = current_date),
    'quiz_7d',          (select count(*) from quiz_attempts where day > current_date - 7),
    'family_links',     (select count(*) from family_links),
    'family_sharing_now',(select count(*) from family_locations where sharing and updated_at >= now() - interval '30 minutes'),
    'family_sos_24h',   (select count(*) from family_locations where sos_at >= now() - interval '24 hours')
  ) into result;
  return result;
end;
$$;

revoke all on function public.app_admin_stats() from public, anon;
grant execute on function public.app_admin_stats() to authenticated;
