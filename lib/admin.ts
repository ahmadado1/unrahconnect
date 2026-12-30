// Admin numbers (only for admin accounts: profiles.role = 'admin').
import { supabase } from "./supabase"

export type AdminStats = {
  users_total: number
  users_today: number
  users_7d: number
  users_30d: number
  active_today: number
  active_7d: number
  active_30d: number
  push_devices: number
  platforms: Record<string, number>
  signups_14d: number[]
  top_countries: { country: string; n: number }[]
  premium_active: number
  premium_store: number
  premium_web: number
  agencies_total: number
  agencies_live: number
  agencies_pending: number
  agencies_featured: number
  agencies_ready: number
  pilgrims_referred: number
  commission_pending: number
  quiz_today: number
  quiz_7d: number
  family_links: number
  family_sharing_now: number
  family_sos_24h: number
}

/** True when the logged-in account is an admin. */
export async function amIAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin")
  return !error && data === true
}

export async function loadAdminStats(): Promise<AdminStats | null> {
  const { data, error } = await supabase.rpc("app_admin_stats")
  if (error) {
    console.log("app_admin_stats error:", error.message)
    return null
  }
  return data as AdminStats
}
