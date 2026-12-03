// Quran reading goals (Premium): finish a surah, a juz, or the whole Quran in a number of days.
// A user can have several goals at the same time (for example Al-Kahf this week + a khatm).
//
// Progress is counted in Mushaf pages (604 in all), the same pages as Mushaf mode. Reading in
// Read mode counts too: every verse knows its page. A page counts once, even if read twice,
// and only after it was really on screen for a while (see the reader), so scrolling past
// pages never finishes a goal by itself.
//
// Daily goals ("Yasin every morning") never finish: every day starts fresh, and the goal keeps
// a streak of the days it was done.
//
// Time never finishes a goal: if the days run out, the goal stays where you stopped and is
// shown as "running late" until every page is read (or you end it).
//
// The goals are saved on the phone and, when logged in, on the account (table quran_goals,
// column goal), so they survive a new phone.
import { JUZ_END_PAGES, JUZ_START_PAGES } from "./mushafJuz"
import { MUSHAF_PAGES, surahPageRange } from "./quranPages"
import { ayahCountForSurah, getSurahMeta } from "./quranSurahMeta"
import { safeStorage } from "./safeStorage"
import { supabase } from "./supabase"

export type GoalKind = "khatm" | "juz" | "surah"
export type DailyTime = "morning" | "evening"

/** Daily goal state: today's pages, and the days it was fully read (for the streak). */
export type DailyState = {
  time: DailyTime
  /** YYYY-MM-DD the pages below belong to */
  day: string
  pages: number[]
  /** Days fully read, newest last (kept short) */
  done: string[]
}

export type QuranGoal = {
  id: string
  kind: GoalKind
  /** Surah or juz number (for kind surah / juz) */
  target?: number
  startPage: number
  endPage: number
  days: number
  /** YYYY-MM-DD (local) */
  startDate: string
  ramadan?: boolean
  /** Pages of the goal already read */
  read: number[]
  /** New pages read per day, YYYY-MM-DD → count */
  log: Record<string, number>
  completedAt?: string
  /** Set = a daily goal (read this surah every day) */
  daily?: DailyState
  /** Where the reader last was inside this goal: "Continue" opens exactly here. */
  lastSpot?: GoalSpot
}

export type GoalSpot = { page: number; surah: number; ayah?: number; at: string }

/** Most goals at the same time. */
export const MAX_GOALS = 5

const KEY_V1 = "quran_goal_v1"
const KEY = "quran_goals_v2"
let memory: { key: string; goals: QuranGoal[] } | null = null
const listeners = new Set<(goals: QuranGoal[]) => void>()

export function dayKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function daysBetween(fromKey: string, to = new Date()) {
  const [y, m, d] = fromKey.split("-").map(Number)
  const from = new Date(y, (m || 1) - 1, d || 1)
  const today = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((today.getTime() - from.getTime()) / 86400000)
}

async function userId() {
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  } catch {
    return null
  }
}

function isGoal(value: unknown): value is QuranGoal {
  const g = value as QuranGoal
  return Boolean(g && typeof g === "object" && g.id && Number.isFinite(g.startPage) && Number.isFinite(g.endPage))
}

/** Read the account copy: new format { ...firstGoal, goals: [...] }, old format = one goal. */
function goalsFromAccount(value: unknown): QuranGoal[] {
  const v = value as (QuranGoal & { goals?: unknown[] }) | null
  if (!v) return []
  if (Array.isArray(v.goals)) return v.goals.filter(isGoal)
  return isGoal(v) ? [v] : []
}

