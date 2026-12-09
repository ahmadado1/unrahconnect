// Mushaf reader look: colour theme (Classic, Sepia, Night, Auto) and page design (Ornate, Simple).
// Saved on the phone (key mushaf_reader_v1) and backed up to the account with the other settings
// (see SYNC_KEYS in cloudSync.ts). Every reader screen shares one copy through useMushafReader().
import AsyncStorage from "@react-native-async-storage/async-storage"
import { createContext, useContext, useEffect, useState } from "react"
import { Platform, useColorScheme } from "react-native"

export const MUSHAF_READER_KEY = "mushaf_reader_v1"

export type ReaderTheme = "classic" | "sepia" | "night" | "auto"
export type PageDesign = "ornate" | "simple"
/** turn = the page lifts and turns like a book; slide = pages slide sideways. */
export type PageTurn = "turn" | "slide"
/** tajweed: colour the Tajweed rules in verse-by-verse mode. */
export type ReaderPrefs = { theme: ReaderTheme; design: PageDesign; turn: PageTurn; tajweed: boolean }

// Older Android phones (Android 9 and below) start with the simple slide, which is lighter;
// everyone can switch in Aa → Page turn.
const OLD_ANDROID = Platform.OS === "android" && typeof Platform.Version === "number" && Platform.Version < 29
const DEFAULT_PREFS: ReaderPrefs = { theme: "classic", design: "ornate", turn: OLD_ANDROID ? "slide" : "turn", tajweed: false }
const THEMES: ReaderTheme[] = ["classic", "sepia", "night", "auto"]
const DESIGNS: PageDesign[] = ["ornate", "simple"]
const TURNS: PageTurn[] = ["turn", "slide"]

/** All the colours one page needs. */
export type ReaderPalette = {
  dark: boolean
  page: string // paper
  ink: string // Quran text
  band: string // frame band
  band2: string // corners, rope
  gold: string // gold lines
  accent: string // small terracotta details
  label: string // text on labels
  labBg: string // label background
  badgeBg: string // ayah number circle
  badgeBorder: string
  badgeText: string
  meta: string // small page info text
}

export const PALETTES: Record<Exclude<ReaderTheme, "auto">, ReaderPalette> = {
  classic: {
    dark: false, page: "#FBF6EA", ink: "#0E1C33", band: "#1E3A5F", band2: "#274A75", gold: "#C9A84C",
    accent: "#B5574B", label: "#1E3A5F", labBg: "#FBF3DF", badgeBg: "#F5EDD6", badgeBorder: "#8B6914",
    badgeText: "#1A1A1A", meta: "#8B6914",
  },
  sepia: {
    dark: false, page: "#F3E6CB", ink: "#3A2A16", band: "#6B4A2B", band2: "#7D5834", gold: "#C9A84C",
    accent: "#A0522D", label: "#5B3A22", labBg: "#F7ECD4", badgeBg: "#EEDDB8", badgeBorder: "#8B6914",
    badgeText: "#3A2A16", meta: "#7D5834",
  },
  night: {
    dark: true, page: "#17263D", ink: "#F3EDDF", band: "#1D3253", band2: "#243C62", gold: "#C4A45A",
    accent: "#A86C60", label: "#EEDFB2", labBg: "#1B2D49", badgeBg: "#1B2D49", badgeBorder: "#C4A45A",
    badgeText: "#EEDFB2", meta: "#C4A45A",
  },
}

export function readerPalette(theme: ReaderTheme, systemDark: boolean): ReaderPalette {
  if (theme === "auto") return systemDark ? PALETTES.night : PALETTES.classic
  return PALETTES[theme] ?? PALETTES.classic
}

/** "سورة X": the name list sometimes already has the word, sometimes not. */
export function withSurahWord(name: string) {
  const n = (name || "").trim()
  if (!n) return ""
  const bare = n.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
  return bare.startsWith("سورة") ? n : `سورة ${n}`
}

/** Colours for the page parts deep inside the reader (lines, ayah numbers). */
export const MushafPaletteContext = createContext<ReaderPalette>(PALETTES.classic)
export const useMushafPalette = () => useContext(MushafPaletteContext)

// ─── shared store ────────────────────────────────────────────────────────────
let current: ReaderPrefs = DEFAULT_PREFS
let loaded = false
const listeners = new Set<(p: ReaderPrefs) => void>()

function clean(raw: unknown): ReaderPrefs {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<ReaderPrefs>
  return {
    theme: THEMES.includes(p.theme as ReaderTheme) ? (p.theme as ReaderTheme) : DEFAULT_PREFS.theme,
    design: DESIGNS.includes(p.design as PageDesign) ? (p.design as PageDesign) : DEFAULT_PREFS.design,
    turn: TURNS.includes(p.turn as PageTurn) ? (p.turn as PageTurn) : DEFAULT_PREFS.turn,
    tajweed: typeof p.tajweed === "boolean" ? p.tajweed : DEFAULT_PREFS.tajweed,
  }
}

async function load() {
  if (loaded) return current
  try {
    const raw = await AsyncStorage.getItem(MUSHAF_READER_KEY)
    current = clean(raw ? JSON.parse(raw) : null)
  } catch {}
  loaded = true
  listeners.forEach(fn => fn(current))
  return current
}

function save(next: Partial<ReaderPrefs>) {
  current = clean({ ...current, ...next })
  loaded = true
  listeners.forEach(fn => fn(current))
  AsyncStorage.setItem(MUSHAF_READER_KEY, JSON.stringify(current)).catch(() => {})
}

/** appDark: the app's own light/dark setting (Auto follows it); falls back to the phone setting. */
export function useMushafReader(appDark?: boolean) {
  const [prefs, setPrefs] = useState(current)
  const scheme = useColorScheme()
  useEffect(() => {
    listeners.add(setPrefs)
    load().then(setPrefs)
    return () => {
      listeners.delete(setPrefs)
    }
  }, [])
  return {
    prefs,
    palette: readerPalette(prefs.theme, appDark ?? scheme === "dark"),
    setTheme: (theme: ReaderTheme) => save({ theme }),
    setDesign: (design: PageDesign) => save({ design }),
    setTurn: (turn: PageTurn) => save({ turn }),
    setTajweed: (tajweed: boolean) => save({ tajweed }),
  }
}
