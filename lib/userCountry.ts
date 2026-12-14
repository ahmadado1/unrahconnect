// Which country is the user in (for "agencies from your country")?
// 1. The country they picked themselves on the agencies screen (saved on the phone)
// 2. Their phone number's country code (+234 → Nigeria)
// 3. Their nationality from profile setup (Indian → India)
// 4. The phone's region setting (only if it's a country we know)
import AsyncStorage from "@react-native-async-storage/async-storage"
import { COUNTRY_DIALS, NATIONALITIES } from "./countries"
import { getUserFast, supabase } from "./supabase"

export type UserCountry = { code: string; name: string; source: "picked" | "phone" | "nationality" | "device" }

const PICKED_KEY = "agency_country_v1"

/** Same country, whatever the spelling ("UAE" / "United Arab Emirates", "UK"…). */
export function sameCountry(a: string | null | undefined, b: string | null | undefined) {
  const norm = (s: string | null | undefined) => {
    const x = String(s ?? "").trim().toLowerCase().replace(/[.'’]/g, "")
    const alias: Record<string, string> = {
      uae: "united arab emirates", "u a e": "united arab emirates",
      uk: "united kingdom", "great britain": "united kingdom", england: "united kingdom",
      usa: "united states", us: "united states", "united states of america": "united states",
      "cote divoire": "ivory coast", "côte divoire": "ivory coast", ksa: "saudi arabia", saudi: "saudi arabia",
    }
    return alias[x] ?? x
  }
  return Boolean(norm(a)) && norm(a) === norm(b)
}

function byCode(code: string | null | undefined): Omit<UserCountry, "source"> | null {
  const c = COUNTRY_DIALS.find(x => x.code === String(code ?? "").toUpperCase())
  return c ? { code: c.code, name: c.name } : null
}

export async function pickCountry(code: string) {
  await AsyncStorage.setItem(PICKED_KEY, code).catch(() => {})
}

export async function guessUserCountry(): Promise<UserCountry | null> {
  try {
    const picked = byCode(await AsyncStorage.getItem(PICKED_KEY))
    if (picked) return { ...picked, source: "picked" }
  } catch {}
  try {
    const { data: { user } } = await getUserFast()
    const meta = user?.user_metadata ?? {}
    // Phone number: longest country code first (+2348… is Nigeria, not +2…).
    const phone = String(meta.phone ?? user?.phone ?? "").replace(/\s/g, "")
    const withPlus = phone.startsWith("+") ? phone : phone.startsWith("00") ? `+${phone.slice(2)}` : user?.phone ? `+${phone}` : ""
    if (withPlus.startsWith("+")) {
      const match = [...COUNTRY_DIALS].sort((a, b) => b.dial.length - a.dial.length).find(c => withPlus.startsWith(c.dial))
      if (match) return { code: match.code, name: match.name, source: "phone" }
    }
    // Nationality (the two lists are in the same order: Egyptian ↔ Egypt…).
    const nat = String(meta.nationality ?? "").trim()
    const i = NATIONALITIES.findIndex(n => n.id.toLowerCase() === nat.toLowerCase())
    if (i >= 0 && COUNTRY_DIALS[i]) return { code: COUNTRY_DIALS[i].code, name: COUNTRY_DIALS[i].name, source: "nationality" }
  } catch {}
  try {
    const region = (Intl.DateTimeFormat().resolvedOptions().locale || "").split(/[-_]/).pop()
    const dev = byCode(region)
    if (dev) return { ...dev, source: "device" }
  } catch {}
  return null
}

/** "Tell me when an agency from my country joins" (one row per user and country). */
export async function joinAgencyWaitlist(country: string) {
  const { data: { user } } = await getUserFast()
  if (!user) throw new Error("login")
  const { error } = await supabase.from("agency_waitlist").upsert({ user_id: user.id, country }, { onConflict: "user_id,country" })
  if (error) throw new Error(error.message)
}

export async function isOnAgencyWaitlist(country: string) {
  const { data: { user } } = await getUserFast()
  if (!user) return false
  const { data } = await supabase.from("agency_waitlist").select("country").eq("user_id", user.id).eq("country", country).maybeSingle()
  return Boolean(data)
}
