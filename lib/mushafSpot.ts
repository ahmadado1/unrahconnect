// Where the reader is INSIDE a Mushaf page (not only which page).
// Each line of the page tells the page where it sits and which ayah it starts with. From the
// scroll position the page then works out the ayah being read: at the top of the page → the
// first ayah, scrolled half way → the ayah in the middle, at the bottom → the last ayahs.
// That ayah is used when switching to verse-by-verse mode, for Last Read and for Quran goals.
import { createContext } from "react"
import type { View } from "react-native"

export type LineRegistry = {
  /** A line (or a surah heading) was laid out: where is it, which ayah it starts with and which ayah it ends with. */
  report: (key: string, verseKey: string, view: View | null, lastVerseKey?: string) => void
}

export const MushafLineContext = createContext<LineRegistry | null>(null)

/** "surah:ayah" of a line from its pieces' keys ("39:1-3", "39:1-end"). */
export function verseKeyOfPieceKey(pieceKey: string) {
  return pieceKey.split("-")[0]
}

/** verse = ayah the line starts with (reading position); last = ayah the line ends with (how far seen). */
export type LinePos = { y: number; h: number; verse: string; last?: string }

function order(key: string | undefined) {
  const [s, a] = String(key ?? "").split(":").map(Number)
  return s && a ? s * 1000 + a : 0
}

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

/**
 * The furthest ayah on screen: how far the reader has seen. Uses the ayah each line ENDS with,
 * so a surah's last ayah that starts in the middle of the last line still counts as seen.
 */
export function lastVisibleVerse(lines: LinePos[], scrollY: number, viewH: number): string | null {
  if (!lines.length) return null
  const bottom = scrollY + (viewH > 0 ? viewH : Number.MAX_SAFE_INTEGER) - 8
  let best: string | null = null
  for (const line of lines) {
    // A line counts when most of it is on screen.
    if (line.y + line.h * 0.5 > bottom) continue
    const key = line.last ?? line.verse
    if (!best || order(key) > order(best)) best = key
  }
  return best
}

/** Order of an ayah in the Quran, for "has the reader reached ayah X?" */
export function verseOrder(surah: number, ayah: number) {
  return surah * 1000 + ayah
}
