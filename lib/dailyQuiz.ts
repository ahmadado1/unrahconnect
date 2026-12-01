// Daily Islamic Quiz (Premium).
// Each weekday has a topic: Mon Quran, Tue Prophets & Seerah, Wed Hajj & Umrah, Thu Fiqh & daily life,
// Fri Friday special. Weekend: a mixed catch-up quiz, only if fewer than 5 quizzes were done this week.
// Questions live on the server (table quiz_questions) and are fetched only when the quiz opens:
// 10 questions this user has never seen (RPC quiz_next). When a topic runs low, the app asks the
// server to write more (edge function quiz-refill: AI writes them, a second AI pass checks them).
// Users can report a wrong question; 3 reports hide it for everyone.
import { safeStorage } from "./safeStorage"
import { getUserFast, supabase } from "./supabase"

export type QuizTopic = "quran" | "prophets" | "hajj" | "fiqh" | "friday" | "mixed"
export type QuizQuestion = { id: number; q: string; options: string[]; answer: number; explain: string; source?: string }
export type DailyQuiz = { topic: QuizTopic; day: string; questions: QuizQuestion[] }
export type QuizResult = { id?: number; topic: QuizTopic; day: string; score: number; total: number; completed_at: string }

export type QuizToday =
  | { state: "ready"; quiz: DailyQuiz; catchUp?: boolean }
  | { state: "done"; result: QuizResult }
  | { state: "rest"; nextDay: "monday" }
  | { state: "empty"; topic: QuizTopic }
  | { state: "offline" }

/** Weekday topics, Monday to Friday (used by the home card too). */
export const WEEK_TOPICS: { day: number; topic: QuizTopic }[] = [
  { day: 1, topic: "quran" },
  { day: 2, topic: "prophets" },
  { day: 3, topic: "hajj" },
  { day: 4, topic: "fiqh" },
  { day: 5, topic: "friday" },
]

/** Today's topic, or null at the weekend. */
export function topicFor(date = new Date()): QuizTopic | null {
  return WEEK_TOPICS.find(w => w.day === date.getDay())?.topic ?? null
}

/** Kept for older callers: "friday" on Friday, "regular" Mon–Thu, null at the weekend. */
export function quizKindFor(date = new Date()): "regular" | "friday" | null {
  const t = topicFor(date)
  return t === null ? null : t === "friday" ? "friday" : "regular"
}

export function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

/** Monday 00:00 of this week (local time). */
export function weekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

/** Quizzes done since Monday. */
export function doneThisWeek(results: QuizResult[], now = new Date()) {
  const start = localDay(weekStart(now))
  return results.filter(r => r.day >= start).length
}

const RESULTS_CACHE = "quiz_results_cache_v2"
const todayKey = (day: string) => `quiz_today_v2_${day}`

/** The question in the user's language (falls back to English). */
function localized(row: any, lang: string): QuizQuestion {
  const tr = row?.translations?.[lang]
  const options: string[] = Array.isArray(row.options) ? row.options : []
  return {
    id: Number(row.id),
    q: tr?.q || row.q,
    options: Array.isArray(tr?.options) && tr.options.length === options.length ? tr.options : options,
    answer: Number(row.answer),
    explain: tr?.explain || row.explain,
    source: row.source || "",
  }
}

