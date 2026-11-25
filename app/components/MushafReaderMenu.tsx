// Reader menu for the Mushaf, like Apple Books: hidden while reading, shown with a tap on the
// middle of the page. Top: close, surah, bookmarks. Bottom: play/pause while a recitation is
// on, and the main actions (Go to, Listen, Themes & settings, Goal, About the surah).
import type { ReaderPalette } from "@/lib/mushafReader"
import { juzForPage } from "@/lib/mushafJuz"
import { Ionicons } from "@expo/vector-icons"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, Text, View } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import Svg, { Circle } from "react-native-svg"

const TOTAL = 604

export type MenuGoal = { read: number; target: number } | null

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

export type MenuAudio = { playing: boolean; title: string; subtitle: string }

export default function MushafReaderMenu({
  visible,
  topInset,
  bottomInset,
  p,
  page,
  surahLabel,
  goal,
  audio,
  onToggleAudio,
  onStopAudio,
  onClose,
  onBookmarks,
  onGoTo,
  onListen,
  onThemes,
  onGoal,
  onInfo,
}: {
  visible: boolean
  topInset: number
  bottomInset: number
  p: ReaderPalette
  page: number
  surahLabel: string
  goal: MenuGoal
  /** Recitation playing or paused: shown at the top of the bottom card. */
  audio: MenuAudio | null
  onToggleAudio: () => void
  onStopAudio: () => void
  onClose: () => void
  onBookmarks: () => void
  onGoTo: () => void
  onListen: () => void
  onThemes: () => void
  onGoal: () => void
  onInfo: () => void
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
        {audio ? (
          <View style={[s.player, { borderBottomColor: line }]}>
            <Ionicons name="headset" size={18} color={p.gold} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[s.playerTitle, { color: ink }]}>{audio.title}</Text>
              <Text numberOfLines={1} style={[s.small, { color: sub }]}>{audio.subtitle}</Text>
            </View>
            <Pressable onPress={onToggleAudio} hitSlop={10} accessibilityRole="button" accessibilityLabel={audio.playing ? t("mushafMenuPause") : t("mushafMenuPlay")} style={[s.playBtn, { backgroundColor: p.dark ? p.gold : "#1E3A5F" }]}>
              <Ionicons name={audio.playing ? "pause" : "play"} size={20} color={p.dark ? "#1E3A5F" : "#F3D27A"} />
            </Pressable>
            <Pressable onPress={onStopAudio} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("mushafMenuStop")}>
              <Ionicons name="close" size={22} color={sub} />
            </Pressable>
          </View>
        ) : null}
        <View style={s.actions}>
          <Action label={t("mushafMenuGoTo")} onPress={onGoTo} color={ink}>
            <Ionicons name="search" size={21} color={ink} />
          </Action>
          <Action label={t("mushafMenuListen")} onPress={onListen} color={ink}>
            <Ionicons name={audio ? "headset" : "headset-outline"} size={22} color={audio ? p.gold : ink} />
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
          <Action label={t("mushafMenuAboutSurah")} onPress={onInfo} color={ink}>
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
  actions: { flexDirection: "row", justifyContent: "space-between" },
  player: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 10, marginBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  playerTitle: { fontSize: 15, fontWeight: "700" },
  playBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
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
