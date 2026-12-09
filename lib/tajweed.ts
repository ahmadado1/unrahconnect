// Tajweed colours for verse-by-verse mode.
// Text: Quran Foundation (quran.com) "Uthmani Tajweed" — the Uthmani text with every Tajweed
// rule marked, e.g. <tajweed class=ghunnah>نّ</tajweed>. Downloaded once per surah, then kept on
// the phone (works offline afterwards).
import * as FileSystem from "expo-file-system/legacy"
import { useEffect, useState } from "react"
import { fetchWithTimeout } from "./fetchWithTimeout"

export type TajweedRule =
  | "ham_wasl" | "laam_shamsiyah" | "slnt"
  | "madda_normal" | "madda_permissible" | "madda_obligatory" | "madda_necessary"
  | "ghunnah" | "ikhafa" | "ikhafa_shafawi"
  | "idgham_ghunnah" | "idgham_wo_ghunnah" | "idgham_shafawi" | "idgham_mutajanisayn" | "idgham_mutaqaribayn"
  | "iqlab" | "qalaqah"

export type TajweedSegment = { text: string; rule?: TajweedRule }

/** Colours (the usual Tajweed Mushaf colours), with lighter blues for the Night theme. */
const LIGHT: Record<TajweedRule, string> = {
  ham_wasl: "#AAAAAA", laam_shamsiyah: "#AAAAAA", slnt: "#AAAAAA",
  madda_normal: "#537FFF", madda_permissible: "#4050FF", madda_obligatory: "#2144C1", madda_necessary: "#000EBC",
  ghunnah: "#FF7E1E", ikhafa: "#9400A8", ikhafa_shafawi: "#D500B7",
  idgham_ghunnah: "#169777", idgham_wo_ghunnah: "#169200", idgham_shafawi: "#58B800",
  idgham_mutajanisayn: "#A1A1A1", idgham_mutaqaribayn: "#A1A1A1",
  iqlab: "#26BFFD", qalaqah: "#DD0008",
}
const DARK: Partial<Record<TajweedRule, string>> = {
  ham_wasl: "#8A8A8A", laam_shamsiyah: "#8A8A8A", slnt: "#8A8A8A",
  madda_normal: "#7FA2FF", madda_permissible: "#8C96FF", madda_obligatory: "#6F8EFF", madda_necessary: "#A3AAFF",
  ikhafa: "#D27BE0", idgham_wo_ghunnah: "#4CC35A", qalaqah: "#FF5A5F",
}

export function tajweedColor(rule: TajweedRule, dark: boolean) {
  return (dark && DARK[rule]) || LIGHT[rule]
}

/** The legend: simple groups people learn first (each group lists the rules it covers). */
export const TAJWEED_LEGEND: { key: string; rules: TajweedRule[]; sample: TajweedRule }[] = [
  { key: "madd", rules: ["madda_normal", "madda_permissible", "madda_obligatory", "madda_necessary"], sample: "madda_obligatory" },
  { key: "ghunnah", rules: ["ghunnah"], sample: "ghunnah" },
  { key: "ikhfa", rules: ["ikhafa", "ikhafa_shafawi"], sample: "ikhafa" },
  { key: "idgham", rules: ["idgham_ghunnah", "idgham_wo_ghunnah", "idgham_shafawi"], sample: "idgham_ghunnah" },
  { key: "iqlab", rules: ["iqlab"], sample: "iqlab" },
  { key: "qalqalah", rules: ["qalaqah"], sample: "qalaqah" },
  { key: "silent", rules: ["ham_wasl", "laam_shamsiyah", "slnt", "idgham_mutajanisayn", "idgham_mutaqaribayn"], sample: "slnt" },
]

const KNOWN = new Set(Object.keys(LIGHT))