async function save(goals: QuranGoal[]) {
  const uid = await userId()
  const key = `${KEY}:${uid ?? "guest"}`
  memory = { key, goals }
  for (const fn of listeners) fn(goals)
  await safeStorage.setItem(key, JSON.stringify(goals)).catch(() => {})
  // Account copy (the table may not exist yet: the phone copy is enough).
  // The first goal is kept at the top level too, so older app versions still show one goal.
  if (!uid) return
  try {
    const goal = goals.length ? { ...goals[0], goals } : null
    await supabase.from("quran_goals").upsert({ user_id: uid, goal, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
  } catch {}
}

/**
 * Older app versions ended a surah / juz goal one page too early when the surah ends on the page
 * where the next one starts (An-Nur ended at 358 instead of 359). Such a goal could never finish:
 * its last ayah wasn't on its last page. Running goals get the right last page.
 */
function fixGoalRange(goal: QuranGoal): QuranGoal {
  if (goal.completedAt || goal.kind === "khatm") return goal
  const r = goal.kind === "surah" ? surahPageRange(goal.target ?? 1) : juzPageRange(goal.target ?? 1)
  if (r.start === goal.startPage && r.end === goal.endPage) return goal
  return { ...goal, startPage: r.start, endPage: r.end }
}

/** All goals: running ones first (most urgent first), finished ones last. */
export async function loadGoals(): Promise<QuranGoal[]> {
  const uid = await userId()
  const key = `${KEY}:${uid ?? "guest"}`
  if (memory?.key === key) return memory.goals
  let goals: QuranGoal[] | null = null
  try {
    const raw = await safeStorage.getItem(key)
    if (raw) goals = (JSON.parse(raw) as unknown[]).filter(isGoal)
  } catch {}
  // Older app version saved one goal: move it into the list.
  if (!goals) {
    try {
      const raw = await safeStorage.getItem(`${KEY_V1}:${uid ?? "guest"}`)
      const old = raw ? JSON.parse(raw) : null
      if (isGoal(old)) goals = [old]
    } catch {}
  }
  if (!goals && uid) {
    try {
      const { data } = await supabase.from("quran_goals").select("goal").eq("user_id", uid).maybeSingle()
      goals = goalsFromAccount(data?.goal)
    } catch {}
  }
  goals = sortGoals((goals ?? []).map(fixGoalRange))
  memory = { key, goals }
  await safeStorage.setItem(key, JSON.stringify(goals)).catch(() => {})
  return goals
}

/** The most urgent running goal (or the last finished one), for places that show one goal. */
export async function loadGoal(): Promise<QuranGoal | null> {
  return (await loadGoals())[0] ?? null
}

/** Running goals first: late ones, then behind, then the rest; finished goals at the end. */
export function sortGoals(goals: QuranGoal[], now = new Date()) {
  const rank = (g: QuranGoal) => {
    const s = goalStats(g, now)
    if (s.finished) return 4
    if (s.overdue) return 0
    if (s.behind) return 1
    if (s.todayLeft > 0) return 2
    return 3
  }
  return [...goals].sort((a, b) => rank(a) - rank(b))
}

/** Screens listen here so the Home card updates while reading. */
export function onGoalsChange(fn: (goals: QuranGoal[]) => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Same as onGoalsChange, with only the most urgent goal. */
export function onGoalChange(fn: (goal: QuranGoal | null) => void) {
  return onGoalsChange(goals => fn(sortGoals(goals)[0] ?? null))
}

export function juzPageRange(juz: number) {
  const j = Math.min(Math.max(1, Math.round(juz)), 30)
  const start = JUZ_START_PAGES[j - 1]
  const end = JUZ_END_PAGES[j - 1] ?? MUSHAF_PAGES
  return { start, end }
}

/** True if a running goal for the same surah / juz / khatm already exists. */
export function sameGoal(
  a: { kind: GoalKind; target?: number; daily?: unknown },
  b: { kind: GoalKind; target?: number; daily?: unknown }
) {
  return a.kind === b.kind && Boolean(a.daily) === Boolean(b.daily) && (a.kind === "khatm" || a.target === b.target)
}

/**
 * Add a goal. A running goal for the same thing is replaced by the new one (fresh start);
 * finished goals are removed to make room when the list is full.
 */
export async function startGoal(input: {
  kind: GoalKind
  target?: number
  days: number
  ramadan?: boolean
  /** Set for a daily goal: when to remind */
  dailyTime?: DailyTime
  /**
   * Where the reader is when the goal is made (from the reader). For a surah or juz goal,
   * the pages before it count as already read and "Continue" starts exactly here.
   */
  from?: { page: number; surah: number; ayah?: number }
}) {
  const range =
    input.kind === "surah"
      ? surahPageRange(input.target ?? 1)
      : input.kind === "juz"
        ? juzPageRange(input.target ?? 1)
        : { start: 1, end: MUSHAF_PAGES }
  const goal: QuranGoal = {
    id: `${Date.now()}`,
    kind: input.kind,
    target: input.target,
    startPage: range.start,
    endPage: range.end,
    days: Math.max(1, Math.round(input.days)),
    startDate: dayKey(),
    ramadan: input.ramadan,
    read: [],
    log: {},
    ...(input.dailyTime ? { daily: { time: input.dailyTime, day: dayKey(), pages: [], done: [] } } : {}),
  }
  // Started in the middle (e.g. on page 3 of the surah): pages before this one are done, and
  // the goal remembers this exact spot. Not for a whole-Quran goal (that starts at page 1),
  // and not for daily goals (they start fresh every day).
  const from = input.from
  if (from && input.kind !== "khatm" && !input.dailyTime && from.page >= goal.startPage && from.page <= goal.endPage) {
    for (let p = goal.startPage; p < from.page; p++) goal.read.push(p)
    goal.lastSpot = { page: from.page, surah: from.surah, ayah: from.ayah, at: new Date().toISOString() }
  }
  const same = { kind: input.kind, target: input.target, daily: input.dailyTime }
  let goals = (await loadGoals()).filter(g => g.completedAt || !sameGoal(g, same))
  while (goals.length >= MAX_GOALS) {
    const finished = goals.findIndex(g => g.completedAt)
    if (finished < 0) break
    goals.splice(finished, 1)
  }
  goals = [...goals, goal]
  await save(sortGoals(goals))
  return goal
}

/** How many running (not finished) goals there are. */
export async function runningGoalCount() {
  return (await loadGoals()).filter(g => !g.completedAt).length
}

/** End (remove) one goal. Without an id: remove all goals. */
export async function endGoal(id?: string) {
  const goals = id ? (await loadGoals()).filter(g => g.id !== id) : []
  await save(goals)
}

/** First ayah of each Juz (standard Madani division). */
const JUZ_START_VERSES: [number, number][] = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
  [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
  [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
]

/** The ayah just before (surah, ayah). */
function previousVerse(surah: number, ayah: number): [number, number] {
  if (ayah > 1) return [surah, ayah - 1]
  const prev = Math.max(1, surah - 1)
  return [prev, ayahCountForSurah(prev)]
}

/**
 * The last ayah of the goal: the goal only finishes when the reader has really reached it,
 * not as soon as the last page opens (a surah often ends in the middle of a page).
 */
export function goalEndVerse(goal: QuranGoal): [number, number] {
  if (goal.kind === "surah") {
    const s = Math.min(114, Math.max(1, goal.target ?? 1))
    return [s, ayahCountForSurah(s)]
  }
  if (goal.kind === "juz") {
    const j = Math.min(30, Math.max(1, goal.target ?? 1))
    if (j === 30) return [114, 6]
    const [s, a] = JUZ_START_VERSES[j]
    return previousVerse(s, a)
  }
  return [114, 6]
}

/**
 * Mark pages as read (called by the Quran reader).
 * `reached` = the furthest ayah the reader has seen on screen. When given, the LAST page of a
 * goal only counts once that ayah is the goal's last ayah or later. Without it (buttons like
 * "Mark as complete" or "I've read up to here"), pages count straight away. Counts for every running goal that has the page.
 * Returns the goals and the ones that were just finished.
 */
export async function markPagesRead(
  pages: number[],
  reached?: { surah: number; ayah: number } | null,
): Promise<{ goals: QuranGoal[]; finished: QuranGoal[]; doneToday: QuranGoal[]; endMissing: { goal: QuranGoal; missing: number }[] }> {
  const goals = await loadGoals()
  const wanted = [...new Set(pages.filter(p => Number.isInteger(p) && p >= 1 && p <= MUSHAF_PAGES))]
  if (!wanted.length) return { goals, finished: [], doneToday: [], endMissing: [] }
  const today = dayKey()
  const finished: QuranGoal[] = []
  const doneToday: QuranGoal[] = []
  /** Reached the goal's last ayah, but some earlier pages were never counted (read quickly, or on another day). */
  const endMissing: { goal: QuranGoal; missing: number }[] = []
  let changed = false
  // The goal's last page needs its last ayah to have been seen (see above).
  const endReached = (goal: QuranGoal) => {
    if (reached === undefined) return true
    if (!reached) return false
    const [es, ea] = goalEndVerse(goal)
    return reached.surah * 1000 + reached.ayah >= es * 1000 + ea
  }
  const allowed = (goal: QuranGoal, p: number) => p !== goal.endPage || endReached(goal)
  // The reader is on the goal's last page and has seen its last ayah.
  const atEnd = (goal: QuranGoal) => wanted.includes(goal.endPage) && endReached(goal)
  // The last ayah was reached: a few pages the automatic count missed don't block the finish
  // (up to 1 page, or 20% of the goal). More missing pages: the reader is asked (endMissing).
  const closeEnough = (total: number, have: number) => total - have <= Math.max(1, Math.floor(total * 0.2))
  const next = goals.map(goal => {
    if (goal.completedAt) return goal
    // Daily goal: count today's pages; when all are read, today is done (streak +1).
    if (goal.daily) {
      const state = goal.daily.day === today ? goal.daily : { ...goal.daily, day: today, pages: [] }
      if (state.done.includes(today)) return goal
      const have = new Set(state.pages)
      const fresh = wanted.filter(p => p >= goal.startPage && p <= goal.endPage && !have.has(p) && allowed(goal, p))
      const totalD = goal.endPage - goal.startPage + 1
      const ended = atEnd(goal)
      if (!fresh.length && !ended) return goal
      let nextPages = [...state.pages, ...fresh].sort((a, b) => a - b)
      let complete = nextPages.length >= totalD
      if (!complete && ended) {
        if (closeEnough(totalD, nextPages.length)) {
          nextPages = Array.from({ length: totalD }, (_, i) => goal.startPage + i)
          complete = true
        } else endMissing.push({ goal, missing: totalD - nextPages.length })
      }
      if (!fresh.length && !complete) return goal
      changed = true
      const updated: QuranGoal = {
        ...goal,
        log: { ...goal.log, [today]: (goal.log[today] ?? 0) + fresh.length },
        daily: { ...state, pages: nextPages, done: complete ? [...state.done, today].slice(-400) : state.done },
      }
      if (complete) doneToday.push(updated)
      return updated
    }
    const have = new Set(goal.read)
    const fresh = wanted.filter(p => p >= goal.startPage && p <= goal.endPage && !have.has(p) && allowed(goal, p))
    const total = goal.endPage - goal.startPage + 1
    const ended = atEnd(goal)
    if (!fresh.length && !ended) return goal
    const updated: QuranGoal = {
      ...goal,
      read: [...goal.read, ...fresh].sort((a, b) => a - b),
      log: fresh.length ? { ...goal.log, [today]: (goal.log[today] ?? 0) + fresh.length } : goal.log,
    }
    // Finished when every page is read, or when the last ayah is reached and only a few pages were missed.
    let complete = updated.read.length >= total
    if (!complete && ended) {
      if (closeEnough(total, updated.read.length)) {
        updated.read = Array.from({ length: total }, (_, i) => goal.startPage + i)
        complete = true
      } else endMissing.push({ goal: updated, missing: total - updated.read.length })
    }
    if (!fresh.length && !complete) return goal
    changed = true
    if (complete) {
      updated.completedAt = new Date().toISOString()
      finished.push(updated)
    }
    return updated
  })
  if (!changed) return { goals, finished: [], doneToday: [], endMissing }
  const sorted = sortGoals(next)
  await save(sorted)
  return { goals: sorted, finished, doneToday, endMissing }
}

/**
 * Remember where the user is reading (called by the reader, a few seconds after the page or
 * verse on screen changes). Saved on every running goal that contains the page, so
 * "Continue" opens exactly there, not at the first page that was not counted.
 */
export async function recordGoalSpot(spot: { page: number; surah: number; ayah?: number }) {
  if (!Number.isInteger(spot.page) || spot.page < 1 || spot.page > MUSHAF_PAGES) return
  const goals = await loadGoals()
  let changed = false
  const next = goals.map(goal => {
    if (goal.completedAt || spot.page < goal.startPage || spot.page > goal.endPage) return goal
    const last = goal.lastSpot
    if (last && last.page === spot.page && last.surah === spot.surah && last.ayah === spot.ayah) return goal
    changed = true
    return { ...goal, lastSpot: { page: spot.page, surah: spot.surah, ayah: spot.ayah, at: new Date().toISOString() } }
  })
  if (changed) await save(next)
}

/**
 * "I've read up to here": marks every page of the goal from its first page up to `upTo` as
 * read (for pages the automatic count missed). Daily goals: today's pages.
 */
export async function markGoalReadUpTo(goalId: string, upTo: number) {
  const goal = (await loadGoals()).find(g => g.id === goalId)
  if (!goal) return { goals: await loadGoals(), finished: [], doneToday: [] }
  const end = Math.min(goal.endPage, Math.max(goal.startPage, Math.round(upTo)))
  const pages: number[] = []
  for (let p = goal.startPage; p <= end; p++) pages.push(p)
  return markPagesRead(pages)
}

/** Where "Continue" should open: the last spot inside the goal, else the first unread page. */
export function goalResumeSpot(goal: QuranGoal): { page: number; surah?: number; ayah?: number } {
  const s = goalStats(goal)
  const last = goal.lastSpot
  // A daily goal starts again from its first page each new day.
  const fresh = goal.daily && last && dayKey(new Date(last.at)) !== dayKey()
  if (last && !fresh && last.page >= goal.startPage && last.page <= goal.endPage) {
    return { page: last.page, surah: last.surah, ayah: last.ayah }
  }
  return { page: s.nextPage }
}

export type GoalStats = {
  total: number
  readCount: number
  /** Pages of the goal not read yet */
  remaining: number
  percent: number
  /** Day of the goal (1 = first day). Can be bigger than goal.days when running late. */
  day: number
  /** Days left, counting today (0 when the days are over) */
  daysLeft: number
  /** Pages to read today to stay on plan (all remaining pages when running late) */
  todayTarget: number
  todayRead: number
  todayLeft: number
  /** First page of the goal not read yet (where "Continue" opens) */
  nextPage: number
  finished: boolean
  /** Didn't keep up with the plan before today (e.g. day 1 passed with pages left) */
  behind: boolean
  /** All the days have passed and pages are still left */
  overdue: boolean
  /** Today is the last day of the goal */
  lastDay: boolean
}

export function goalStats(goal: QuranGoal, now = new Date()): GoalStats {
  if (goal.daily) return dailyStats(goal, now)
  const total = goal.endPage - goal.startPage + 1
  const readCount = Math.min(total, goal.read.length)
  const remaining = Math.max(0, total - readCount)
  const finished = Boolean(goal.completedAt) || remaining === 0
  const elapsed = Math.max(0, daysBetween(goal.startDate, now))
  const day = elapsed + 1
  const daysLeft = Math.max(0, goal.days - elapsed)
  const overdue = !finished && daysLeft === 0
  const todayRead = goal.log[dayKey(now)] ?? 0
  const remainingBeforeToday = Math.max(0, total - (readCount - todayRead))
  const todayTarget = overdue
    ? Math.max(1, remainingBeforeToday)
    : Math.max(1, Math.ceil(remainingBeforeToday / Math.max(1, daysLeft)))
  const have = new Set(goal.read)
  let nextPage = goal.startPage
  while (nextPage <= goal.endPage && have.has(nextPage)) nextPage++
  if (nextPage > goal.endPage) nextPage = goal.endPage
  // Pages the plan expected by the end of yesterday.
  const expectedByYesterday = Math.min(total, Math.round((total / goal.days) * elapsed))
  const readBeforeToday = readCount - todayRead
  return {
    total,
    readCount,
    remaining,
    percent: Math.min(100, Math.round((readCount / total) * 100)),
    day,
    daysLeft,
    todayTarget,
    todayRead,
    todayLeft: finished ? 0 : Math.max(0, Math.min(remaining, todayTarget - todayRead)),
    nextPage,
    finished,
    behind: !finished && !overdue && elapsed > 0 && readBeforeToday < expectedByYesterday,
    overdue,
    lastDay: !finished && daysLeft === 1,
  }
}

/** Daily goal: today's pages only. Never finished, never late: tomorrow starts fresh. */
function dailyStats(goal: QuranGoal, now: Date): GoalStats {
  const daily = goal.daily as DailyState
  const today = dayKey(now)
  const total = goal.endPage - goal.startPage + 1
  const pagesToday = daily.day === today ? daily.pages : []
  const doneToday = daily.done.includes(today)
  const readCount = doneToday ? total : Math.min(total, pagesToday.length)
  const remaining = Math.max(0, total - readCount)
  const have = new Set(pagesToday)
  let nextPage = goal.startPage
  while (nextPage <= goal.endPage && have.has(nextPage)) nextPage++
  if (nextPage > goal.endPage) nextPage = goal.startPage
  return {
    total,
    readCount,
    remaining,
    percent: Math.round((readCount / total) * 100),
    day: Math.max(0, daysBetween(goal.startDate, now)) + 1,
    daysLeft: 1,
    todayTarget: total,
    todayRead: readCount,
    todayLeft: remaining,
    nextPage,
    finished: false,
    behind: false,
    overdue: false,
    lastDay: false,
  }
}

/** Days in a row a daily goal was done (today counts once done; a missed yesterday resets it). */
export function goalStreak(goal: QuranGoal, now = new Date()) {
  if (!goal.daily) return 0
  const done = new Set(goal.daily.done)
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!done.has(dayKey(day))) day.setDate(day.getDate() - 1)
  let streak = 0
  while (done.has(dayKey(day))) {
    streak++
    day.setDate(day.getDate() - 1)
  }
  return streak
}

/** "Every morning" / "Every evening" for daily goals, else the plan ("12 of 20 pages · day 2 of 3"). */
export function goalPlanLine(goal: QuranGoal, t: (key: string, opts?: Record<string, unknown>) => string, now = new Date()) {
  if (goal.daily) return goal.daily.time === "evening" ? t("qgD_everyEvening") : t("qgD_everyMorning")
  const s = goalStats(goal, now)
  if (s.finished) return t("qgFinished")
  return t("qgProgress", { read: s.readCount, total: s.total, day: Math.min(s.day, goal.days), days: goal.days })
}

/** Short name of the goal, e.g. "Al-Kahf", "Juz 30", "Whole Quran". */
export function goalLabel(goal: QuranGoal, t: (key: string, opts?: Record<string, unknown>) => string) {
  if (goal.kind === "surah") return getSurahMeta(goal.target ?? 1)?.englishName ?? t("qgSurah")
  if (goal.kind === "juz") return t("quranJuz", { number: goal.target ?? 1 })
  return goal.ramadan ? t("qgRamadanKhatm") : t("qgWholeQuran")
}

/** One line about where the goal stands, for cards and the goals list. */
export function goalStatusLine(goal: QuranGoal, t: (key: string, opts?: Record<string, unknown>) => string, now = new Date()) {
  const s = goalStats(goal, now)
  if (goal.daily) {
    const streak = goalStreak(goal, now)
    if (s.todayLeft <= 0) return t("qgD_doneToday", { streak })
    return streak > 0 ? t("qgD_leftStreak", { count: s.todayLeft, streak }) : t("qgD_left", { count: s.todayLeft })
  }
  if (s.finished) return t("qgFinished")
  if (s.overdue) return t("qgLateLine", { count: s.remaining, days: goal.days })
  if (s.todayLeft <= 0) return t("qgTodayDone")
  if (s.behind) return t("qgBehindLine", { count: s.todayLeft })
  return t("qgTodayLeft", { count: s.todayLeft })
}
