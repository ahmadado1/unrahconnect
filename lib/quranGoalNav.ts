// Open the Quran reader exactly where the user stopped inside the goal
// (or at the first unread page when there is no saved spot yet).
import { goalResumeSpot, type QuranGoal } from "./quranGoals"
import { surahForPage } from "./quranPages"
import { getQuranReadMode } from "./quranReadMode"
import { getSurahMeta } from "./quranSurahMeta"
import { createMushafJumpId } from "./mushafJump"

export async function goalReaderHref(goal: QuranGoal) {
  const spot = goalResumeSpot(goal)
  const page = spot.page
  const surah = spot.surah ?? surahForPage(page)
  const meta = getSurahMeta(surah)
  const mode = (await getQuranReadMode()) ?? "mushaf"
  return {
    pathname: "/quran/[surah]" as const,
    params: {
      surah: String(surah),
      name: meta?.englishName ?? "",
      arabicName: meta?.arabicName ?? "",
      verses: String(meta?.ayahCount ?? 1),
      type: meta?.revelationType ?? "Meccan",
      page: String(page),
      ...(spot.ayah ? { ayah: String(spot.ayah) } : {}),
      resume: "0",
      mode,
      jump: String(createMushafJumpId()),
    },
  }
}
