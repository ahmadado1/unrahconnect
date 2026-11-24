// Reader menu for the Mushaf, like Apple Books: hidden while reading, shown with a tap on the
// middle of the page. Top: close, surah, bookmarks. Bottom: page slider and the main actions
// (Contents, Listen, Themes & settings, Goal, About this surah).
import type { ReaderPalette } from "@/lib/mushafReader"
import { toArabicIndic } from "@/lib/mushafFontSize"
import { JUZ_START_PAGES, juzForPage } from "@/lib/mushafJuz"
import { Ionicons } from "@expo/vector-icons"
import * as Haptics from "expo-haptics"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import Svg, { Circle } from "react-native-svg"

const TOTAL = 604

export type MenuGoal = { read: number; target: number } | null

function pagesLeftInJuz(page: number) {
  const juz = juzForPage(page)
  const next = juz < 30 ? JUZ_START_PAGES[juz] : TOTAL + 1
  return { juz, left: Math.max(0, next - 1 - page) }
}

function IconButton({ icon, onPress, label, filled, p }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; filled?: boolean; p: ReaderPalette }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.circle, { backgroundColor: filled ? p.band : p.dark ? "rgba(255,255,255,0.1)" : "rgba(30,58,95,0.09)" }, pressed && s.pressed]}
    >
      <Ionicons name={icon} size={18} color={filled ? "#F3D27A" : p.dark ? "#F3EDDF" : "#1E3A5F"} />
    </Pressable>
  )
}

function Action({ children, label, onPress, color }: { children: ReactNode; label: string; onPress: () => void; color: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.action, pressed && s.pressed]}>
      <View style={s.actionIcon}>{children}</View>
      <Text numberOfLines={1} style={[s.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  )
}

function GoalRing({ read, target, color, track }: { read: number; target: number; color: string; track: string }) {
  const r = 9
  const c = 2 * Math.PI * r
  const f = target > 0 ? Math.min(1, read / target) : 0
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={r} fill="none" stroke={track} strokeWidth={3} />
      <Circle
        cx={12}
        cy={12}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={`${c * f} ${c}`}
        transform="rotate(-90 12 12)"
      />
    </Svg>
  )
}

/** Page slider. Page 1 is on the right, as in an Arabic Mushaf. */
function PageSlider({ page, onSeek, p, nameFor }: { page: number; onSeek: (page: number) => void; p: ReaderPalette; nameFor: (page: number) => string }) {
  const { t } = useTranslation()
  const [width, setWidth] = useState(0)
  const [drag, setDrag] = useState<number | null>(null)
  const shown = drag ?? page
  const pageAt = (x: number) => {
    if (width <= 0) return page
    const f = Math.min(1, Math.max(0, (width - x) / width))
    return Math.round(1 + f * (TOTAL - 1))
  }
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin(e => setDrag(pageAt(e.x)))
    .onUpdate(e => {
      const next = pageAt(e.x)
      setDrag(prev => {
        if (prev !== next && next % 20 === 0) Haptics.selectionAsync().catch(() => {})
        return next
      })
    })
    .onEnd(e => onSeek(pageAt(e.x)))
    .onFinalize(() => setDrag(null))

  const frac = (shown - 1) / (TOTAL - 1)
  const { juz, left } = pagesLeftInJuz(shown)
  const ink = p.dark ? "#F3EDDF" : "#1E3A5F"
  const sub = p.dark ? "rgba(243,237,223,0.65)" : "#6B7280"
  return (
    <View>
      <View style={s.sliderInfo}>
        <Text style={[s.small, { color: sub }]} numberOfLines={1}>
          {drag != null
            ? nameFor(shown)
            : left > 0
              ? t("mushafMenuPagesLeftJuz", { count: left, juz })
              : t("mushafMenuLastPageJuz", { juz })}
        </Text>
        <Text style={[s.small, s.bold, { color: ink }]}>{t("quranPage", { number: toArabicIndic(shown) })}</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View style={s.trackArea} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
          <View style={[s.track, { backgroundColor: p.dark ? "rgba(255,255,255,0.15)" : "rgba(30,58,95,0.15)" }]} />
          <View style={[s.track, { left: undefined, right: 0, width: `${frac * 100}%`, backgroundColor: p.dark ? p.gold : "#1E3A5F" }]} />
          <View style={[s.thumb, { right: Math.max(0, frac * (width - 20)), transform: [{ scale: drag != null ? 1.2 : 1 }] }]} />
        </View>
      </GestureDetector>
    </View>
  )
}

