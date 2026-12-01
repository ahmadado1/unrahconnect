// Daily Quiz: writes new questions for a topic when it runs low.
// 1. AI (Sonnet) writes 12 new questions, avoiding the ones we already have.
// 2. A second, separate AI check reviews every question; only the ones it confirms are kept.
// 3. A fast model (Haiku) translates the kept ones into fr, ar, ur, tr, bn.
// At most one batch per topic every 6 hours, Premium users only. The app calls it in the background.
// Deploy: npx supabase functions deploy quiz-refill
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4"

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? ""
const WRITE_MODEL = Deno.env.get("QUIZ_MODEL") || "claude-sonnet-4-6"
const TRANSLATE_MODEL = Deno.env.get("QUIZ_TRANSLATE_MODEL") || "claude-haiku-4-5"
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const BATCH = 12
const COOLDOWN_HOURS = 6
const LANGS = ["fr", "ar", "ur", "tr", "bn"]

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const TOPICS: Record<string, string> = {
  quran: "the Quran: surahs and their names and meanings, number of ayahs, order, revelation, famous ayahs and their virtues, compilation of the Quran",
  prophets: "the prophets mentioned in the Quran and the Seerah (life of Prophet Muhammad ﷺ), his family and the major companions, and major events of early Islamic history",
  hajj: "Hajj and Umrah: ihram, miqat, tawaf, sa'i, Arafah, Muzdalifah, Mina, Jamarat, the holy sites of Makkah and Madinah and their history",
  fiqh: "everyday Islamic practice: wudu, the five prayers and their rak'ahs, fasting, zakah, dhikr and du'a, good manners and sunnah habits",
  friday: "Jumu'ah (Friday): its virtues, the Friday prayer and khutbah, Surah Al-Kahf, the hour of acceptance on Friday, and sunnahs of Friday",
}

type Q = { q: string; options: string[]; answer: number; explain: string; source: string }

