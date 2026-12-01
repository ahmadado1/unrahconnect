// Where the reader is INSIDE a Mushaf page (not only which page).
// Each line of the page tells the page where it sits and which ayah it starts with. From the
// scroll position the page then works out the ayah being read: at the top of the page → the
// first ayah, scrolled half way → the ayah in the middle, at the bottom → the last ayahs.
// That ayah is used when switching to verse-by-verse mode, for Last Read and for Quran goals.
import { createContext } from "react"
import type { View } from "react-native"

export type LineRegistry = {
  /** A line (or a surah heading) was laid out: where is it, and which ayah does it start with. */
  report: (key: string, verseKey: string, view: View | null) => void
}

export const MushafLineContext = createContext<LineRegistry | null>(null)

/** "surah:ayah" of a line from its pieces' keys ("39:1-3", "39:1-end"). */
export function verseKeyOfPieceKey(pieceKey: string) {
  return pieceKey.split("-")[0]
}

export type LinePos = { y: number; h: number; verse: string }

/**
 * The ayah being read: an imaginary reading line moves from near the top of the screen (page
 * not scrolled) down to near the bottom (scrolled to the end of the page).
 */
export function pickReadingVerse(lines: LinePos[], scrollY: number, viewH: number, contentH: number): string | null {
  if (!lines.length) return null
  const sorted = [...lines].sort((a, b) => a.y - b.y)
  const maxScroll = Math.max(0, contentH - viewH)
  const frac = maxScroll > 4 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0
  const readingY = scrollY + viewH * (0.08 + 0.8 * frac)
  let pick = sorted[0]
  for (const line of sorted) {
    if (line.y <= readingY) pick = line
    else break
  }
  return pick.verse
}

/** The last ayah whose line is (at least partly) on screen: how far the reader has seen. */
export function lastVisibleVerse(lines: LinePos[], scrollY: number, viewH: number): string | null {
  if (!lines.length) return null
  const bottom = scrollY + (viewH > 0 ? viewH : Number.MAX_SAFE_INTEGER) - 8
  let pick: LinePos | null = null
  for (const line of [...lines].sort((a, b) => a.y - b.y)) {
    if (line.y <= bottom) pick = line
    else break
  }
  return pick?.verse ?? null
}

/** Order of an ayah in the Quran, for "has the reader reached ayah X?" */
export function verseOrder(surah: number, ayah: number) {
  return surah * 1000 + ayah
}
