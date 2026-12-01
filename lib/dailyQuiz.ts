// Daily Islamic Quiz (Premium).
// Monday to Thursday: a regular quiz; Friday: a Friday special (Jumu'ah, Al-Kahf...).
// Saturday and Sunday: rest, unless the user missed quizzes this week; then a catch-up quiz. Each user goes through the sets in order, so questions never
// repeat; new sets are added on the server (table quiz_sets) without an app update.
// Results are saved on the account (quiz_results) for the progress screen.
import { safeStorage } from "./safeStorage"
import { getUserFast, supabase } from "./supabase"

export type QuizKind = "regular" | "friday"
export type QuizQuestion = { q: string; options: string[]; answer: number; explain: string; source?: string }
export type QuizSet = { id: number; kind: QuizKind; seq: number; title: string; questions: QuizQuestion[] }
export type QuizResult = { set_id: number; score: number; total: number; completed_at: string }

export type QuizToday =
  | { state: "ready"; set: QuizSet; catchUp?: boolean }
  | { state: "done"; result: QuizResult; set: QuizSet | null }
  | { state: "rest"; nextDay: "monday" }
  | { state: "empty" }
  | { state: "offline" }

const CACHE_KEY = "quiz_sets_cache_v1"

/** Which quiz (if any) today: Fri = Friday special, Mon–Thu = regular, weekend = rest. */
export function quizKindFor(date = new Date()): QuizKind | null {
  const d = date.getDay() // 0 Sunday … 6 Saturday
  if (d === 5) return "friday"
  if (d >= 1 && d <= 4) return "regular"
  return null
}

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

/** The set in the user's language (falls back to English). */
function localized(row: any, lang: string): QuizSet {
  const tr = row?.translations?.[lang]
  const questions: QuizQuestion[] = (row.questions as QuizQuestion[]).map((q, i) => {
    const t = tr?.questions?.[i]
    return t ? { ...q, q: t.q || q.q, options: t.options?.length === 4 ? t.options : q.options, explain: t.explain || q.explain } : q
  })
  return { id: row.id, kind: row.kind, seq: row.seq, title: tr?.title || row.title, questions }
}

async function loadSets(): Promise<any[] | null> {
  try {
    const { data, error } = await supabase
      .from("quiz_sets")
      .select("id, kind, seq, title, questions, translations")
      .order("seq", { ascending: true })
    if (error) throw error
    void safeStorage.setItem(CACHE_KEY, JSON.stringify(data ?? [])).catch(() => {})
    return data ?? []
  } catch {
    try {
      const raw = await safeStorage.getItem(CACHE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }
}

/** Monday 00:00 of this week (local time). */
export function weekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const back = (d.getDay() + 6) % 7 // Monday = 0
  d.setDate(d.getDate() - back)
  return d
}

/** Quizzes done since Monday. */
export function doneThisWeek(results: QuizResult[], now = new Date()) {
  const start = weekStart(now).getTime()
  return results.filter(r => new Date(r.completed_at).getTime() >= start).length
}

export async function loadMyResults(): Promise<QuizResult[]> {
  const { data: { user } } = await getUserFast()
  if (!user) return []
  const { data, error } = await supabase
    .from("quiz_results")
    .select("set_id, score, total, completed_at")
    .eq("user_id", user.id)
    .order("completed_at", { ascending: false })
  if (error) return []
  return (data ?? []) as QuizResult[]
}

export async function loadToday(lang: string, now = new Date()): Promise<{ today: QuizToday; results: QuizResult[]; sets: Map<number, QuizSet> }> {
  const [rows, results] = await Promise.all([loadSets(), loadMyResults()])
  const sets = new Map<number, QuizSet>()
  for (const row of rows ?? []) sets.set(row.id, localized(row, lang))
  if (!rows) return { today: { state: "offline" }, results, sets }
  const kind = quizKindFor(now)
  const doneToday = results.find(r => localDay(new Date(r.completed_at)) === localDay(now))
  if (doneToday) return { today: { state: "done", result: doneToday, set: sets.get(doneToday.set_id) ?? null }, results, sets }
  // Weekend: a catch-up quiz if fewer than 5 quizzes were done this week.
  const catchUp = !kind && doneThisWeek(results, now) < 5
  if (!kind && !catchUp) return { today: { state: "rest", nextDay: "monday" }, results, sets }
  const wanted: QuizKind = kind ?? "regular"
  const done = new Set(results.map(r => r.set_id))
  const next = [...sets.values()].filter(s => s.kind === wanted && !done.has(s.id)).sort((a, b) => a.seq - b.seq)[0]
  return { today: next ? { state: "ready", set: next, catchUp } : { state: "empty" }, results, sets }
}

export async function saveResult(set: QuizSet, answers: number[]) {
  const { data: { user } } = await getUserFast()
  if (!user) throw new Error("login")
  const score = answers.filter((a, i) => a === set.questions[i]?.answer).length
  const { error } = await supabase.from("quiz_results").upsert(
    { user_id: user.id, set_id: set.id, score, total: set.questions.length, answers, completed_at: new Date().toISOString() },
    { onConflict: "user_id,set_id" },
  )
  if (error) throw new Error(error.message)
  return score
}

/** Progress: quizzes done, accuracy, current streak (weekends don't break it), best score. */
export function quizStats(results: QuizResult[], now = new Date()) {
  const quizzes = results.length
  const correct = results.reduce((n, r) => n + r.score, 0)
  const asked = results.reduce((n, r) => n + r.total, 0)
  const accuracy = asked ? Math.round((correct / asked) * 100) : 0
  const best = results.reduce((m, r) => Math.max(m, r.total ? Math.round((r.score / r.total) * 100) : 0), 0)
  const days = new Set(results.map(r => localDay(new Date(r.completed_at))))
  let streak = 0
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // Today not done yet doesn't break the streak.
  if (!days.has(localDay(d))) d.setDate(d.getDate() - 1)
  for (let guard = 0; guard < 400; guard++) {
    if (quizKindFor(d) === null) {
      d.setDate(d.getDate() - 1)
      continue
    }
    if (!days.has(localDay(d))) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return { quizzes, correct, asked, accuracy, best, streak }
}