async function claude(model: string, system: string, user: string, maxTokens: number): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  })
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${await res.text()}`)
  const data = await res.json()
  return (data.content ?? []).map((c: any) => c.text ?? "").join("")
}

/** First JSON array or object found in the model's answer. */
function parseJson(text: string): any {
  const start = text.search(/[\[{]/)
  const end = Math.max(text.lastIndexOf("]"), text.lastIndexOf("}"))
  if (start < 0 || end < start) throw new Error("no json")
  return JSON.parse(text.slice(start, end + 1))
}

function valid(q: any): q is Q {
  return (
    q && typeof q.q === "string" && q.q.length > 8 && q.q.length < 220 &&
    Array.isArray(q.options) && q.options.length === 4 && new Set(q.options.map((o: string) => String(o).trim().toLowerCase())).size === 4 &&
    Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3 &&
    typeof q.explain === "string" && q.explain.length > 10
  )
}

async function writeQuestions(topic: string, existing: string[]): Promise<Q[]> {
  const system =
    "You write multiple-choice questions for a Muslim quiz app used by pilgrims and families. " +
    "Accuracy is essential: only use facts that are well established and agreed upon by mainstream Sunni scholarship, " +
    "from the Quran or authentic hadith (Bukhari, Muslim and the Sunan) or well-known seerah. " +
    "Never use weak or disputed narrations, never touch matters where the madhhabs differ unless the question says so, " +
    "never ask about dates that differ between sources. Respectful tone; use ﷺ after the Prophet's name and (peace be upon him) for other prophets when natural. " +
    "Plain English for non-native speakers, questions under 120 characters, answers under 60 characters."
  const user =
    `Write ${BATCH} new questions about ${TOPICS[topic]}.\n` +
    "Mix easy and medium difficulty. Exactly 4 options each, one correct, the 3 wrong ones plausible but clearly wrong.\n" +
    "Put the correct option at a random position. 'explain' is 1–2 sentences that teach the fact. " +
    "'source' is a short reference (for example \"Quran 2:255\" or \"Sahih Muslim\"), or \"\" if general knowledge.\n" +
    "Do NOT repeat or rephrase any of these existing questions:\n" +
    existing.map(q => `- ${q}`).join("\n") +
    '\n\nAnswer with only a JSON array: [{"q":"...","options":["...","...","...","..."],"answer":0,"explain":"...","source":"..."}]'
  const out = parseJson(await claude(WRITE_MODEL, system, user, 6000))
  return (Array.isArray(out) ? out : []).filter(valid)
}

/** A separate review: keep a question only if the checker independently agrees with the answer and finds no problem. */
async function checkQuestions(qs: Q[]): Promise<Q[]> {
  if (!qs.length) return []
  const system =
    "You are a careful reviewer of an Islamic quiz, with the knowledge of a qualified Sunni teacher. " +
    "Be strict: reject anything uncertain, disputed between scholars, based on weak hadith, ambiguous (more than one option could be right), " +
    "or disrespectful. When in doubt, reject."
  const list = qs.map((q, i) => ({ i, q: q.q, options: q.options }))
  const user =
    "For each question, answer it yourself first (index of the correct option), then judge it.\n" +
    JSON.stringify(list) +
    '\n\nAnswer with only a JSON array: [{"i":0,"my_answer":2,"ok":true,"why":"short reason"}]'
  const out = parseJson(await claude(WRITE_MODEL, system, user, 3000))
  const verdict = new Map<number, any>((Array.isArray(out) ? out : []).map((v: any) => [Number(v.i), v]))
  return qs.filter((q, i) => {
    const v = verdict.get(i)
    return v && v.ok === true && Number(v.my_answer) === q.answer
  })
}

async function translate(qs: Q[]): Promise<Record<string, any>[]> {
  if (!qs.length) return []
  const system =
    "You translate Islamic quiz questions for a pilgrim app. Keep names of surahs, prophets and places in their usual form for each language " +
    "(Arabic script for ar and ur). Keep ﷺ. Keep the options in the same order. Natural, simple language."
  const user =
    `Translate each question (q, options, explain) into: ${LANGS.join(", ")}.\n` +
    JSON.stringify(qs.map(q => ({ q: q.q, options: q.options, explain: q.explain }))) +
    '\n\nAnswer with only a JSON array, one item per question in the same order: [{"fr":{"q":"","options":["","","",""],"explain":""},"ar":{...},"ur":{...},"tr":{...},"bn":{...}}]'
  try {
    const out = parseJson(await claude(TRANSLATE_MODEL, system, user, 12000))
    return qs.map((_, i) => {
      const item = Array.isArray(out) ? out[i] : null
      const clean: Record<string, any> = {}
      for (const l of LANGS) {
        const t = item?.[l]
        if (t && typeof t.q === "string" && Array.isArray(t.options) && t.options.length === 4) clean[l] = t
      }
      return clean
    })
  } catch (e) {
    console.error("translate failed", e)
    return qs.map(() => ({})) // English still works; translations can be added later
  }
}

async function refill(topic: string) {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const { data: refillRow } = await admin.from("quiz_refills").insert({ topic }).select("id").single()
  try {
    const { data: rows } = await admin.from("quiz_questions").select("q").eq("topic", topic).order("created_at", { ascending: false }).limit(400)
    const existing = (rows ?? []).map((r: any) => r.q as string)
    const written = await writeQuestions(topic, existing)
    const seen = new Set(existing.map(q => q.trim().toLowerCase()))
    const fresh = written.filter(q => !seen.has(q.q.trim().toLowerCase()))
    const kept = await checkQuestions(fresh)
    const translations = await translate(kept)
    const insert = kept.map((q, i) => ({
      topic,
      q: q.q.trim(),
      options: q.options.map(o => String(o).trim()),
      answer: q.answer,
      explain: q.explain.trim(),
      source: (q.source ?? "").trim(),
      translations: translations[i] ?? {},
      origin: "ai",
    }))
    let added = 0
    for (const row of insert) {
      const { error } = await admin.from("quiz_questions").insert(row)
      if (!error) added++
    }
    await admin.from("quiz_refills").update({ added, note: `written ${written.length}, checked ok ${kept.length}` }).eq("id", refillRow?.id)
  } catch (e) {
    console.error("refill failed", e)
    await admin.from("quiz_refills").update({ note: `error: ${String(e).slice(0, 300)}` }).eq("id", refillRow?.id)
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })
  try {
    if (!ANTHROPIC_API_KEY || !SERVICE_KEY) return json({ error: "not configured" }, 500)
    const { topic: asked } = await req.json().catch(() => ({}))
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

    // Who is asking: only Premium users (or admins / verified agencies) can trigger a refill.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "")
    const { data: userData } = await admin.auth.getUser(token)
    const uid = userData?.user?.id
    if (!uid) return json({ error: "login" }, 401)
    const { data: allowed } = await admin.rpc("quiz_allowed", { uid })
    if (!allowed) return json({ error: "premium" }, 403)

    // 'mixed' (weekend) tops up the weekday topic with the fewest questions.
    let topic = String(asked ?? "")
    if (topic === "mixed") {
      const counts = await Promise.all(
        ["quran", "prophets", "hajj", "fiqh"].map(async t => {
          const { count } = await admin.from("quiz_questions").select("id", { count: "exact", head: true }).eq("topic", t).eq("status", "live")
          return { t, n: count ?? 0 }
        }),
      )
      topic = counts.sort((a, b) => a.n - b.n)[0].t
    }
    if (!TOPICS[topic]) return json({ error: "topic" }, 400)

    // One batch per topic every 6 hours, however many users ask.
    const since = new Date(Date.now() - COOLDOWN_HOURS * 3600_000).toISOString()
    const { count: recent } = await admin.from("quiz_refills").select("id", { count: "exact", head: true }).eq("topic", topic).gte("started_at", since)
    if ((recent ?? 0) > 0) return json({ ok: true, skipped: "cooldown" })

    // Answer right away; the writing continues in the background.
    // @ts-ignore EdgeRuntime exists on Supabase
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(refill(topic))
    else await refill(topic)
    return json({ ok: true, started: topic })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
