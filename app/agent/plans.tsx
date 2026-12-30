// Agency plans screen (in-app purchase through Apple / Google).
// Listed or Featured, Monthly or 3 months, with the store's real local prices.
// Subscribe opens Apple's / Google's own payment sheet; right after paying the agency is
// synced on the server (lib/agencyPlans.ts) so it shows in Find an Agent straight away.
// Only for approved agencies (active or expired). Pending / suspended agencies see a note instead.
// No website prices or payment links here (store rules).
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import {
  agencyPlansOpen,
  buyAgencyPlan,
  currentAgencyTier,
  lastAgencyPlansProblem,
  loadAgencyPlans,
  restoreAgencyPlan,
  type AgencyLength,
  type AgencyPlanOption,
  type AgencyTier,
} from "@/lib/agencyPlans"
import { getMyAgentProfile, type AgentProfile } from "@/lib/agents"
import { manageSubscription } from "@/lib/purchases"
import { Ionicons } from "@expo/vector-icons"
import { LinearGradient } from "expo-linear-gradient"
import { useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const GREEN = "#2F855A"

// What each plan gives (Featured includes everything in Listed).
const FEATURES: Record<AgencyTier, string[]> = {
  featured: ["ap_f_top", "ap_f_badge", "ap_f_dash", "ap_f_track", "ap_f_ann"],
  listed: ["ap_f_listed", "ap_f_dash", "ap_f_track"],
}

/** How much cheaper 3 months is than paying monthly 3 times (from real store prices). */
function savePct(plans: AgencyPlanOption[], tier: AgencyTier) {
  const m = plans.find(p => p.tier === tier && p.length === "monthly")
  const q = plans.find(p => p.tier === tier && p.length === "3months")
  if (!m || !q || !m.amount || !q.amount || m.currency !== q.currency) return 0
  const pct = Math.round((1 - q.amount / (m.amount * 3)) * 100)
  return pct >= 3 ? pct : 0
}

/** The agency, the 4 store plans with local prices, and the plan this store account has now. */
async function fetchAll() {
  const open = await agencyPlansOpen()
  const [profile, list, now] = await Promise.all([
    getMyAgentProfile().catch(() => null),
    // Founding offer (plans switched off): nothing to buy, so don't ask the store.
    open ? loadAgencyPlans() : Promise.resolve([] as AgencyPlanOption[]),
    open ? currentAgencyTier() : Promise.resolve(null),
  ])
  return { open, profile, list, now }
}

export default function AgencyPlansScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const { t } = useTranslation()

  const [agent, setAgent] = useState<AgentProfile | null>(null)
  const [plans, setPlans] = useState<AgencyPlanOption[] | null>(null) // null = still loading
  const [current, setCurrent] = useState<AgencyTier | null>(null)
  const [length, setLength] = useState<AgencyLength>("monthly")
  const [tier, setTier] = useState<AgencyTier>("featured")
  const [busy, setBusy] = useState<"" | "buy" | "restore">("")
  const [open, setOpen] = useState(true) // false = founding offer: free for the first 100 agencies

  // ─── Load the agency, the store prices and the plan the account has now ──
  const apply = useCallback((r: Awaited<ReturnType<typeof fetchAll>>) => {
    setOpen(r.open)
    setAgent(r.profile)
    setPlans(r.list)
    setCurrent(r.now)
    if (r.now) setTier(r.now)
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchAll().then(r => {
      if (!cancelled) apply(r)
    })
    return () => {
      cancelled = true
    }
  }, [apply])

  const retry = () => {
    setPlans(null)
    fetchAll().then(apply)
  }

  const status = String(agent?.status || "pending").toLowerCase()
  // Approved agencies only: "active" (listed or free) or "expired" (needs to pay again).
  const canBuy = status === "active" || status === "expired"
  const chosen = plans?.find(p => p.tier === tier && p.length === length) ?? null
  const planName = (x: AgencyTier) => (x === "featured" ? t("ap_featured") : t("ap_listed"))

  // ─── Buy ────────────────────────────────────────────────────────────────
  const buy = async () => {
    if (!chosen || busy) return
    setBusy("buy")
    const result = await buyAgencyPlan(chosen)
    setBusy("")
    if (result === "cancelled") return
    if (result === "ok") {
      Alert.alert(t("ap_doneTitle"), t("ap_doneBody", { plan: planName(chosen.tier) }), [
        { text: "OK", onPress: () => router.back() },
      ])
    } else {
      Alert.alert(t("ap_fail"))
    }
  }

  // ─── Restore (Apple requires this button) ───────────────────────────────
  const restore = async () => {
    if (busy) return
    setBusy("restore")
    const found = await restoreAgencyPlan()
    setBusy("")
    if (found) {
      setCurrent(found)
      setTier(found)
      Alert.alert(t("ap_restored"))
    } else {
      Alert.alert(t("ap_restoreNone"))
    }
  }

  // ─── One plan card ──────────────────────────────────────────────────────
  const card = (x: AgencyTier) => {
    const p = plans?.find(o => o.tier === x && o.length === length)
    if (!p) return null
    const selected = tier === x
    const pct = length === "3months" ? savePct(plans ?? [], x) : 0
    return (
      <TouchableOpacity
        key={x}
        onPress={() => setTier(x)}
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: selected ? GOLD : theme.border, borderWidth: selected ? 2.5 : 1 },
        ]}
      >
        {x === "featured" ? (
          <View style={styles.popular}>
            <Text style={styles.popularText}>{t("ap_popular")}</Text>
          </View>
        ) : null}
        <View style={styles.cardTop}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
            <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={20} color={selected ? GOLD : theme.textSecondary} />
            <Text style={[styles.planName, { color: theme.text }]}>
              {x === "featured" ? "★ " : ""}
              {planName(x)}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[styles.price, { color: theme.text }]}>{p.price}</Text>
            <Text style={[styles.per, { color: theme.textSecondary }]}>{length === "monthly" ? t("ap_perMonth") : t("ap_per3")}</Text>
          </View>
        </View>
        {pct ? <Text style={styles.save}>{t("ap_save", { pct })}</Text> : null}
        {current === x ? <Text style={styles.currentTag}>{t("ap_current", { plan: planName(x) })}</Text> : null}
        <View style={{ marginTop: 10, gap: 6 }}>
          {FEATURES[x].map(key => (
            <View key={key} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <Ionicons name="checkmark" size={16} color={GREEN} style={{ marginTop: 1 }} />
              <Text style={[styles.feature, { color: theme.text }]}>{t(key)}</Text>
            </View>
          ))}
        </View>
      </TouchableOpacity>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        {/* ─── Header ─────────────────────────────────────────────────── */}
        <LinearGradient colors={[NAVY, "#0b1d33"]} style={[styles.hero, { paddingTop: insets.top + 10 }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Ionicons name="business" size={38} color={GOLD} style={{ alignSelf: "center" }} />
          <Text style={styles.heroTitle}>{t("ap_title")}</Text>
          <Text style={styles.heroSub}>{t("ap_sub")}</Text>
        </LinearGradient>

        {plans === null ? (
          <ActivityIndicator color={GOLD} style={{ marginTop: 40 }} />
        ) : !open ? (
          // ─── Founding offer: first 100 agencies are free ($0) ─────────
          <>
            <View style={[styles.note, { backgroundColor: theme.card, borderColor: GREEN }]}>
              <Ionicons name="gift-outline" size={22} color={GREEN} />
              <Text style={[styles.noteText, { color: theme.text }]}>{t("ap_foundingBody")}</Text>
            </View>
            {(["featured", "listed"] as AgencyTier[]).map(x => (
              <View key={x} style={[styles.card, { backgroundColor: theme.card, borderColor: x === "featured" ? GOLD : theme.border, borderWidth: x === "featured" ? 2.5 : 1 }]}>
                <View style={styles.cardTop}>
                  <Text style={[styles.planName, { color: theme.text }]}>
                    {x === "featured" ? "★ " : ""}
                    {planName(x)}
                  </Text>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.price, { color: GREEN }]}>$0</Text>
                    <Text style={[styles.per, { color: theme.textSecondary }]}>{t("ap_foundingTag")}</Text>
                  </View>
                </View>
                <View style={{ marginTop: 10, gap: 6 }}>
                  {FEATURES[x].map(key => (
                    <View key={key} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                      <Ionicons name="checkmark" size={16} color={GREEN} style={{ marginTop: 1 }} />
                      <Text style={[styles.feature, { color: theme.text }]}>{t(key)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </>
        ) : !canBuy ? (
          // ─── Not approved yet / suspended ─────────────────────────────
          <View style={[styles.note, { backgroundColor: theme.card, borderColor: GOLD }]}>
            <Ionicons name="time-outline" size={20} color={GOLD} />
            <Text style={[styles.noteText, { color: theme.text }]}>
              {status === "suspended" ? t("ap_suspended") : t("ap_notReady")}
            </Text>
          </View>
        ) : !plans.length ? (
          // ─── Store not reachable ──────────────────────────────────────
          <View style={{ alignItems: "center", padding: 24, gap: 12 }}>
            <Text style={[styles.noteText, { color: theme.text, textAlign: "center" }]}>{t("ap_unavailable")}</Text>
            <TouchableOpacity style={styles.retry} onPress={retry}>
              <Text style={styles.retryText}>{t("ap_retry")}</Text>
            </TouchableOpacity>
            {lastAgencyPlansProblem ? <Text style={styles.debug}>{lastAgencyPlansProblem}</Text> : null}
          </View>
        ) : (
          <>
            {/* ─── Monthly / 3 months switch ───────────────────────────── */}
            <View style={[styles.toggle, { backgroundColor: theme.border }]}>
              {(["monthly", "3months"] as AgencyLength[]).map(l => (
                <TouchableOpacity
                  key={l}
                  onPress={() => setLength(l)}
                  style={[styles.toggleBtn, length === l && { backgroundColor: theme.card }]}
                >
                  <Text style={[styles.toggleText, { color: length === l ? theme.text : theme.textSecondary }]}>
                    {l === "monthly" ? t("ap_monthly") : t("ap_3months")}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {card("featured")}
            {card("listed")}

            {/* ─── Subscribe ────────────────────────────────────────────── */}
            <TouchableOpacity onPress={buy} disabled={!chosen || !!busy} style={{ marginHorizontal: 16, marginTop: 6 }}>
              <LinearGradient colors={[GOLD, "#e2c46c"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.cta}>
                {busy === "buy" ? (
                  <ActivityIndicator color={NAVY} />
                ) : (
                  <Text style={styles.ctaText}>{t("ap_continue", { plan: planName(tier) })}</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
            <Text style={[styles.small, { color: theme.textSecondary }]}>{t("ap_renews")}</Text>
          </>
        )}

        {/* ─── Restore / manage / legal (Apple requires these) ─────────── */}
        <View style={styles.links}>
          {open ? (
            <TouchableOpacity onPress={restore} disabled={!!busy}>
              <Text style={styles.link}>{busy === "restore" ? "…" : t("ap_restore")}</Text>
            </TouchableOpacity>
          ) : null}
          {current ? (
            <TouchableOpacity onPress={() => void manageSubscription()}>
              <Text style={styles.link}>{t("ap_manage")}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => router.push("/terms" as any)}>
            <Text style={styles.link}>{t("pw_terms")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/privacy" as any)}>
            <Text style={styles.link}>{t("pw_privacy")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 24, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, marginBottom: 16 },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", marginBottom: 4 },
  heroTitle: { color: "#fff", fontSize: 24, fontWeight: "800", textAlign: "center", marginTop: 8 },
  heroSub: { color: "rgba(255,255,255,0.85)", fontSize: 14, textAlign: "center", marginTop: 6, lineHeight: 20 },
  toggle: { flexDirection: "row", marginHorizontal: 16, marginBottom: 18, borderRadius: 14, padding: 4 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: "center" },
  toggleText: { fontWeight: "700", fontSize: 15 },
  card: { marginHorizontal: 16, marginBottom: 16, borderRadius: 20, padding: 18 },
  popular: { position: "absolute", top: -12, right: 16, backgroundColor: GOLD, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  popularText: { color: "#0b1d33", fontWeight: "800", fontSize: 11 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  planName: { fontSize: 19, fontWeight: "800" },
  price: { fontSize: 21, fontWeight: "800" },
  per: { fontSize: 12 },
  save: { color: GREEN, fontWeight: "700", fontSize: 13, marginTop: 4 },
  currentTag: { color: GOLD, fontWeight: "700", fontSize: 13, marginTop: 4 },
  feature: { fontSize: 14.5, flex: 1, lineHeight: 20 },
  cta: { borderRadius: 16, paddingVertical: 16, alignItems: "center" },
  ctaText: { color: "#0b1d33", fontWeight: "800", fontSize: 17 },
  small: { fontSize: 12.5, textAlign: "center", marginTop: 10, marginHorizontal: 24 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 18, marginTop: 18, paddingHorizontal: 16 },
  link: { color: GOLD, fontWeight: "600", fontSize: 13 },
  note: { flexDirection: "row", gap: 10, margin: 16, padding: 16, borderRadius: 16, borderWidth: 1, alignItems: "center" },
  noteText: { fontSize: 15, flex: 1, lineHeight: 21 },
  retry: { backgroundColor: GOLD, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 10 },
  retryText: { color: NAVY, fontWeight: "800" },
  debug: { color: "#999", fontSize: 11, textAlign: "center" },
})
