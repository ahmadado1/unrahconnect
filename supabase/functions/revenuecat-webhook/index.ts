// Supabase Edge Function: RevenueCat tells us about in-app purchases here
// (new purchase, renewal, cancellation, refund, expiry, restore on another account...).
//
// For every event we ask RevenueCat for the user's CURRENT Premium date and save it in
// user_premium.store_until. Asking again (instead of trusting each event) keeps it right even
// when events arrive late or out of order. Website Premium (premium_until) is never touched.
//
// Agency plans (Listed / Featured) bought in the app use their own entitlements (agency_listed,
// agency_featured). For those we copy the plan and "paid until" date onto the agency instead.
// The app also calls this function right after an agency pays ({ action: "sync_agency" } with the
// user's login), so the agency is listed at once instead of waiting for RevenueCat.
//
// Secrets (Supabase Dashboard > Edge Functions > Secrets):
//   REVENUECAT_WEBHOOK_AUTH  any long random text; the same text goes in RevenueCat > Integrations > Webhooks > Authorization header
//   REVENUECAT_SECRET_KEY    RevenueCat > API keys > Secret key (starts with sk_). Never put it in the app.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4"
import { sendPremiumWelcome } from "./welcomeEmail.ts"

// Entitlement names that mean Premium (the RevenueCat project uses "umrahconnect_premium").
const ENTITLEMENTS = ["premium", "umrahconnect_premium"]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

/** Everything RevenueCat knows about one app user (entitlements, subscriptions). */
// deno-lint-ignore no-explicit-any
async function subscriberFromRevenueCat(appUserId: string, secret: string): Promise<any> {
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
  })
  if (!res.ok) throw new Error(`revenuecat ${res.status}`)
  return await res.json()
}

/** Current Premium of one app user, from RevenueCat. null = no Premium. */
// deno-lint-ignore no-explicit-any
function premiumFrom(json: any) {
  const now = Date.now()
  // The active one (no end date, or an end date in the future).
  const ent = ENTITLEMENTS.map(id => json?.subscriber?.entitlements?.[id])
    .find(e => e && (!e.expires_date || Date.parse(e.expires_date) > now))
  if (!ent) return null
  const product = String(ent.product_identifier ?? "")
  const sub = json?.subscriber?.subscriptions?.[product] ?? {}
  return {
    // null expires_date = lifetime
    until: ent.expires_date ? String(ent.expires_date) : "2099-12-31T00:00:00Z",
    product,
    store: String(sub.store ?? ""),
  }
}

// ---------------------------------------------------------------------------
// Agency plans bought in the app (Listed / Featured, monthly or 3 months).
// Copies the plan and the store's "paid until" date onto the agency this user owns.
//  * Featured -> plan "pro", Listed -> plan "basic" (the names the database uses).
//  * paid_until only moves forward (a longer website payment is never cut short).
//  * An expired agency becomes active again. Pending (not approved yet) and suspended agencies
//    are left alone: paying never skips our review.
// ---------------------------------------------------------------------------
const AGENCY_ENTITLEMENTS = { featured: "agency_featured", listed: "agency_listed" }

/** True when this event is about an agency product (agency_listed_monthly, agency_featured:3months ...). */
// deno-lint-ignore no-explicit-any
function isAgencyEvent(event: any) {
  return [event.product_id, event.new_product_id].some(v => String(v ?? "").startsWith("agency_"))
}

