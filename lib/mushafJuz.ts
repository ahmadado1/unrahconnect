/**
 * First page of each Juz in the standard 604-page Madani Mushaf.
 * Index 0 = Juz 1 (page 1), … index 29 = Juz 30 (page 582).
 */
export const JUZ_START_PAGES = [
  1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322,
  342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582,
] as const

/**
 * Page of the LAST ayah of each Juz (index 0 = Juz 1). Juz 3, 6, 10 and 25 end on the page
 * where the next Juz starts, so this is not always "next Juz's first page − 1".
 */
export const JUZ_END_PAGES = [
  21, 41, 62, 81, 101, 121, 141, 161, 181, 201, 221, 241, 261, 281, 301, 321, 341,
  361, 381, 401, 421, 441, 461, 481, 502, 521, 541, 561, 581, 604,
] as const

/** Page → Juz (1–30) for the Madani Mushaf. */
export function juzForPage(page: number): number {
  if (!Number.isFinite(page) || page < 1) return 1
  if (page > 604) return 30

  let juz = 1
  for (let i = 0; i < JUZ_START_PAGES.length; i++) {
    if (page >= JUZ_START_PAGES[i]) juz = i + 1
    else break
  }
  return juz
}

/** Prefer API juz_number; fall back to Madani page→juz table. */
export function resolveJuzNumber(
  juzFromApi: unknown,
  pageHint?: number,
): number {
  const n = Number(juzFromApi)
  if (Number.isInteger(n) && n >= 1 && n <= 30) return n
  if (typeof pageHint === "number" && pageHint >= 1) return juzForPage(pageHint)
  return 1
}
