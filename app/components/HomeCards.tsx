// Home screen cards (everything under the prayer card).
// One style for all of them: small gold label, one bold line, one clear action, one useful detail.
// Works in light mode (white cards on cream) and dark mode (blue-grey cards on deep navy).
import { useQuizFree } from "@/lib/quizAccess"
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { doneThisWeek, loadMyResults, localDay, quizStats, topicFor, WEEK_TOPICS, type QuizResult } from "@/lib/dailyQuiz"
import type { Dhikr } from "@/lib/dhikrList"
import { gregorianToHijri, hijriMonthKey } from "@/lib/hijriDate"
import { getIslamicEventsFast, type IslamicEvent } from "@/lib/islamicEvents"
import { cardShadow, GOLD } from "@/lib/ui"
import { Ionicons } from "@expo/vector-icons"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useFocusEffect, useRouter } from "expo-router"
import { LinearGradient } from "expo-linear-gradient"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from "react-native-reanimated"

const GOLD_TEXT_LIGHT = "#A8842B" // gold that stays readable on white

function usePalette() {
  const { theme, isDark } = useTheme()
  return {
    theme,
    isDark,
    label: isDark ? GOLD : GOLD_TEXT_LIGHT,
    chipBg: "rgba(201,168,76,0.16)",
    chipText: isDark ? "#E3C878" : "#8A6A1C",
    tile: isDark ? "#243245" : "#F7F2E9",
    track: isDark ? "#2B3A4E" : "#EDE6D8",
  }
}

// ─── shared shell ────────────────────────────────────────────────────────────

export function HomeCard({
  label,
  emoji,
  right,
  onPress,
  children,
  style,
  accessibilityLabel,
  bleed,
  glow,
}: {
  label: string
  emoji?: string
  right?: ReactNode
  onPress?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  /** Content runs edge to edge (only the label keeps the side padding). */
  bleed?: boolean
  /** Soft gold glow: "breathe" pulses gently, "still" stays lit. */
  glow?: "breathe" | "still"
}) {
  const p = usePalette()
  const inner = (
    <>
      <View style={[s.head, bleed && { paddingHorizontal: 16 }]}>
        <Text style={[s.label, { color: p.label }]} numberOfLines={1}>
          {emoji ? `${emoji}  ` : ""}
          {label.toUpperCase()}
        </Text>
        {right}
      </View>
      {children}
    </>
  )
  const cardStyle = [
    s.card,
    { backgroundColor: p.theme.card, borderColor: p.theme.border },
    !p.isDark && cardShadow,
    bleed && { paddingHorizontal: 0 },
    glow && [s.glowCard, { borderColor: p.isDark ? "rgba(201,168,76,0.55)" : "rgba(201,168,76,0.6)" }],
    style,
  ]
  const body = (
    <>
      {glow ? <GlowLayer mode={glow} dark={p.isDark} /> : null}
      {inner}
    </>
  )
  if (!onPress) return <View style={cardStyle}>{body}</View>
  return (
    <TouchableOpacity style={cardStyle} onPress={onPress} activeOpacity={0.88} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}>
      {body}
    </TouchableOpacity>
  )
}

/** A light gold wash from the top corner plus a gold rim that slowly brightens and fades (about 3 s). */
function GlowLayer({ mode, dark }: { mode: "breathe" | "still"; dark: boolean }) {
  const reduceMotion = useReducedMotion()
  const pulse = useSharedValue(mode === "still" || reduceMotion ? 1 : 0)
  useEffect(() => {
    if (mode === "still" || reduceMotion) {
      pulse.set(1)
      return
    }
    pulse.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true))
    return () => cancelAnimation(pulse)
  }, [mode, reduceMotion, pulse])
  const rim = useAnimatedStyle(() => ({ opacity: 0.35 + 0.5 * pulse.get() }))
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={dark ? ["rgba(201,168,76,0.16)", "rgba(201,168,76,0)"] : ["rgba(201,168,76,0.13)", "rgba(201,168,76,0)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 0.9 }}
        style={[StyleSheet.absoluteFill, { borderRadius: 19 }]}
      />
      <Animated.View style={[s.glowRim, rim]} />
    </View>
  )
}

function Chip({ text }: { text: string }) {
  const p = usePalette()
  return (
    <View style={[s.chip, { backgroundColor: p.chipBg }]}>
      <Text style={[s.chipText, { color: p.chipText }]}>{text}</Text>
    </View>
  )
}

