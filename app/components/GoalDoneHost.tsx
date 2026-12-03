// The "goal complete" card: gold badge, what was finished and how long it took, a short du'a,
// and the next step (set a new goal / done).
//   <GoalDoneHost />          in the root layout (uses its own Modal)
//   <GoalDoneHost overlay />  inside another Modal (draws on top of it)
import TouchableOpacity from "@/app/components/AppPressable"
import { goalDaysTaken, registerGoalDoneHost, type GoalDoneInfo } from "@/lib/goalCelebration"
import { goalLabel, goalStreak } from "@/lib/quranGoals"
import { Ionicons } from "@expo/vector-icons"
import * as Haptics from "expo-haptics"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"

export default function GoalDoneHost({ overlay = false }: { overlay?: boolean }) {
  const { t } = useTranslation()
  const [info, setInfo] = useState<GoalDoneInfo | null>(null)
  const [anim] = useState(() => new Animated.Value(0))

  useEffect(
    () =>
      registerGoalDoneHost(next => {
        setInfo(next)
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      }),
    [],
  )
  useEffect(() => {
    if (!info) return
    anim.setValue(0)
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 6, tension: 70 }).start()
  }, [info, anim])

  if (!info) return null
  const close = () => setInfo(null)
  const goal = goalLabel(info.goal, t)
  const finished = info.kind === "finished"
  const days = goalDaysTaken(info.goal)
  const pages = info.goal.endPage - info.goal.startPage + 1
  const streak = goalStreak(info.goal)

  const card = (
    <View style={[StyleSheet.absoluteFill, styles.center]}>
      <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={close} accessibilityLabel={t("qgCel_done")} />
      <Animated.View
        style={[styles.wrap, { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }] }]}
      >
        <LinearGradient colors={[NAVY, "#2C5282"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
          <View style={styles.badgeHalo}>
            <View style={styles.badge}>
              <Ionicons name={finished ? "trophy" : "checkmark-done"} size={34} color={NAVY} />
            </View>
          </View>
          <Text style={styles.kicker}>{finished ? t("qgCel_kicker") : t("qgCel_todayKicker")}</Text>
          <Text style={styles.title}>{t("qgDoneTitle")}</Text>
          <Text style={styles.body}>
            {finished ? t("qgCel_body", { goal, count: days }) : t("qgCel_todayBody", { goal, count: streak })}
          </Text>

          {finished ? (
            <View style={styles.stats}>
              <View style={styles.stat}>
                <Text style={styles.statNum}>{pages}</Text>
                <Text style={styles.statLabel}>{t("qgCel_pages")}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.stat}>
                <Text style={styles.statNum}>{days}</Text>
                <Text style={styles.statLabel}>{t("qgCel_days")}</Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.dua}>{t("qgCel_dua")}</Text>

          {finished && info.onNewGoal ? (
            <TouchableOpacity
              style={styles.primary}
              onPress={() => {
                const next = info.onNewGoal
                close()
                setTimeout(() => next?.(), 250)
              }}
            >
              <Ionicons name="flag" size={16} color={NAVY} />
              <Text style={styles.primaryText}>{t("qgCel_next")}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={finished && info.onNewGoal ? styles.ghost : styles.primary} onPress={close}>
            <Text style={finished && info.onNewGoal ? styles.ghostText : styles.primaryText}>{t("qgCel_done")}</Text>
          </TouchableOpacity>
        </LinearGradient>
      </Animated.View>
    </View>
  )

  if (overlay) return card
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      {card}
    </Modal>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", padding: 24, zIndex: 50 },
  backdrop: { backgroundColor: "rgba(5,10,20,0.6)" },
  wrap: { width: "100%", maxWidth: 380 },
  card: { borderRadius: 26, padding: 24, paddingTop: 30, alignItems: "center", borderWidth: 1.2, borderColor: "rgba(201,168,76,0.55)" },
  badgeHalo: { width: 96, height: 96, borderRadius: 48, backgroundColor: "rgba(201,168,76,0.22)", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  kicker: { color: "#E8D5A3", fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  title: { color: "#fff", fontSize: 26, fontWeight: "900", marginTop: 4 },
  body: { color: "rgba(255,255,255,0.9)", fontSize: 15.5, lineHeight: 22, textAlign: "center", marginTop: 8 },
  stats: { flexDirection: "row", alignItems: "center", marginTop: 16, backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 16, paddingVertical: 10, paddingHorizontal: 24 },
  stat: { alignItems: "center", minWidth: 80 },
  statNum: { color: GOLD, fontSize: 24, fontWeight: "900" },
  statLabel: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: "600" },
  divider: { width: 1, height: 34, backgroundColor: "rgba(255,255,255,0.18)", marginHorizontal: 12 },
  dua: { color: "#E8D5A3", fontSize: 13.5, fontStyle: "italic", textAlign: "center", lineHeight: 20, marginTop: 16 },
  primary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GOLD, borderRadius: 24, paddingVertical: 13, alignSelf: "stretch", marginTop: 18 },
  primaryText: { color: NAVY, fontWeight: "800", fontSize: 15 },
  ghost: { alignSelf: "stretch", alignItems: "center", paddingVertical: 12, marginTop: 6 },
  ghostText: { color: "rgba(255,255,255,0.85)", fontWeight: "700", fontSize: 14.5 },
})
