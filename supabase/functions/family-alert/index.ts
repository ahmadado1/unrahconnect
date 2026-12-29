// Family finder alerts (phone notifications).
//   { kind: "sos" }               → the sharer pressed SOS: tell everyone who can find them.
//   { kind: "find", linkId }      → the watcher pressed "Ask for location now": tell the sharer
//                                   to open the app so their phone sends a fresh location.
// Deploy: npx supabase functions deploy family-alert
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

// Short texts in the receiver's app language.
const TEXT: Record<string, { sosT: string; sosB: string; findT: string; findB: string }> = {
  en: { sosT: "🆘 {name} needs help", sosB: "Tap to see where they are now.", findT: "{name} is looking for you", findB: "Open UmrahConnect so they can see where you are." },
  fr: { sosT: "🆘 {name} a besoin d'aide", sosB: "Touchez pour voir où il/elle se trouve.", findT: "{name} vous cherche", findB: "Ouvrez UmrahConnect pour qu'il/elle voie où vous êtes." },
  ar: { sosT: "🆘 {name} يحتاج إلى مساعدة", sosB: "اضغط لترى مكانه الآن.", findT: "{name} يبحث عنك", findB: "افتح UmrahConnect ليرى مكانك." },
  ur: { sosT: "🆘 {name} کو مدد چاہیے", sosB: "ان کی موجودہ جگہ دیکھنے کے لیے ٹیپ کریں۔", findT: "{name} آپ کو ڈھونڈ رہے ہیں", findB: "UmrahConnect کھولیں تاکہ وہ دیکھ سکیں آپ کہاں ہیں۔" },
  tr: { sosT: "🆘 {name} yardım istiyor", sosB: "Şu an nerede olduğunu görmek için dokun.", findT: "{name} seni arıyor", findB: "Nerede olduğunu görebilmesi için UmrahConnect'i aç." },
  bn: { sosT: "🆘 {name} সাহায্য চাইছেন", sosB: "এখন কোথায় আছেন দেখতে ট্যাপ করুন।", findT: "{name} আপনাকে খুঁজছেন", findB: "UmrahConnect খুলুন যাতে তিনি দেখতে পান আপনি কোথায়।" },
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors })
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "")
    const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
    const { data: who } = await db.auth.getUser(jwt)
    const me = who?.user
    if (!me) return json({ error: "Not signed in" }, 401)
    const myName = String(me.user_metadata?.full_name || me.user_metadata?.name || "").trim() || "Family"

    const { kind, linkId } = await req.json().catch(() => ({}))
    let targets: string[] = []
    let screen = "family"
    let isSos = false

    if (kind === "sos") {
      const { data: links } = await db.from("family_links").select("watcher_id").eq("sharer_id", me.id)
      targets = (links ?? []).map((l: { watcher_id: string }) => l.watcher_id)
      isSos = true
    } else if (kind === "find") {
      const { data: link } = await db.from("family_links").select("id, watcher_id, sharer_id, last_ping_at").eq("id", linkId).maybeSingle()
      if (!link || link.watcher_id !== me.id) return json({ error: "Not your family link" }, 403)
      const { data: premium } = await db.rpc("family_is_premium", { uid: me.id })
      if (!premium) return json({ error: "premium required" }, 403)
      // At most once a minute
      if (link.last_ping_at && Date.now() - new Date(link.last_ping_at).getTime() < 60_000) return json({ ok: true, sent: 0, wait: true })
      await db.from("family_links").update({ last_ping_at: new Date().toISOString() }).eq("id", link.id)
      targets = [link.sharer_id]
      screen = "family-share"
    } else {
      return json({ error: "unknown kind" }, 400)
    }
    if (!targets.length) return json({ ok: true, sent: 0 })

    const { data: tokens } = await db.from("push_tokens").select("token, language").in("user_id", targets)
    const msgs = (tokens ?? []).map((t: { token: string; language: string | null }) => {
      const tx = TEXT[(t.language || "en").slice(0, 2)] ?? TEXT.en
      return {
        to: t.token,
        title: (isSos ? tx.sosT : tx.findT).replace("{name}", myName),
        body: isSos ? tx.sosB : tx.findB,
        sound: "default",
        priority: "high",
        channelId: "family-alerts",
        data: { screen, userId: me.id },
      }
    })
    let sent = 0
    for (let i = 0; i < msgs.length; i += 100) {
      const batch = msgs.slice(i, i + 100)
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(batch),
      })
      const out = await res.json().catch(() => null)
      // deno-lint-ignore no-explicit-any
      const results: any[] = out?.data ?? []
      const dead = results.map((r, k) => (r?.details?.error === "DeviceNotRegistered" ? batch[k].to : null)).filter(Boolean)
      if (dead.length) await db.from("push_tokens").delete().in("token", dead)
      sent += results.filter((r) => r?.status === "ok").length
    }
    return json({ ok: true, sent })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