function GoldButton({ text, onPress, icon }: { text: string; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <TouchableOpacity style={s.goldBtn} onPress={onPress} disabled={!onPress} activeOpacity={0.85}>
      {icon ? <Ionicons name={icon} size={15} color="#fff" /> : null}
      <Text style={s.goldBtnText}>{text}</Text>
    </TouchableOpacity>
  )
}

// ─── Morning / evening adhkar ────────────────────────────────────────────────

export function HomeAdhkarCard({ window }: { window: "morning" | "evening" | null }) {
  const router = useRouter()
  const { t } = useTranslation()
  const p = usePalette()
  if (!window) return null
  const morning = window === "morning"
  return (
    <HomeCard
      label={morning ? t("morningAdhkarTitle") : t("eveningAdhkarTitle")}
      emoji={morning ? "☀️" : "🌙"}
      right={<Chip text={morning ? t("hm_adhkarMorningTime") : t("hm_adhkarEveningTime")} />}
      onPress={() => router.push((morning ? "/MorningAdhkarScreen" : "/EveningAdhkarScreen") as any)}
    >
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: p.theme.text }]}>{morning ? t("hm_adhkarMorningTitle") : t("hm_adhkarEveningTitle")}</Text>
          <Text style={[s.sub, { color: p.theme.textSecondary }]}>{morning ? t("morningAdhkarDesc") : t("eveningAdhkarDesc")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={GOLD} />
      </View>
    </HomeCard>
  )
}

// ─── Today's dhikr ───────────────────────────────────────────────────────────

export function HomeDhikrCard({ dhikr, faved, onToggleFav }: { dhikr: Dhikr; faved: boolean; onToggleFav: () => void }) {
  const router = useRouter()
  const { t } = useTranslation()
  const p = usePalette()
  const [progress, setProgress] = useState({ count: 0, goal: 33 })

  // Today's count from the dhikr counter page (it starts again from 0 each day).
  useFocusEffect(
    useCallback(() => {
      let active = true
      AsyncStorage.getItem(`dhikr_count_${dhikr.id}`)
        .then(raw => {
          if (!active) return
          const saved = raw ? JSON.parse(raw) : null
          const today = localDay(new Date())
          setProgress({ count: saved?.day === today ? Number(saved.count) || 0 : 0, goal: Number(saved?.goal) || 33 })
        })
        .catch(() => {})
      return () => {
        active = false
      }
    }, [dhikr.id]),
  )

  const open = () => router.push({ pathname: "/dhikr", params: { id: dhikr.id } } as any)
  return (
    <HomeCard
      label={t("dk_todayLabel")}
      emoji="✨"
      onPress={open}
      right={
        <TouchableOpacity onPress={onToggleFav} hitSlop={10} accessibilityLabel="favourite">
          <Ionicons name={faved ? "heart" : "heart-outline"} size={20} color={faved ? GOLD : p.theme.textSecondary} />
        </TouchableOpacity>
      }
    >
      <Text style={[s.arabic, { color: p.isDark ? "#F1DFA6" : p.theme.text }]}>{dhikr.arabic}</Text>
      <Text style={[s.translit, { color: p.label }]}>{dhikr.translit}</Text>
      <Text style={[s.meaning, { color: p.theme.textSecondary }]}>{dhikr.meaning}</Text>
      <View style={{ alignItems: "center", marginTop: 12 }}>
        <TouchableOpacity style={[s.outlineBtn, { borderColor: GOLD }]} onPress={open} activeOpacity={0.85}>
          <Text style={[s.outlineText, { color: p.label }]}>
            {t("dk_countHint")} · {progress.count} / {progress.goal || "∞"}
          </Text>
        </TouchableOpacity>
      </View>
    </HomeCard>
  )
}

// ─── Quick access: one wide box that slides slowly on its own (and can be swiped) ───

type QuickItem = { key: string; emoji: string; label: string; route: string }

const TILE = 84
const TILE_GAP = 10
const SPEED = 0.028 // pixels per millisecond (about 28 px a second)
const RESUME_AFTER = 2500 // ms after the user lets go

