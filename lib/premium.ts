// Premium in the app.
// Two ways to have Premium, the LATER date wins:
//  - Website payment (OPay, MyNita, PayPal): "premium_until" in Supabase (user_premium).
//  - In-app purchase (App Store / Google Play, via RevenueCat): "store_until" in Supabase,
//    plus the answer RevenueCat gives the phone right after buying (lib/purchases.ts).
// The app never shows website prices or payment links (App Store / Play rules).
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useCallback, useEffect, useState } from "react"
import { AppState } from "react-native"
import { onStorePremiumChange, readStorePremiumUntil, refreshStorePremium } from "./purchases"
import { getSessionOrOffline, supabase } from "./supabase"

const CACHE_KEY = "premium_until"
/** Website-only Premium date (OPay, MyNita, PayPal). Store dates are kept apart because they renew by themselves. */
const WEB_ONLY_KEY = "premium_web_until_v1"
/**
 * Agency accounts don't see Premium at all (no offers, no prices, no "Premium" menu).
 *   "verified": a verified agency (or an UmrahConnect admin) → every feature is simply included.
 *   "pending":  an agency still applying → features unlock once verified (no Premium offers meanwhile).
 */
const AGENCY_KEY = "agency_access_v1"
export type AgencyAccess = "verified" | "pending" | null

// Last known value, for code that can't wait (the "Premium feature" pop-up).
let agencyNow: AgencyAccess = null
export function agencyAccessNow(): AgencyAccess {
  return agencyNow
}