// deno-lint-ignore no-explicit-any
async function syncAgency(supabase: any, userId: string, json: any) {
  const now = Date.now()
  // deno-lint-ignore no-explicit-any
  const active = (id: string): any => {
    const e = json?.subscriber?.entitlements?.[id]
    return e && (!e.expires_date || Date.parse(e.expires_date) > now) ? e : null
  }
  const featured = active(AGENCY_ENTITLEMENTS.featured)
  const ent = featured ?? active(AGENCY_ENTITLEMENTS.listed)
  if (!ent) return { plan: null, updated: 0 }
  const tier = featured ? "featured" : "listed"
  const until = (ent.expires_date ? String(ent.expires_date) : "2099-12-31").slice(0, 10)

  const { data: agents, error } = await supabase
    .from("agents")
    .select("id, status, paid_until")
    .or(`owner_user_id.eq.${userId},user_id.eq.${userId}`)
  if (error) throw new Error(error.message)

  let updated = 0
  for (const a of agents ?? []) {
    const status = String(a.status ?? "").toLowerCase()
    if (status === "pending" || status === "suspended") continue
    const current = a.paid_until ? String(a.paid_until).slice(0, 10) : ""
    const patch: Record<string, string> = {
      plan: tier === "featured" ? "pro" : "basic",
      paid_until: current > until ? current : until,
    }
    if (status === "expired") patch.status = "active"
    const { error: upErr } = await supabase.from("agents").update(patch).eq("id", a.id)
    if (upErr) console.error("agency sync error:", upErr.message)
    else updated++
  }
  return { plan: tier, updated }
}

// ---------------------------------------------------------------------------
// Agent commission (10% of what we receive) for Premium paid in the App Store / Google Play.
// The database function decides if the pilgrim was brought by an agent and if it still counts
// (paid after joining, within 12 months). Refunds cancel the commission.
// Sandbox (test) purchases are ignored unless COMMISSION_INCLUDE_SANDBOX=true is set.
// ---------------------------------------------------------------------------
const PAID_EVENTS = ["INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE", "PRODUCT_CHANGE"]

// deno-lint-ignore no-explicit-any
async function handleCommission(supabase: any, event: any) {
  const type = String(event.type ?? "")
  const source = event.store === "APP_STORE" ? "apple" : event.store === "PLAY_STORE" ? "google" : String(event.store ?? "store").toLowerCase()
  const ref = String(event.transaction_id ?? event.id ?? "")
  if (!ref) return
  if (event.environment === "SANDBOX" && Deno.env.get("COMMISSION_INCLUDE_SANDBOX") !== "true") return

  // Refund: Apple/Google gave the money back, so the agent gets nothing for it.
  if (type === "CANCELLATION" && event.cancel_reason === "CUSTOMER_SUPPORT") {
    await supabase.rpc("reverse_agent_commission", { p_source: source, p_ref: ref })
    return
  }

  if (!PAID_EVENTS.includes(type) || event.period_type === "TRIAL") return
  // Agency plans are paid by agencies themselves: no commission on them.
  if (isAgencyEvent(event)) return
  const userId = typeof event.app_user_id === "string" && UUID.test(event.app_user_id) ? event.app_user_id : null
  const gross = Number(event.price ?? 0) // USD
  if (!userId || !(gross > 0)) return
  // What we keep after Apple/Google's cut (and tax). RevenueCat sends it as a fraction, e.g. 0.85.
  const takehome = Number(event.takehome_percentage)
  const net = gross * (takehome > 0 && takehome <= 1 ? takehome : 0.85)
  const plan = /year|annual/i.test(String(event.product_id ?? "")) ? "yearly" : "monthly"
  const paidAt = event.purchased_at_ms ? new Date(Number(event.purchased_at_ms)).toISOString() : new Date().toISOString()

  const { error } = await supabase.rpc("record_agent_commission", {
    p_user: userId,
    p_source: source,
    p_ref: ref,
    p_plan: plan,
    p_gross: Math.round(gross * 100) / 100,
    p_net: Math.round(net * 100) / 100,
    p_currency: "USD",
    p_paid_at: paidAt,
  })
  if (error) console.error("commission error:", error.message)
}