export function QuickAccessCard() {
  const router = useRouter()
  const { t } = useTranslation()
  const p = usePalette()
  const reduceMotion = useReducedMotion()

  const items: QuickItem[] = useMemo(
    () => [
      { key: "quran", emoji: "📖", label: t("hm_qaQuran"), route: "/quran" },
      { key: "duas", emoji: "🤲", label: t("duas"), route: "/duas" },
      { key: "qibla", emoji: "🧭", label: t("hm_qaQibla"), route: "/qiblah" },
      { key: "tasbih", emoji: "📿", label: t("hm_qaTasbih"), route: "/dhikr" },
      { key: "umrah", emoji: "🕋", label: t("umrahGuide"), route: "/umrah-guide" },
      { key: "hajj", emoji: "🌙", label: t("hajj"), route: "/hajj" },
      { key: "maps", emoji: "🗺️", label: t("maps"), route: "/(tabs)/maps" },
      { key: "services", emoji: "🚌", label: t("services"), route: "/(tabs)/services" },
      { key: "calendar", emoji: "📅", label: t("hm_qaCalendar"), route: "/islamic-calendar" },
      { key: "family", emoji: "👨‍👩‍👦", label: t("fam_short"), route: "/family" },
      { key: "quiz", emoji: "📝", label: t("dq_title"), route: "/quiz" },
    ],
    [t],
  )
  // Three copies in a row: when the first copy has slid out of view we jump back by one copy (invisible).
  const loop = useMemo(() => [...items, ...items, ...items], [items])

  const ref = useAnimatedRef<Animated.ScrollView>()
  const x = useSharedValue(0)
  const copyWidth = useSharedValue(0)
  const touching = useSharedValue(0)
  const waitMs = useSharedValue(800)

  const frame = useFrameCallback(f => {
    "worklet"
    if (copyWidth.get() <= 0 || touching.get()) return
    const dt = Math.min(f.timeSincePreviousFrame ?? 16, 64)
    if (waitMs.get() > 0) {
      waitMs.set(waitMs.get() - dt)
      return
    }
    let next = x.get() + dt * SPEED
    if (next >= copyWidth.get() * 2) next -= copyWidth.get()
    x.set(next)
    scrollTo(ref, next, 0, false)
  }, false)

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      touching.set(1)
    },
    onScroll: e => {
      if (touching.get() || waitMs.get() > 0) x.set(e.contentOffset.x)
    },
    onEndDrag: e => {
      x.set(e.contentOffset.x)
      touching.set(0)
      waitMs.set(RESUME_AFTER)
    },
    onMomentumBegin: () => {
      touching.set(1)
    },
    onMomentumEnd: e => {
      let nx = e.contentOffset.x
      // Keep the position inside the middle copy so there is always room to slide both ways.
      if (copyWidth.get() > 0) {
        while (nx >= copyWidth.get() * 2) nx -= copyWidth.get()
        while (nx < copyWidth.get() * 0.5) nx += copyWidth.get()
        if (nx !== e.contentOffset.x) scrollTo(ref, nx, 0, false)
      }
      x.set(nx)
      touching.set(0)
      waitMs.set(RESUME_AFTER)
    },
  })

  // Slide only while Home is on screen, and never for people who turned on "Reduce motion".
  useFocusEffect(
    useCallback(() => {
      frame.setActive(!reduceMotion)
      return () => frame.setActive(false)
    }, [frame, reduceMotion]),
  )

  return (
    <HomeCard label={t("quickAccess")} bleed>
      <Animated.ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={s.qaRow}
        onContentSizeChange={() => {
          // One copy = every tile plus its gap. Start inside the middle copy.
          const copy = items.length * (TILE + TILE_GAP)
          if (copyWidth.get() !== copy) {
            copyWidth.set(copy)
            x.set(copy)
            ref.current?.scrollTo({ x: copy, animated: false })
          }
        }}
      >
        {loop.map((it, i) => (
          <TouchableOpacity
            key={`${it.key}-${i}`}
            style={[s.qaTile, { backgroundColor: p.tile, borderColor: p.theme.border }]}
            onPress={() => router.push(it.route as any)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={it.label}
            // the copies are only there for the endless slide
            accessibilityElementsHidden={i >= items.length}
            importantForAccessibility={i >= items.length ? "no-hide-descendants" : "auto"}
          >
            <Text style={s.qaEmoji}>{it.emoji}</Text>
            <Text style={[s.qaLabel, { color: p.theme.text }]} numberOfLines={1}>
              {it.label}
            </Text>
          </TouchableOpacity>
        ))}
      </Animated.ScrollView>
    </HomeCard>
  )
}

// ─── Islamic calendar: this week + the next event ────────────────────────────

