// Admin dashboard (only for admin accounts; opened from the Me tab).
// Live numbers from the database (counts only, no names): users, active users, sign-ups,
// Premium, agencies, quiz and family finder. Pull down to refresh.
// Also a Family finder test switch: a pretend family member near you on the Maps tab.
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { amIAdmin, loadAdminStats, type AdminStats } from "@/lib/admin"
import { isFamilyDemoOn, setFamilyDemo } from "@/lib/familyDemo"
import { Ionicons } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const GREEN = "#2F855A"

async function fetchAll() {
  const admin = await amIAdmin()
  const [stats, demo] = await Promise.all([admin ? loadAdminStats() : Promise.resolve(null), isFamilyDemoOn()])
  return { admin, stats, demo }
}

export default function AdminScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [demo, setDemo] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchAll>>) => {
    setAdmin(r.admin)
    setStats(r.stats)
    setDemo(r.demo)
    setUpdatedAt(new Date())
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchAll().then(r => !cancelled && apply(r))
    return () => {
      cancelled = true
    }
  }, [apply])

  const refresh = async () => {
    setRefreshing(true)
    apply(await fetchAll())
    setRefreshing(false)
  }

  const toggleDemo = async (on: boolean) => {
    setDemo(on)
    await setFamilyDemo(on)
  }

  // ─── Small building blocks ──────────────────────────────────────────────
  const n = (v: number | undefined) => (v ?? 0).toLocaleString()
  const tile = (label: string, value: string, sub?: string, accent = NAVY) => (
    <View key={label} style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Text style={[styles.tileValue, { color: accent }]}>{value}</Text>
      <Text style={[styles.tileLabel, { color: theme.text }]}>{label}</Text>
      {sub ? <Text style={[styles.tileSub, { color: theme.textSecondary }]}>{sub}</Text> : null}
    </View>
  )
  const section = (title: string) => <Text style={[styles.section, { color: theme.textSecondary }]}>{title}</Text>

  const days = stats?.signups_14d ?? []
  const maxDay = Math.max(1, ...days)

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Admin dashboard</Text>
          <Text style={styles.sub}>{updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : "Loading…"}</Text>
        </View>
      </View>

      {admin === null ? (
        <ActivityIndicator color={GOLD} style={{ marginTop: 40 }} />
      ) : !admin ? (
        <Text style={[styles.note, { color: theme.text }]}>This page is only for UmrahConnect admins.</Text>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={GOLD} />}
        >
          {!stats ? (
            <Text style={[styles.note, { color: theme.text }]}>
              Numbers could not load. Run the app_admin_stats SQL in Supabase, then pull down to refresh.
            </Text>
          ) : (
            <>
              {/* ─── Users ─── */}
              {section("Users")}
              <View style={[styles.hero, { backgroundColor: NAVY }]}>
                <Text style={styles.heroValue}>{n(stats.users_total)}</Text>
                <Text style={styles.heroLabel}>accounts in total</Text>
                <View style={styles.heroRow}>
                  <Text style={styles.heroSmall}>+{n(stats.users_today)} today</Text>
                  <Text style={styles.heroSmall}>+{n(stats.users_7d)} this week</Text>
                  <Text style={styles.heroSmall}>+{n(stats.users_30d)} in 30 days</Text>
                </View>
              </View>
              <View style={styles.grid}>
                {tile("Active today", n(stats.active_today), "opened the app", GREEN)}
                {tile("Active 7 days", n(stats.active_7d), undefined, GREEN)}
                {tile("Active 30 days", n(stats.active_30d), undefined, GREEN)}
                {tile("Phones with notifications", n(stats.push_devices))}
              </View>

              {/* ─── Sign-ups chart ─── */}
              {section("Sign-ups, last 14 days")}
              <View style={[styles.chart, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.bars}>
                  {days.map((v, i) => (
                    <View key={i} style={styles.barCol}>
                      <Text style={[styles.barNum, { color: theme.textSecondary }]}>{v || ""}</Text>
                      <View style={[styles.bar, { height: 6 + (v / maxDay) * 110, backgroundColor: i === days.length - 1 ? GOLD : NAVY }]} />
                    </View>
                  ))}
                </View>
                <View style={styles.rowBetween}>
                  <Text style={[styles.tileSub, { color: theme.textSecondary }]}>14 days ago</Text>
                  <Text style={[styles.tileSub, { color: theme.textSecondary }]}>Today</Text>
                </View>
              </View>

              {/* ─── Phones and countries ─── */}
              {section("Phones (last 30 days)")}
              <View style={styles.grid}>
                {Object.entries(stats.platforms ?? {}).map(([p, v]) => tile(p === "ios" ? "iPhone" : p === "android" ? "Android" : p, n(v)))}
              </View>
              {section("Top countries")}
              <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border }]}>
                {(stats.top_countries ?? []).map(c => (
                  <View key={c.country} style={styles.listRow}>
                    <Text style={[styles.listName, { color: theme.text }]}>{c.country}</Text>
                    <Text style={[styles.listValue, { color: NAVY }]}>{n(c.n)}</Text>
                  </View>
                ))}
              </View>

              {/* ─── Premium ─── */}
              {section("Premium")}
              <View style={styles.grid}>
                {tile("Premium now", n(stats.premium_active), undefined, GOLD)}
                {tile("App Store / Play", n(stats.premium_store))}
                {tile("Website", n(stats.premium_web))}
              </View>

              {/* ─── Agencies ─── */}
              {section("Agencies")}
              <View style={styles.grid}>
                {tile("Live agencies", n(stats.agencies_live), `${n(stats.agencies_featured)} Featured`, GREEN)}
                {tile("Ready to verify", n(stats.agencies_ready), "all documents in", GOLD)}
                {tile("Pending", n(stats.agencies_pending), "incl. unfinished")}
                {tile("All agencies", n(stats.agencies_total))}
                {tile("Pilgrims brought", n(stats.pilgrims_referred))}
                {tile("Commission to pay", `$${Number(stats.commission_pending ?? 0).toFixed(2)}`)}
              </View>

              {/* ─── Engagement ─── */}
              {section("Quiz & family")}
              <View style={styles.grid}>
                {tile("Quiz today", n(stats.quiz_today))}
                {tile("Quiz 7 days", n(stats.quiz_7d))}
                {tile("Family links", n(stats.family_links))}
                {tile("Sharing now", n(stats.family_sharing_now), "last 30 min", GREEN)}
                {tile("SOS (24 h)", n(stats.family_sos_24h), undefined, "#C0392B")}
              </View>
            </>
          )}

          {/* ─── Family finder test (this phone only) ─── */}
          {section("Test the Family finder")}
          <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border, padding: 14 }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[styles.listName, { color: theme.text, fontWeight: "800" }]}>Pretend family member</Text>
                <Text style={[styles.tileSub, { color: theme.textSecondary, marginTop: 3 }]}>
                  Shows &quot;Test&quot; walking around you on the Maps tab (pin, distance, family card). Only on this phone, nothing is sent.
                </Text>
              </View>
              <Switch value={demo} onValueChange={toggleDemo} trackColor={{ true: GOLD }} />
            </View>
            <TouchableOpacity style={styles.btn} onPress={() => router.push("/(tabs)/maps" as any)}>
              <Ionicons name="map" size={16} color={NAVY} />
              <Text style={styles.btnText}>Open the Maps tab</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.border }]} onPress={() => router.push("/family" as any)}>
              <Ionicons name="people" size={16} color={NAVY} />
              <Text style={styles.btnText}>Open Family finder (real test with 2 phones)</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { backgroundColor: NAVY, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  title: { color: "#fff", fontSize: 20, fontWeight: "800" },
  sub: { color: GOLD, fontSize: 12, marginTop: 2 },
  note: { padding: 24, fontSize: 15, lineHeight: 21, textAlign: "center" },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginTop: 20, marginBottom: 8 },
  hero: { borderRadius: 20, padding: 18, marginBottom: 10 },
  heroValue: { color: "#fff", fontSize: 40, fontWeight: "800" },
  heroLabel: { color: "rgba(255,255,255,0.8)", fontSize: 14 },
  heroRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 },
  heroSmall: { color: GOLD, fontWeight: "700", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "48%", flexGrow: 1, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  tileValue: { fontSize: 24, fontWeight: "800" },
  tileLabel: { fontSize: 13.5, fontWeight: "600", marginTop: 2 },
  tileSub: { fontSize: 11.5, marginTop: 1 },
  chart: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  bars: { flexDirection: "row", alignItems: "flex-end", height: 140, gap: 4 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  barNum: { fontSize: 9, marginBottom: 2 },
  bar: { width: "100%", borderRadius: 4 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  list: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  listRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10 },
  listName: { fontSize: 14.5 },
  listValue: { fontSize: 14.5, fontWeight: "800" },
  btn: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: GOLD, borderRadius: 12, padding: 12, marginTop: 12 },
  btnText: { color: NAVY, fontWeight: "800", fontSize: 13.5 },
})
