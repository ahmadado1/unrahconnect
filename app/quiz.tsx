// Daily Islamic Quiz (Premium): 10 questions, Monday–Thursday, plus a Friday special.
// After each answer: right/wrong, a short explanation and its source. At the end: the score,
// and the progress screen (streak, quizzes done, accuracy, past quizzes).
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { doneThisWeek, loadToday, quizKindFor, quizStats, reportQuestion, saveResult, type QuizResult, type QuizToday, type QuizTopic } from "@/lib/dailyQuiz"
import { useQuizAccess } from "@/lib/quizAccess"
import { showPremiumPrompt } from "@/lib/premiumPrompt"
import { Ionicons } from "@expo/vector-icons"
import * as Haptics from "expo-haptics"
import { useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native"
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const GREEN = "#2F855A"
const RED = "#C0392B"
const LETTERS = ["A", "B", "C", "D"]
const TOPIC_ICON: Record<QuizTopic, keyof typeof Ionicons.glyphMap> = {
  quran: "book-outline",
  prophets: "star-outline",
  hajj: "navigate-circle-outline",
  fiqh: "leaf-outline",
  friday: "moon-outline",
  mixed: "shuffle-outline",
}

type Phase = { kind: "intro" } | { kind: "play"; index: number; picked: number | null; answers: number[] } | { kind: "finished"; score: number; answers: number[] }

export default function QuizScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const { t, i18n } = useTranslation()
  // "open" = Premium, or the quiz is free for everyone right now (see lib/quizAccess).
  const { open: canPlay, loggedIn } = useQuizAccess()
  const isPremium = canPlay && loggedIn
  const lang = (i18n.language || "en").slice(0, 2)

  const [loading, setLoading] = useState(true)
  const [today, setToday] = useState<QuizToday | null>(null)
  const [results, setResults] = useState<QuizResult[]>([])
  const [reported, setReported] = useState<Set<number>>(new Set())
  const [phase, setPhase] = useState<Phase>({ kind: "intro" })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await loadToday(lang)
      setToday(data.today)
      setResults(data.results)
      // Saturday nudge only for users with no quiz yet this week.
      void import("@/lib/notifications").then(m => m.scheduleQuizReminders(doneThisWeek(data.results))).catch(() => {})
    } finally {
      setLoading(false)
    }
  }, [lang])

  useEffect(() => {
    if (isPremium) void load()
    else setLoading(false)
  }, [isPremium, load])

  const stats = quizStats(results)
  const set = today?.state === "ready" ? today.quiz : null
  const topicName = (topic: QuizTopic) => t(`dq_topic_${topic}`)

  const report = (id: number) => {
    Alert.alert(t("dq_reportTitle"), t("dq_reportBody"), [
      { text: t("cancel", { defaultValue: "Cancel" }), style: "cancel" },
      {
        text: t("dq_reportYes"),
        style: "destructive",
        onPress: () => {
          setReported(prev => new Set(prev).add(id))
          void reportQuestion(id, "wrong").catch(() => {})
        },
      },
    ])
  }

  const pick = (choice: number) => {
    if (phase.kind !== "play" || phase.picked !== null || !set) return
    const right = choice === set.questions[phase.index].answer
    Haptics.notificationAsync(right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {})
    setPhase({ ...phase, picked: choice, answers: [...phase.answers, choice] })
  }

  const finish = async (answers: number[]) => {
    if (!set) return
    setSaving(true)
    setSaveError("")
    try {
      const fresh = await saveResult(set, answers)
      setPhase({ kind: "finished", score: fresh.score, answers })
      setResults(prev => [fresh, ...prev.filter(r => r.day !== fresh.day)])
      void import("@/lib/notifications").then(m => m.scheduleQuizReminders(1)).catch(() => {})
    } catch {
      setSaveError(t("dq_saveError"))
    } finally {
      setSaving(false)
    }
  }

  const next = () => {
    if (phase.kind !== "play" || !set) return
    if (phase.index + 1 >= set.questions.length) void finish(phase.answers)
    else setPhase({ kind: "play", index: phase.index + 1, picked: null, answers: phase.answers })
  }

  const nextQuizLine = () => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const kind = quizKindFor(tomorrow)
    if (kind === "friday") return t("dq_nextFriday")
    if (kind === "regular") return t("dq_nextTomorrow")
    // Weekend: tomorrow is only a quiz day if this week still has missed quizzes.
    return doneThisWeek(results) < 5 ? t("dq_nextTomorrow") : t("dq_nextMonday")
  }

  // ─── pieces ─────────────────────────────────────────────────────────────
  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{t("dq_title")}</Text>
        <Text style={styles.headerSub}>{t("dq_subtitle")}</Text>
      </View>
      {isPremium ? (
        <View style={styles.streakChip}>
          <Ionicons name="flame" size={15} color="#F6AD55" />
          <Text style={styles.streakText}>{stats.streak}</Text>
        </View>
      ) : null}
    </View>
  )

  const progressCard = (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text }]}>{t("dq_progress")}</Text>
      <View style={styles.statsRow}>
        {[
          { icon: "flame" as const, value: String(stats.streak), label: t("dq_streak"), color: "#DD6B20" },
          { icon: "checkmark-done" as const, value: String(stats.quizzes), label: t("dq_quizzes"), color: GREEN },
          { icon: "analytics" as const, value: `${stats.accuracy}%`, label: t("dq_accuracy"), color: NAVY },
          { icon: "trophy" as const, value: `${stats.best}%`, label: t("dq_best"), color: GOLD },
        ].map(s => (
          <View key={s.label} style={styles.stat}>
            <Ionicons name={s.icon} size={18} color={s.color} />
            <Text style={[styles.statValue, { color: theme.text }]}>{s.value}</Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{s.label}</Text>
          </View>
        ))}
      </View>
      {results.length ? (
        <View style={{ marginTop: 10 }}>
          {results.slice(0, 8).map(r => {
            const pct = r.total ? r.score / r.total : 0
            return (
              <View key={r.day} style={[styles.historyRow, { borderTopColor: theme.border }]}>
                <Ionicons name={TOPIC_ICON[r.topic] ?? "school-outline"} size={16} color={GOLD} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.historyTitle, { color: theme.text }]} numberOfLines={1}>{topicName(r.topic)}</Text>
                  <Text style={[styles.historyDate, { color: theme.textSecondary }]}>
                    {new Date(r.completed_at).toLocaleDateString(i18n.language, { weekday: "short", day: "numeric", month: "short" })}
                  </Text>
                </View>
                <View style={styles.miniBar}>
                  <View style={[styles.miniFill, { width: `${Math.round(pct * 100)}%`, backgroundColor: pct >= 0.7 ? GREEN : pct >= 0.4 ? GOLD : RED }]} />
                </View>
                <Text style={[styles.historyScore, { color: theme.text }]}>{r.score}/{r.total}</Text>
              </View>
            )
          })}
        </View>
      ) : (
        <Text style={[styles.muted, { color: theme.textSecondary, marginTop: 8 }]}>{t("dq_noHistory")}</Text>
      )}
    </View>
  )

  // ─── screens ────────────────────────────────────────────────────────────
  let body: ReactNode = null

  if (canPlay && !loggedIn) {
    // Free for everyone, but we need an account to save scores and streaks.
    body = (
      <View style={[styles.hero, { backgroundColor: theme.card, borderColor: GOLD }]}>
        <View style={styles.heroIcon}>
          <Ionicons name="school" size={30} color={NAVY} />
        </View>
        <Text style={[styles.heroTitle, { color: theme.text }]}>{t("dq_freeTitle")}</Text>
        <Text style={[styles.heroBody, { color: theme.textSecondary }]}>{t("dq_loginToPlay")}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={() => router.push("/auth/login" as any)}>
          <Ionicons name="log-in" size={16} color={NAVY} />
          <Text style={styles.primaryText}>{t("login")}</Text>
        </TouchableOpacity>
      </View>
    )
  } else if (!isPremium) {
    body = (
      <>
        <View style={[styles.hero, { backgroundColor: theme.card, borderColor: GOLD }]}>
          <View style={styles.heroIcon}>
            <Ionicons name="school" size={30} color={NAVY} />
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>{t("dq_lockedTitle")}</Text>
          <Text style={[styles.heroBody, { color: theme.textSecondary }]}>{t("dq_lockedBody")}</Text>
          {[t("dq_lockedP1"), t("dq_lockedP2"), t("dq_lockedP3"), t("dq_lockedP4")].map(p => (
            <View key={p} style={styles.point}>
              <Ionicons name="checkmark-circle" size={17} color={GOLD} />
              <Text style={[styles.pointText, { color: theme.text }]}>{p}</Text>
            </View>
          ))}
          <TouchableOpacity style={styles.primaryBtn} onPress={() => showPremiumPrompt()}>
            <Ionicons name="star" size={16} color={NAVY} />
            <Text style={styles.primaryText}>{t("dq_unlock")}</Text>
          </TouchableOpacity>
        </View>
      </>
    )
  } else if (loading) {
    body = <ActivityIndicator color={GOLD} size="large" style={{ marginTop: 40 }} />
  } else if (phase.kind === "play" && set) {
    const q = set.questions[phase.index]
    const answered = phase.picked !== null
    const right = answered && phase.picked === q.answer
    body = (
      <Animated.View key={phase.index} entering={FadeIn.duration(220)}>
        <View style={styles.dots}>
          {set.questions.map((_, i) => {
            const a = phase.answers[i]
            const color = a === undefined ? (i === phase.index ? GOLD : theme.border) : a === set.questions[i].answer ? GREEN : RED
            return <View key={i} style={[styles.dot, { backgroundColor: color }]} />
          })}
        </View>
        <Text style={[styles.counter, { color: theme.textSecondary }]}>{t("dq_questionOf", { n: phase.index + 1, total: set.questions.length })}</Text>
        <View style={styles.questionCard}>
          <Text style={styles.questionText}>{q.q}</Text>
        </View>
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer
          const isPicked = i === phase.picked
          const bg = !answered ? theme.card : isAnswer ? "rgba(47,133,90,0.14)" : isPicked ? "rgba(192,57,43,0.12)" : theme.card
          const border = !answered ? theme.border : isAnswer ? GREEN : isPicked ? RED : theme.border
          return (
            <TouchableOpacity key={i} disabled={answered} onPress={() => pick(i)} style={[styles.option, { backgroundColor: bg, borderColor: border }]}>
              <View style={[styles.letter, { backgroundColor: answered && isAnswer ? GREEN : answered && isPicked ? RED : "rgba(201,168,76,0.18)" }]}>
                <Text style={[styles.letterText, theme.dark && { color: GOLD }, answered && (isAnswer || isPicked) && { color: "#fff" }]}>{LETTERS[i]}</Text>
              </View>
              <Text style={[styles.optionText, { color: theme.text }]}>{opt}</Text>
              {answered && isAnswer ? <Ionicons name="checkmark-circle" size={20} color={GREEN} /> : null}
              {answered && isPicked && !isAnswer ? <Ionicons name="close-circle" size={20} color={RED} /> : null}
            </TouchableOpacity>
          )
        })}
        {answered ? (
          <Animated.View entering={FadeInDown.duration(240)} style={[styles.explain, { backgroundColor: theme.card, borderColor: right ? GREEN : GOLD }]}>
            <Text style={[styles.explainHead, { color: right ? GREEN : "#B7791F" }]}>
              {right ? t("dq_correct") : t("dq_wrong", { answer: q.options[q.answer] })}
            </Text>
            <Text style={[styles.explainText, { color: theme.text }]}>{q.explain}</Text>
            {q.source ? (
              <View style={styles.sourceRow}>
                <Ionicons name="book-outline" size={13} color={GOLD} />
                <Text style={styles.sourceText}>{q.source}</Text>
              </View>
            ) : null}
            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 14 }]} onPress={next} disabled={saving}>
              {saving ? (
                <ActivityIndicator color={NAVY} />
              ) : (
                <Text style={styles.primaryText}>{phase.index + 1 >= set.questions.length ? t("dq_seeScore") : t("dq_next")}</Text>
              )}
            </TouchableOpacity>
            {reported.has(q.id) ? (
              <Text style={[styles.reportText, { color: theme.textSecondary }]}>{t("dq_reportThanks")}</Text>
            ) : (
              <TouchableOpacity onPress={() => report(q.id)} style={styles.reportBtn} hitSlop={8}>
                <Ionicons name="flag-outline" size={13} color={theme.textSecondary} />
                <Text style={[styles.reportText, { color: theme.textSecondary, marginTop: 0 }]}>{t("dq_report")}</Text>
              </TouchableOpacity>
            )}
            {saveError ? <Text style={[styles.muted, { color: RED, marginTop: 8 }]}>{saveError}</Text> : null}
          </Animated.View>
        ) : null}
      </Animated.View>
    )
  } else if (phase.kind === "finished" && set) {
    const pct = Math.round((phase.score / set.questions.length) * 100)
    const msg = pct === 100 ? t("dq_msgPerfect") : pct >= 70 ? t("dq_msgGreat") : pct >= 40 ? t("dq_msgGood") : t("dq_msgKeep")
    body = (
      <>
        <Animated.View entering={FadeInDown.duration(300)} style={[styles.hero, { backgroundColor: theme.card, borderColor: GOLD }]}>
          <View style={[styles.scoreRing, { borderColor: pct >= 70 ? GREEN : GOLD }]}>
            <Text style={[styles.scoreBig, { color: theme.text }]}>{phase.score}/{set.questions.length}</Text>
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>{msg}</Text>
          <Text style={[styles.heroBody, { color: theme.textSecondary }]}>{nextQuizLine()}</Text>
        </Animated.View>
        {progressCard}
      </>
    )
  } else if (today?.state === "ready" && set) {
    body = (
      <>
        <View style={[styles.hero, { backgroundColor: theme.card, borderColor: GOLD }]}>
          {today?.state === "ready" && today.catchUp ? (
            <View style={styles.fridayBadge}>
              <Ionicons name="refresh" size={13} color={theme.dark ? "#E3C878" : NAVY} />
              <Text style={[styles.fridayText, theme.dark && { color: "#E3C878" }]}>{t("dq_catchUpBadge")}</Text>
            </View>
          ) : null}
          <View style={styles.fridayBadge}>
            <Ionicons name={TOPIC_ICON[set.topic]} size={13} color={theme.dark ? "#E3C878" : NAVY} />
            <Text style={[styles.fridayText, theme.dark && { color: "#E3C878" }]}>{set.topic === "friday" ? t("dq_fridayBadge") : t("dq_todayTopic")}</Text>
          </View>
          <Text style={[styles.heroTitle, { color: theme.text }]}>{topicName(set.topic)}</Text>
          <Text style={[styles.heroBody, { color: theme.textSecondary }]}>{t("dq_introBody", { count: set.questions.length })}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => setPhase({ kind: "play", index: 0, picked: null, answers: [] })}>
            <Ionicons name="play" size={16} color={NAVY} />
            <Text style={styles.primaryText}>{t("dq_start")}</Text>
          </TouchableOpacity>
        </View>
        {progressCard}
      </>
    )
  } else {
    const info =
      today?.state === "done"
        ? { icon: "checkmark-circle" as const, title: t("dq_doneTitle", { score: today.result.score, total: today.result.total }), body: nextQuizLine() }
        : today?.state === "rest"
          ? { icon: "cafe-outline" as const, title: t("dq_restTitle"), body: t("dq_nextMonday") }
          : today?.state === "offline"
            ? { icon: "cloud-offline-outline" as const, title: t("dq_offlineTitle"), body: t("dq_offlineBody") }
            : { icon: "hourglass-outline" as const, title: t("dq_emptyTitle"), body: t("dq_emptyBody") }
    body = (
      <>
        <View style={[styles.hero, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Ionicons name={info.icon} size={34} color={GOLD} />
          <Text style={[styles.heroTitle, { color: theme.text }]}>{info.title}</Text>
          <Text style={[styles.heroBody, { color: theme.textSecondary }]}>{info.body}</Text>
          {today?.state === "offline" ? (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void load()}>
              <Text style={styles.primaryText}>{t("dq_retry")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {progressCard}
      </>
    )
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      {header}
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: NAVY, paddingHorizontal: 16, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 18, padding: 6 },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  headerSub: { color: "#E8D5A3", fontSize: 12, marginTop: 2 },
  streakChip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  streakText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  body: { padding: 16, gap: 14 },
  hero: { borderRadius: 20, borderWidth: 1.2, padding: 20, alignItems: "center", gap: 10 },
  heroIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  heroBody: { fontSize: 14, lineHeight: 21, textAlign: "center" },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 8, alignSelf: "stretch" },
  pointText: { flex: 1, fontSize: 14, lineHeight: 20 },
  primaryBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GOLD, borderRadius: 24, paddingVertical: 13, paddingHorizontal: 24, alignSelf: "stretch", marginTop: 6 },
  primaryText: { color: NAVY, fontWeight: "800", fontSize: 15 },
  fridayBadge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(201,168,76,0.25)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  fridayText: { color: NAVY, fontWeight: "800", fontSize: 12 },
  card: { borderRadius: 18, borderWidth: 0.5, padding: 16 },
  cardTitle: { fontSize: 16, fontWeight: "800", marginBottom: 10 },
  statsRow: { flexDirection: "row", justifyContent: "space-between" },
  stat: { alignItems: "center", flex: 1, gap: 3 },
  statValue: { fontSize: 18, fontWeight: "800" },
  statLabel: { fontSize: 11, fontWeight: "600" },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
  historyTitle: { fontSize: 14, fontWeight: "600" },
  historyDate: { fontSize: 11.5, marginTop: 1 },
  miniBar: { width: 54, height: 6, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.08)", overflow: "hidden" },
  miniFill: { height: 6, borderRadius: 3 },
  historyScore: { fontSize: 13, fontWeight: "800", width: 40, textAlign: "right" },
  muted: { fontSize: 13 },
  dots: { flexDirection: "row", gap: 5, justifyContent: "center", marginBottom: 8 },
  dot: { flex: 1, height: 6, borderRadius: 3, maxWidth: 28 },
  counter: { textAlign: "center", fontSize: 12.5, fontWeight: "600", marginBottom: 10 },
  questionCard: { backgroundColor: NAVY, borderRadius: 18, padding: 20, marginBottom: 14, borderWidth: 1.5, borderColor: GOLD },
  questionText: { color: "#fff", fontSize: 19, fontWeight: "700", lineHeight: 27 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1.4, padding: 14, marginBottom: 10 },
  letter: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  letterText: { color: NAVY, fontWeight: "800" },
  optionText: { flex: 1, fontSize: 15.5, fontWeight: "600" },
  explain: { borderRadius: 16, borderWidth: 1.4, padding: 16, marginTop: 4 },
  explainHead: { fontSize: 16, fontWeight: "800", marginBottom: 6 },
  explainText: { fontSize: 14.5, lineHeight: 22 },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 8 },
  sourceText: { color: GOLD, fontSize: 12.5, fontWeight: "600" },
  scoreRing: { width: 110, height: 110, borderRadius: 55, borderWidth: 6, alignItems: "center", justifyContent: "center" },
  reportBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "center", marginTop: 12 },
  reportText: { fontSize: 12, textAlign: "center", marginTop: 12 },
  scoreBig: { fontSize: 28, fontWeight: "900" },
})