export function HomeCalendarCard() {
  const router = useRouter()
  const { t } = useTranslation()
  const p = usePalette()
  const [nextEvent, setNextEvent] = useState<{ event: IslamicEvent; days: number } | null>(null)

  const today = new Date()
  const todayKey = localDay(today)
  const hijriToday = gregorianToHijri(today)
  const week = useMemo(() => {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay())
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
      return { key: localDay(d), weekday: i, hijri: gregorianToHijri(d).day }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey])

  useFocusEffect(
    useCallback(() => {
      let active = true
      void getIslamicEventsFast()
        .then(events => {
          if (!active) return
          const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
          const upcoming = events
            .map(e => ({ event: e, time: new Date(e.gregorianYear, e.gregorianMonth - 1, e.gregorianDay).getTime() }))
            .filter(e => e.time >= start)
            .sort((a, b) => a.time - b.time)[0]
          setNextEvent(upcoming ? { event: upcoming.event, days: Math.round((upcoming.time - start) / 86400000) } : null)
        })
        .catch(() => {})
      return () => {
        active = false
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [todayKey]),
  )

  const monthName = t(hijriMonthKey(hijriToday.month), { defaultValue: hijriToday.monthName })
  return (
    <HomeCard
      label={t("islamicCalendarTitle")}
      emoji="🗓️"
      right={<Ionicons name="chevron-forward" size={18} color={GOLD} />}
      onPress={() => router.push("/islamic-calendar")}
      accessibilityLabel={`${t("islamicCalendarTitle")}, ${hijriToday.day} ${monthName} ${hijriToday.year}`}
    >
      <Text style={[s.title, { color: p.theme.text }]}>
        {hijriToday.day} {monthName} <Text style={{ color: p.label }}>{t("hijriAh", { year: hijriToday.year })}</Text>
      </Text>
      <View style={s.week} pointerEvents="none">
        {week.map(d => {
          const on = d.key === todayKey
          return (
            <View key={d.key} style={[s.weekDay, on && s.weekDayOn]}>
              <Text style={[s.weekName, { color: on ? "#fff" : p.theme.textSecondary }]}>{t(`hijriWeekday${d.weekday}`)}</Text>
              <Text style={[s.weekNum, { color: on ? "#fff" : p.theme.text }]}>{d.hijri}</Text>
            </View>
          )
        })}
      </View>
      {nextEvent ? (
        <View style={[s.event, { backgroundColor: p.tile }]}>
          <Text style={{ fontSize: 18 }}>🌙</Text>
          <View style={{ flex: 1 }}>
            <Text style={[s.eventName, { color: p.theme.text }]} numberOfLines={1}>
              {nextEvent.event.name}
            </Text>
            <Text style={[s.sub, { color: p.theme.textSecondary, marginTop: 1 }]}>
              {nextEvent.days === 0 ? t("hm_eventToday") : nextEvent.days === 1 ? t("hm_eventTomorrow") : t("hm_eventInDays", { count: nextEvent.days })}
            </Text>
          </View>
        </View>
      ) : null}
    </HomeCard>
  )
}

// ─── Daily quiz (Premium) ────────────────────────────────────────────────────

export function HomeQuizCard({ isPremium: hasPremium }: { isPremium: boolean }) {
  const router = useRouter()
  // While the quiz is free for everyone, treat everyone as able to play (lib/quizAccess).
  const free = useQuizFree() && !hasPremium
  const isPremium = hasPremium || free
  const { t } = useTranslation()
  const p = usePalette()
  const [results, setResults] = useState<QuizResult[]>([])

  useFocusEffect(
    useCallback(() => {
      if (!isPremium) return
      let active = true
      void loadMyResults().then(r => active && setResults(r)).catch(() => {})
      return () => {
        active = false
      }
    }, [isPremium]),
  )

  const now = new Date()
  const topic = topicFor(now)
  const stats = quizStats(results, now)
  const doneToday = results.find(r => r.day === localDay(now))
  const catchUp = !topic && doneThisWeek(results, now) < 5
  const title = topic
    ? t("hm_quizToday", { topic: t(`dq_topic_${topic}`) })
    : catchUp
      ? t("hm_quizCatchUp")
      : t("dq_restTitle")
  const open = () => router.push("/quiz" as any)

  return (
    <HomeCard
      label={t("dq_title")}
      emoji="📝"
      onPress={open}
      glow={doneToday || (!topic && !catchUp) ? "still" : "breathe"}
      right={free && stats.streak === 0 ? <Chip text={`🎁 ${t("hm_quizFree")}`} /> : isPremium ? (stats.streak > 0 ? <Chip text={`🔥 ${t("hm_quizStreak", { count: stats.streak })}`} /> : null) : <Chip text="★ Premium" />}
    >
      <Text style={[s.title, { color: p.theme.text }]}>{title}</Text>
      <Text style={[s.sub, { color: p.theme.textSecondary }]}>{t("hm_quizSub")}</Text>
      <View style={s.topics}>
        {WEEK_TOPICS.map(w => {
          const on = w.topic === topic
          return (
            <View key={w.day} style={[s.topic, { backgroundColor: on ? GOLD : p.tile }]}>
              <Text style={[s.topicDay, { color: on ? "#fff" : p.theme.textSecondary }]}>{t(`hijriWeekday${w.day}`)}</Text>
              <Text style={[s.topicName, { color: on ? "#fff" : p.theme.textSecondary }]} numberOfLines={1}>
                {t(`hm_topicShort_${w.topic}`)}
              </Text>
            </View>
          )
        })}
      </View>
      <View style={[s.row, { marginTop: 12 }]}>
        {doneToday ? (
          <View style={[s.doneBox, { borderColor: GOLD }]}>
            <Ionicons name="checkmark-circle" size={16} color={GOLD} />
            <Text style={[s.outlineText, { color: p.label }]}>{t("hm_quizDone", { score: doneToday.score, total: doneToday.total })}</Text>
          </View>
        ) : (
          <GoldButton text={isPremium ? t("dq_start") : t("dq_unlock")} onPress={open} icon={isPremium ? "play" : "star"} />
        )}
        {isPremium && stats.last && !doneToday ? (
          <Text style={[s.sub, { color: p.theme.textSecondary, marginLeft: 12 }]}>
            {t("hm_quizLast", { score: stats.last.score, total: stats.last.total })}
          </Text>
        ) : null}
      </View>
    </HomeCard>
  )
}

const s = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, borderRadius: 20, borderWidth: 1, padding: 16, overflow: "hidden" },
  // Glow cards keep their shadow (no clipping): a soft gold halo around the card.
  glowCard: {
    overflow: "visible",
    borderWidth: 1.2,
    ...Platform.select({
      ios: { shadowColor: GOLD, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 3 } },
      android: { elevation: 6, shadowColor: GOLD },
      default: {},
    }),
  },
  glowRim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 20, borderWidth: 1.5, borderColor: GOLD, margin: -1.2 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8, minHeight: 22 },
  label: { flex: 1, fontSize: 11.5, fontWeight: "800", letterSpacing: 1.1 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 11.5, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center" },
  title: { fontSize: 16.5, fontWeight: "800" },
  sub: { fontSize: 12.5, marginTop: 3, lineHeight: 17 },
  goldBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: GOLD, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 9 },
  goldBtnText: { color: "#fff", fontWeight: "800", fontSize: 13.5 },
  outlineBtn: { borderWidth: 1.2, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  outlineText: { fontWeight: "700", fontSize: 13.5 },
  doneBox: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1.2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  arabic: { fontFamily: "ScheherazadeNew_400Regular", fontSize: 28, lineHeight: 52, textAlign: "center", writingDirection: "rtl", marginTop: 2 },
  translit: { fontSize: 14, fontStyle: "italic", textAlign: "center", marginTop: 2 },
  meaning: { fontSize: 13, textAlign: "center", marginTop: 4, lineHeight: 18 },
  qaRow: { paddingHorizontal: 14, gap: TILE_GAP, paddingBottom: 2 },
  qaTile: { width: TILE, height: 92, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4 },
  qaEmoji: { fontSize: 30 },
  qaLabel: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  week: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  weekDay: { flex: 1, alignItems: "center", borderRadius: 12, paddingVertical: 6, marginHorizontal: 1.5 },
  weekDayOn: { backgroundColor: GOLD },
  weekName: { fontSize: 11, fontWeight: "600" },
  weekNum: { fontSize: 16, fontWeight: "800", marginTop: 2 },
  event: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 },
  eventName: { fontSize: 13.5, fontWeight: "700" },
  topics: { flexDirection: "row", gap: 5, marginTop: 12 },
  topic: { flex: 1, borderRadius: 9, paddingVertical: 5, paddingHorizontal: 4, alignItems: "center" },
  topicDay: { fontSize: 10.5, fontWeight: "600" },
  topicName: { fontSize: 10.5, fontWeight: "800", marginTop: 1 },
})