export default function MushafReaderMenu({
  visible,
  topInset,
  bottomInset,
  p,
  page,
  surahLabel,
  nameFor,
  goal,
  onClose,
  onBookmarks,
  onContents,
  onListen,
  onThemes,
  onGoal,
  onInfo,
  onSeek,
}: {
  visible: boolean
  topInset: number
  bottomInset: number
  p: ReaderPalette
  page: number
  surahLabel: string
  nameFor: (page: number) => string
  goal: MenuGoal
  onClose: () => void
  onBookmarks: () => void
  onContents: () => void
  onListen: () => void
  onThemes: () => void
  onGoal: () => void
  onInfo: () => void
  onSeek: (page: number) => void
}) {
  const { t } = useTranslation()
  if (!visible) return null
  const glass = p.dark ? "rgba(18,31,51,0.94)" : "rgba(251,246,234,0.96)"
  const ink = p.dark ? "#F3EDDF" : "#1E3A5F"
  const sub = p.dark ? "rgba(243,237,223,0.65)" : "#6B7280"
  const line = p.dark ? "rgba(196,164,90,0.35)" : "rgba(30,58,95,0.12)"
  const juz = juzForPage(page)
  return (
    <>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={[s.top, { paddingTop: topInset + 6, backgroundColor: glass, borderBottomColor: line }]}>
        <IconButton icon="close" onPress={onClose} label={t("mushafMenuClose")} p={p} />
        <View style={s.titleBox}>
          <Text numberOfLines={1} style={[s.title, { color: ink }]}>{surahLabel}</Text>
          <Text numberOfLines={1} style={[s.small, { color: sub }]}>
            {t("quranJuz", { number: juz })} · {t("mushafMenuPageOf", { page, total: TOTAL })}
          </Text>
        </View>
        <IconButton icon="bookmark" onPress={onBookmarks} label={t("mushafMenuBookmarks")} filled p={p} />
      </Animated.View>

      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(160)}
        style={[s.bottom, { bottom: bottomInset + 10, backgroundColor: glass, borderColor: line }]}
      >
        <PageSlider page={page} onSeek={onSeek} p={p} nameFor={nameFor} />
        <View style={s.actions}>
          <Action label={t("mushafMenuContents")} onPress={onContents} color={ink}>
            <Ionicons name="list" size={22} color={ink} />
          </Action>
          <Action label={t("mushafMenuListen")} onPress={onListen} color={ink}>
            <Ionicons name="headset-outline" size={22} color={ink} />
          </Action>
          <Action label={t("mushafMenuThemes")} onPress={onThemes} color={ink}>
            <Text style={[s.aa, { color: ink }]}>Aa</Text>
          </Action>
          <Action
            label={goal ? t("mushafMenuGoalToday", { read: goal.read, target: goal.target }) : t("mushafMenuGoal")}
            onPress={onGoal}
            color={ink}
          >
            {goal ? (
              <GoalRing read={goal.read} target={goal.target} color={p.gold} track={line} />
            ) : (
              <Ionicons name="flag-outline" size={21} color={ink} />
            )}
          </Action>
          <Action label={t("mushafMenuAbout")} onPress={onInfo} color={ink}>
            <Ionicons name="information-circle-outline" size={23} color={ink} />
          </Action>
        </View>
      </Animated.View>
    </>
  )
}

/** One-time hint the first time the reader opens. */
export function MushafTapHint({ visible, p, bottomInset }: { visible: boolean; p: ReaderPalette; bottomInset: number }) {
  const { t } = useTranslation()
  if (!visible) return null
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.duration(220)}
      exiting={FadeOut.duration(220)}
      style={[s.hint, { bottom: bottomInset + 40, backgroundColor: p.dark ? "rgba(243,237,223,0.95)" : "rgba(30,58,95,0.94)" }]}
    >
      <Ionicons name="hand-left-outline" size={16} color={p.dark ? "#1E3A5F" : "#F3D27A"} />
      <Text style={[s.hintText, { color: p.dark ? "#1E3A5F" : "#fff" }]}>{t("mushafTapHint")}</Text>
    </Animated.View>
  )
}

const s = StyleSheet.create({
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  titleBox: { flex: 1, alignItems: "center" },
  title: { fontSize: 18, fontWeight: "700" },
  circle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  bottom: {
    position: "absolute",
    left: 12,
    right: 12,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  sliderInfo: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  small: { fontSize: 12, flexShrink: 1 },
  bold: { fontWeight: "700" },
  trackArea: { height: 30, justifyContent: "center" },
  track: { position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2 },
  thumb: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  action: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 4 },
  actionIcon: { height: 26, alignItems: "center", justifyContent: "center" },
  actionLabel: { fontSize: 11, fontWeight: "600" },
  aa: { fontSize: 19, fontWeight: "700", fontFamily: undefined },
  hint: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    maxWidth: "88%",
  },
  hintText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
})