export type PremiumState = {
  isPremium: boolean
  /** "YYYY-MM-DD" or null */
  until: string | null
  /**
   * true when Premium comes from the App Store / Google Play. Those subscriptions renew by
   * themselves, so the app must not say "your Premium ends" (Apple / Google remind people).
   */
  autoRenew: boolean
  /** Agency account: Premium is never offered (see AGENCY_KEY). */
  agency: AgencyAccess
}

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** "YYYY-MM-DD" a number of days ago. */
function daysAgoKey(days: number) {
  const d = new Date(Date.now() - days * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/**
 * Offline grace: an App Store / Google Play subscription renews by itself, but the phone can only
 * learn about the renewal online. So when we can't check, a store subscription stays Premium for
 * up to 7 days after its last known end date instead of dropping to free in the middle of a trip.
 */
const OFFLINE_GRACE_DAYS = 7

// Last answer, shared by every screen, so a screen never flashes "free" while it loads.
let lastState: PremiumState | null = null

function stateFrom(until: string | null, webOnly: string | null = null, agency: AgencyAccess = null, offline = false): PremiumState {
  const day = until ? until.slice(0, 10) : null
  const web = webOnly ? webOnly.slice(0, 10) : null
  // Verified agencies and admins: everything included, no dates, nothing "ends".
  if (agency === "verified") return { isPremium: true, until: null, autoRenew: true, agency }
  // The winning date is not the website date, so it is a store subscription.
  const autoRenew = Boolean(day && (!web || day > web))
  const graceOk = offline && autoRenew && Boolean(day && day >= daysAgoKey(OFFLINE_GRACE_DAYS))
  const state = {
    agency,
    isPremium: Boolean(day && (day >= todayKey() || graceOk)),
    until: day,
    autoRenew,
  }
  lastState = state
  return state
}

/** The later of two dates ("YYYY-MM-DD..." or null). */
function later(a: string | null, b: string | null) {
  const x = a ? a.slice(0, 10) : null
  const y = b ? b.slice(0, 10) : null
  if (!x) return y
  if (!y) return x
  return x > y ? x : y
}

/** Last known answer, saved on the phone (works offline and in notification code). */
export async function readCachedPremium(offline = false): Promise<PremiumState> {
  try {
    const [web, store, webOnly, agencyRaw] = await Promise.all([
      AsyncStorage.getItem(CACHE_KEY),
      readStorePremiumUntil(),
      AsyncStorage.getItem(WEB_ONLY_KEY),
      AsyncStorage.getItem(AGENCY_KEY),
    ])
    const agency: AgencyAccess = agencyRaw === "verified" || agencyRaw === "pending" ? agencyRaw : null
    agencyNow = agency
    return stateFrom(later(web, store), webOnly, agency, offline)
  } catch {
    // Can't read the phone's storage: keep whatever we knew, never drop to free.
    return lastState ?? stateFrom(null)
  }
}

/** Ask Supabase, then save the answer. If offline, falls back to the saved answer. */
export async function refreshPremium(): Promise<PremiumState> {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    if (!session) {
      // Offline with an expired token: still logged in, keep the Premium we already know about.
      if (sessionError || (await getSessionOrOffline())) return readCachedPremium(true)
      await AsyncStorage.multiRemove([CACHE_KEY, WEB_ONLY_KEY, AGENCY_KEY]).catch(() => {})
      agencyNow = null
      return stateFrom(null)
    }
    const agency = await refreshAgencyAccess(session.user.id, session.user.user_metadata?.user_type === "agent")
    const before = (await readCachedPremium()).isPremium
    const [{ data, error }, storeLocal] = await Promise.all([
      supabase.from("user_premium").select("premium_until, store_until").eq("user_id", session.user.id).maybeSingle(),
      refreshStorePremium(),
    ])
    if (error) throw error
    // Website Premium, plus store Premium the server knows about (bought on another phone).
    const web = later((data?.premium_until as string | null) ?? null, (data?.store_until as string | null) ?? null)
    if (web) await AsyncStorage.setItem(CACHE_KEY, web)
    else await AsyncStorage.removeItem(CACHE_KEY)
    const webOnly = (data?.premium_until as string | null) ?? null
    if (webOnly) await AsyncStorage.setItem(WEB_ONLY_KEY, webOnly)
    else await AsyncStorage.removeItem(WEB_ONLY_KEY)
    const until = later(web, storeLocal)
    // Premium just started or ended: switch Mulk / Kahf reminders between simple and guided.
    if (before !== stateFrom(until, null, agency).isPremium) {
      const { scheduleAlKahfReminder, scheduleAlMulkReminder, scheduleSalawatReminder } = await import("./notifications")
      void scheduleAlMulkReminder().catch(() => {})
      void scheduleSalawatReminder().catch(() => {})
      void scheduleAlKahfReminder().catch(() => {})
      void import("./notifications").then(m => m.scheduleQuizReminders()).catch(() => {})
    }
    return stateFrom(until, webOnly, agency)
  } catch (e) {
    console.log("[Premium] refresh failed, using saved value:", e)
    return readCachedPremium(true)
  }
}

/**
 * Is this an agency account (or admin), and is it verified?
 * Server-side facts only: profiles.role (set by the team) and the agency's "verified" flag,
 * so nobody gets features just by tapping "Travel agent" at sign-up.
 */
async function refreshAgencyAccess(userId: string, saysAgent: boolean): Promise<AgencyAccess> {
  try {
    const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle()
    // Offline (the request failed): keep the saved answer instead of treating it as "no agency".
    if (profileError) throw profileError
    const role = (profile as { role?: string } | null)?.role
    let access: AgencyAccess = null
    if (role === "admin") access = "verified"
    else if (saysAgent || role === "agent") {
      const { data: agency, error: agencyError } = await supabase.from("own_agents").select("verified").eq("owner_user_id", userId).maybeSingle()
      if (agencyError) throw agencyError
      access = (agency as { verified?: boolean } | null)?.verified ? "verified" : "pending"
    }
    if (access) await AsyncStorage.setItem(AGENCY_KEY, access)
    else await AsyncStorage.removeItem(AGENCY_KEY)
    agencyNow = access
    return access
  } catch {
    const saved = await AsyncStorage.getItem(AGENCY_KEY).catch(() => null)
    agencyNow = saved === "verified" || saved === "pending" ? saved : null
    return agencyNow
  }
}

/** For non-React code (notifications): is this user Premium right now? */
export async function isPremiumNow() {
  return (await readCachedPremium()).isPremium
}

/** React hook: { isPremium, until, refresh }. Re-checks when the app comes back to the front. */
export function usePremium() {
  // Start from the last known answer (not "free"), so Premium screens don't flicker or lock.
  const [state, setState] = useState<PremiumState>(lastState ?? { isPremium: false, until: null, autoRenew: false, agency: agencyNow })

  const refresh = useCallback(async () => {
    const next = await refreshPremium()
    setState(next)
    return next
  }, [])

  useEffect(() => {
    let active = true
    readCachedPremium().then(saved => {
      if (active) setState(saved)
    })
    void refresh()
    const sub = AppState.addEventListener("change", s => {
      if (s === "active") void refresh()
    })
    // Just bought / restored in the app: show Premium at once.
    const off = onStorePremiumChange(() => {
      void readCachedPremium().then(next => active && setState(next))
    })
    return () => {
      active = false
      sub.remove()
      off()
    }
  }, [refresh])

  return { ...state, refresh }
}