/** "<tajweed class=ghunnah>نّ</tajweed>" → [{ text, rule }]; the ayah-number span is dropped. */
export function parseTajweed(html: string): TajweedSegment[] {
  const out: TajweedSegment[] = []
  const re = /<tajweed\s+class=["']?([a-z_]+)["']?\s*>([\s\S]*?)<\/tajweed>|<span\s+class=["']?end["']?\s*>[\s\S]*?<\/span>|<[^>]+>|([^<]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (m[1] !== undefined) {
      const rule = KNOWN.has(m[1]) ? (m[1] as TajweedRule) : undefined
      if (m[2]) out.push({ text: m[2], rule })
    } else if (m[3]) {
      out.push({ text: m[3] })
    }
  }
  // Merge neighbours with the same colour, and trim the space left by the removed ayah number.
  const merged: TajweedSegment[] = []
  for (const seg of out) {
    const last = merged[merged.length - 1]
    if (last && last.rule === seg.rule) last.text += seg.text
    else merged.push({ ...seg })
  }
  if (merged.length) merged[merged.length - 1].text = merged[merged.length - 1].text.replace(/\s+$/, "")
  return merged
}

// ─── download + cache (one file per surah) ───────────────────────────────────
const memory = new Map<number, Record<number, string>>()

function dir() {
  return FileSystem.documentDirectory ? `${FileSystem.documentDirectory}tajweed_v1/` : null
}

async function readCached(surah: number): Promise<Record<number, string> | null> {
  const d = dir()
  if (!d) return null
  try {
    const raw = await FileSystem.readAsStringAsync(`${d}surah_${surah}.json`)
    const data = JSON.parse(raw)
    return data && typeof data === "object" ? data : null
  } catch {
    return null
  }
}

async function writeCached(surah: number, data: Record<number, string>) {
  const d = dir()
  if (!d) return
  try {
    await FileSystem.makeDirectoryAsync(d, { intermediates: true }).catch(() => {})
    await FileSystem.writeAsStringAsync(`${d}surah_${surah}.json`, JSON.stringify(data))
  } catch {}
}

/** Ayah number → Tajweed-marked text for one surah (phone copy first, else quran.com). */
export async function loadTajweedSurah(surah: number): Promise<Record<number, string> | null> {
  const hit = memory.get(surah) ?? (await readCached(surah))
  if (hit) {
    memory.set(surah, hit)
    return hit
  }
  try {
    const res = await fetchWithTimeout(`https://api.quran.com/api/v4/quran/verses/uthmani_tajweed?chapter_number=${surah}`, {}, 20000)
    if (!res.ok) return null
    const json = await res.json()
    const out: Record<number, string> = {}
    for (const v of json?.verses ?? []) {
      const ayah = Number(String(v.verse_key ?? "").split(":")[1])
      if (ayah && typeof v.text_uthmani_tajweed === "string") out[ayah] = v.text_uthmani_tajweed
    }
    if (!Object.keys(out).length) return null
    memory.set(surah, out)
    void writeCached(surah, out)
    return out
  } catch {
    return null
  }
}

/** Tajweed text for the open surah while Tajweed colours are on. status "offline" = couldn't download. */
export function useTajweedSurah(surah: number, enabled: boolean) {
  // Result of the last download, per surah (the phone copy in memory is used directly).
  const [fetched, setFetched] = useState<{ surah: number; data: Record<number, string> | null } | null>(null)
  useEffect(() => {
    if (!enabled || !surah || memory.has(surah)) return
    let active = true
    void loadTajweedSurah(surah).then(data => {
      if (active) setFetched({ surah, data })
    })
    return () => {
      active = false
    }
  }, [surah, enabled])
  const cached = memory.get(surah)
  if (cached) return { surah, data: cached, status: "ready" as const }
  if (fetched?.surah === surah) return { surah, data: fetched.data, status: fetched.data ? ("ready" as const) : ("offline" as const) }
  return { surah, data: null, status: enabled ? ("loading" as const) : ("idle" as const) }
}