serve(async req => {
  if (req.method !== "POST") return reply({ error: "method" }, 405)
  const auth = Deno.env.get("REVENUECAT_WEBHOOK_AUTH")
  const header = req.headers.get("Authorization") ?? ""
  const secret = Deno.env.get("REVENUECAT_SECRET_KEY")
  if (!secret) return reply({ error: "not_configured" }, 503)

  // ─── The app asks: "I just paid for an agency plan, update my agency now" ───
  // Sent with the user's own login, so a user can only ever sync their own account.
  if (!auth || header !== auth) {
    if (!header.startsWith("Bearer ")) return reply({ error: "unauthorized" }, 401)
    try {
      const body = await req.json().catch(() => ({}))
      if (body?.action !== "sync_agency") return reply({ error: "unauthorized" }, 401)
      const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
      const { data: who } = await supabase.auth.getUser(header.slice(7))
      const userId = who?.user?.id
      if (!userId) return reply({ error: "unauthorized" }, 401)
      const result = await syncAgency(supabase, userId, await subscriberFromRevenueCat(userId, secret))
      return reply({ ok: true, ...result })
    } catch (e) {
      console.error("sync_agency error:", e)
      return reply({ error: "failed" }, 500)
    }
  }

  try {
    const body = await req.json()
    const event = body?.event ?? {}
    if (event.type === "TEST") return reply({ ok: true, test: true })

    // Every account this event is about (a transfer moves Premium from one account to another).
    const ids = new Set<string>()
    for (const v of [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? []), ...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]) {
      if (typeof v === "string" && UUID.test(v)) ids.add(v)
    }
    if (!ids.size) return reply({ ok: true, skipped: "no account id" })

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
    for (const userId of ids) {
      const json = await subscriberFromRevenueCat(userId, secret)
      const info = premiumFrom(json)
      const store = info?.store === "app_store" ? "apple" : info?.store === "play_store" ? "google" : info?.store || null
      const plan = info ? (/year|annual/i.test(info.product) ? "yearly" : "monthly") : null
      // Keep the website columns as they are; only the store_* columns change here.
      const { data: existing } = await supabase
        .from("user_premium")
        .select("user_id, store_until, store_welcome_sent")
        .eq("user_id", userId)
        .maybeSingle()
      const row = {
        store_until: info?.until ?? null,
        store_product: info?.product ?? null,
        store_name: store,
        store_event: String(event.type ?? ""),
        updated_at: new Date().toISOString(),
      }
      if (existing) {
        await supabase.from("user_premium").update(row).eq("user_id", userId)
      } else if (info) {
        await supabase.from("user_premium").insert({ user_id: userId, plan, source: store ?? "store", ...row })
      }

      // First store subscription on this account: send the "Welcome to Premium" email once.
      // (If the column store_welcome_sent does not exist yet, existing?.store_welcome_sent is undefined
      // and we still send; run the SQL in premium-store.sql to remember it.)
      const startedNow = info && new Date(info.until).getTime() > Date.now()
      if (startedNow && !existing?.store_welcome_sent && event.type !== "EXPIRATION") {
        const { data: u } = await supabase.auth.admin.getUserById(userId)
        const user = u?.user
        const meta = (user?.user_metadata ?? {}) as Record<string, unknown>
        const name = String(meta.full_name ?? meta.name ?? "").split(" ")[0]
        if (user?.email && (await sendPremiumWelcome(user.email, name, meta.language))) {
          await supabase.from("user_premium").update({ store_welcome_sent: new Date().toISOString() }).eq("user_id", userId)
        }
      }

      // Agency plan bought / renewed / changed in the app: update the agency too.
      if (isAgencyEvent(event)) {
        try {
          await syncAgency(supabase, userId, json)
        } catch (e) {
          console.error("agency sync failed:", e)
        }
      }
    }
    // Agent commission (never blocks the Premium update above).
    try {
      await handleCommission(supabase, event)
    } catch (e) {
      console.error("commission failed:", e)
    }

    return reply({ ok: true })
  } catch (e) {
    console.error("revenuecat-webhook error:", e)
    // 500 makes RevenueCat try again later.
    return reply({ error: "failed" }, 500)
  }
})
