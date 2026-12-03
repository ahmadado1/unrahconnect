// "Goal complete" celebration card (Quran goals).
// Drawn by <GoalDoneHost /> (one in the root layout, one inside the goal sheet). The newest
// host on screen shows it. If none is mounted, a simple system alert is shown instead.
import i18n from "@/i18n"
import { Alert } from "react-native"
import { goalLabel, goalStreak, type QuranGoal } from "./quranGoals"

export type GoalDoneInfo = {
  kind: "finished" | "today"
  goal: QuranGoal
  /** Shows a "Set a new goal" button that runs this (e.g. opens the goal sheet). */
  onNewGoal?: () => void
}
type Host = (info: GoalDoneInfo) => void
const hosts: Host[] = []

export function registerGoalDoneHost(host: Host) {
  hosts.push(host)
  return () => {
    const i = hosts.lastIndexOf(host)
    if (i >= 0) hosts.splice(i, 1)
  }
}

/** Whole days from the goal's start to its finish (at least 1). */
export function goalDaysTaken(goal: QuranGoal, now = new Date()) {
  const [y, m, d] = goal.startDate.split("-").map(Number)
  const start = new Date(y, (m || 1) - 1, d || 1).getTime()
  const end = goal.completedAt ? new Date(goal.completedAt) : now
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime()
  return Math.max(1, Math.round((endDay - start) / 86400000) + 1)
}

/** Show the card for a finished goal, or for a daily goal done today. */
export function showGoalDone(info: GoalDoneInfo) {
  const host = hosts[hosts.length - 1]
  if (host) return host(info)
  const t = i18n.t.bind(i18n)
  const goal = goalLabel(info.goal, t)
  Alert.alert(
    t("qgDoneTitle"),
    info.kind === "finished"
      ? t("qgCel_body", { goal, count: goalDaysTaken(info.goal) })
      : t("qgCel_todayBody", { goal, count: goalStreak(info.goal) }),
  )
}