export async function loadMyResults(): Promise<QuizResult[]> {
  const { data: { user } } = await getUserFast()
  if (!user) return []
  try {
    const { data, error } = await supabase
      .from("quiz_attempts")
      .select("id, topic, day, score, total, completed_at")
      .eq("user_id", user.id)
      .order("completed_at", { ascending: false })
      .limit(200)
    if (error) throw error
    void safeStorage.setItem(RESULTS_CACHE, JSON.stringify(data ?? [])).catch(() => {})
    return (data ?? []) as QuizResult[]
  } catch {
    try {
      const raw = await safeStorage.getItem(RESULTS_CACHE)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  }
}

/** Ask the server to write more questions for a topic (runs in the background, never blocks). */
function refill(topic: QuizTopic) {
  void supabase.functions.invoke("quiz-refill", { body: { topic } }).catch(() => {})
}

/** 10 questions this user hasn't seen. Today's set is kept on the phone, so reopening shows the same one. */
async function fetchQuiz(topic: QuizTopic, day: string, lang: string): Promise<DailyQuiz | "offline" | "empty"> {
  try {
    const raw = await safeStorage.getItem(todayKey(day))
    if (raw) {
      const saved = JSON.parse(raw)
      if (saved?.topic === topic && Array.isArray(saved.rows) && saved.rows.length) {
        return { topic, day, questions: saved.rows.map((r: any) => localized(r, lang)) }
      }
    }
  } catch {}
  const { data, error } = await supabase.rpc("quiz_next", { p_topic: topic, p_n: 10 })
  if (error) return "offline"
  const rows: any[] = data?.questions ?? []
  const remaining = Number(data?.remaining ?? 0)
  // Running low (fewer than 2 more quizzes left on this topic): write more in the background.
  if (remaining < 20) refill(topic)
  if (rows.length < 5) return "empty"
  void safeStorage.setItem(todayKey(day), JSON.stringify({ topic, rows })).catch(() => {})
  return { topic, day, questions: rows.map(r => localized(r, lang)) }
}

export async function loadToday(lang: string, now = new Date()): Promise<{ today: QuizToday; results: QuizResult[] }> {
  const results = await loadMyResults()
  const day = localDay(now)
  const doneToday = results.find(r => r.day === day)
  if (doneToday) return { today: { state: "done", result: doneToday }, results }
  const weekday = topicFor(now)
  const catchUp = !weekday && doneThisWeek(results, now) < 5
  if (!weekday && !catchUp) return { today: { state: "rest", nextDay: "monday" }, results }
  const topic: QuizTopic = weekday ?? "mixed"
  const quiz = await fetchQuiz(topic, day, lang)
  if (quiz === "offline") return { today: { state: "offline" }, results }
  if (quiz === "empty") return { today: { state: "empty", topic }, results }
  return { today: { state: "ready", quiz, catchUp }, results }
}

export async function saveResult(quiz: DailyQuiz, answers: number[]): Promise<QuizResult> {
  const { data: { user } } = await getUserFast()
  if (!user) throw new Error("login")
  const score = answers.filter((a, i) => a === quiz.questions[i]?.answer).length
  const row = {
    user_id: user.id,
    topic: quiz.topic,
    day: quiz.day,
    question_ids: quiz.questions.map(q => q.id),
    answers,
    score,
    total: quiz.questions.length,
    completed_at: new Date().toISOString(),
  }
  const { error } = await supabase.from("quiz_attempts").upsert(row, { onConflict: "user_id,day" })
  if (error) throw new Error(error.message)
  void safeStorage.removeItem(todayKey(quiz.day)).catch(() => {})
  return { topic: quiz.topic, day: quiz.day, score, total: row.total, completed_at: row.completed_at }
}

/** "This question is wrong": 3 reports from different users hide it for everyone. */
export async function reportQuestion(id: number, reason: string) {
  const { error } = await supabase.rpc("quiz_report", { p_question: id, p_reason: reason.slice(0, 300) })
  if (error) throw new Error(error.message)
}

/** Progress: quizzes done, accuracy, current streak (weekends don't break it), best score, last score. */
export function quizStats(results: QuizResult[], now = new Date()) {
  const quizzes = results.length
  const correct = results.reduce((n, r) => n + r.score, 0)
  const asked = results.reduce((n, r) => n + r.total, 0)
  const accuracy = asked ? Math.round((correct / asked) * 100) : 0
  const best = results.reduce((m, r) => Math.max(m, r.total ? Math.round((r.score / r.total) * 100) : 0), 0)
  const last = results[0] ?? null
  const days = new Set(results.map(r => r.day))
  let streak = 0
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // Today not done yet doesn't break the streak.
  if (!days.has(localDay(d))) d.setDate(d.getDate() - 1)
  for (let guard = 0; guard < 400; guard++) {
    if (topicFor(d) === null) {
      // Weekend: a catch-up quiz counts, an empty weekend doesn't break the streak.
      if (days.has(localDay(d))) streak++
      d.setDate(d.getDate() - 1)
      continue
    }
    if (!days.has(localDay(d))) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return { quizzes, correct, asked, accuracy, best, streak, last }
}
