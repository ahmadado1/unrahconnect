// Agency plans (Listed / Featured) bought in the app through Apple / Google, via RevenueCat.
//
// How it fits together:
//  1. RevenueCat offering "agency" holds 4 packages (Listed / Featured x monthly / 3 months),
//     each with the Apple + Google product. The plan is read from the product id.
//  2. The agency taps a plan on app/agent/plans.tsx. Apple's / Google's payment sheet opens.
//  3. Right after paying we ask our Supabase function "revenuecat-webhook" to sync this account
//     (action "sync_agency"). It asks RevenueCat which agency plan is active and writes the plan and
//     "paid until" date onto the agency, so it shows in Find an Agent at once.
//     RevenueCat also calls the same function by itself on every renewal / cancel / expiry.
// Agency plans are NOT Premium: they use their own entitlements (agency_listed, agency_featured)
// and never unlock Premium or earn agent commission.
import Purchases, { type CustomerInfo, type PurchasesPackage } from "react-native-purchases"
import { setupPurchases } from "./purchases"
import { supabase } from "./supabase"

export const AGENCY_OFFERING = "agency"

/**
 * Are paid agency plans switched on? (Supabase app_settings key "agency_plans_open".)
 * Off (or missing) = founding offer: the first 100 agencies are free, the plans screen shows $0
 * and nothing can be bought. Switch on later with no app update:
 *   insert into app_settings (key, value) values ('agency_plans_open', 'true')
 *   on conflict (key) do update set value = 'true', updated_at = now();
 */
export async function agencyPlansOpen(): Promise<boolean> {
  try {
    const { data, error } = await supabase.from("app_settings").select("value").eq("key", "agency_plans_open").maybeSingle()
    if (error) return false
    return data?.value === true || data?.value === "true"
  } catch {
    return false
  }
}
export const AGENCY_ENTITLEMENTS = { featured: "agency_featured", listed: "agency_listed" } as const

export type AgencyTier = "featured" | "listed"
export type AgencyLength = "monthly" | "3months"

export type AgencyPlanOption = {
  tier: AgencyTier
  length: AgencyLength
  pkg: PurchasesPackage
  /** Price in the user's own currency, from the store, e.g. "$9.99" or "₦15,000.00" */
  price: string
  amount: number
  currency: string
}

/** Why the plans could not load (shown small on the plans screen, to find the problem). */
export let lastAgencyPlansProblem = ""

/** The 4 agency plans with the store's real local prices. [] if not available. */
export async function loadAgencyPlans(): Promise<AgencyPlanOption[]> {
  lastAgencyPlansProblem = ""
  if (!(await setupPurchases())) {
    lastAgencyPlansProblem = "store not available in this build"
    return []
  }
  try {
    const offerings = await Purchases.getOfferings()
    const offering = offerings.all?.[AGENCY_OFFERING]
    if (!offering) {
      lastAgencyPlansProblem = `no "${AGENCY_OFFERING}" offering in RevenueCat`
      return []
    }
    const plans: AgencyPlanOption[] = []
    for (const pkg of offering.availablePackages) {
      // Which plan is it? Read it from the store product id (agency_featured_3months on Apple,
      // agency_featured:3months on Google), not from the package name typed in RevenueCat.
      const p = pkg.product
      const id = `${p.identifier} ${pkg.identifier}`.toLowerCase()
      const tier: AgencyTier | null = id.includes("featured") ? "featured" : id.includes("listed") ? "listed" : null
      const length: AgencyLength | null = id.includes("3month") || id.includes("3 month") ? "3months" : id.includes("month") ? "monthly" : null
      if (!tier || !length) continue
      if (plans.some(x => x.tier === tier && x.length === length)) continue
      plans.push({ tier, length, pkg, price: p.priceString, amount: p.price, currency: p.currencyCode })
    }
    if (!plans.length) lastAgencyPlansProblem = `offering "${AGENCY_OFFERING}" has no agency packages`
    return plans
  } catch (e) {
    console.log("[AgencyPlans] offerings failed:", e)
    const err = e as { code?: string; message?: string }
    lastAgencyPlansProblem = [err.code, err.message].filter(Boolean).join(" · ").slice(0, 300)
    return []
  }
}

/** Which agency plan this store account has right now (from RevenueCat on the phone). */
export function agencyTierFrom(info: CustomerInfo): AgencyTier | null {
  if (info.entitlements.active[AGENCY_ENTITLEMENTS.featured]) return "featured"
  if (info.entitlements.active[AGENCY_ENTITLEMENTS.listed]) return "listed"
  return null
}

/** Ask the server to copy the store plan onto the agency now (instead of waiting for RevenueCat). */
export async function syncAgencyPlan(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke("revenuecat-webhook", { body: { action: "sync_agency" } })
    if (error) throw error
    return Boolean((data as { ok?: boolean } | null)?.ok)
  } catch (e) {
    console.log("[AgencyPlans] sync failed:", e)
    return false
  }
}

export type AgencyBuyResult = "ok" | "cancelled" | "error"

/** Open Apple's / Google's payment sheet for this agency plan, then sync the agency. */
export async function buyAgencyPlan(plan: AgencyPlanOption): Promise<AgencyBuyResult> {
  try {
    const { customerInfo } = await Purchases.purchasePackage(plan.pkg)
    if (!agencyTierFrom(customerInfo)) return "error"
    await syncAgencyPlan()
    return "ok"
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) return "cancelled"
    console.log("[AgencyPlans] purchase failed:", e)
    return "error"
  }
}

/** "Restore purchases" for agencies: finds an earlier agency plan on this Apple / Google account. */
export async function restoreAgencyPlan(): Promise<AgencyTier | null> {
  if (!(await setupPurchases())) return null
  try {
    const tier = agencyTierFrom(await Purchases.restorePurchases())
    if (tier) await syncAgencyPlan()
    return tier
  } catch (e) {
    console.log("[AgencyPlans] restore failed:", e)
    return null
  }
}

/** The agency plan active on this store account right now, or null. */
export async function currentAgencyTier(): Promise<AgencyTier | null> {
  if (!(await setupPurchases())) return null
  try {
    return agencyTierFrom(await Purchases.getCustomerInfo())
  } catch {
    return null
  }
}
