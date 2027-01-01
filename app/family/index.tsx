// Family finder (main screen).
// Two halves:
//   1. "Find my family" (Premium): add a family member with a code, see them, open the map.
//   2. "Share my location" (free): type a code from family, switch Trip mode on, SOS button,
//      and see / stop who can find you.
import TouchableOpacity from "@/app/components/AppPressable"
import PremiumUpsellCard from "@/app/components/PremiumUpsellCard"
import { useTheme } from "@/context/themeContext"
import {
  acceptInvite,
  agoText,
  createInvite,
  isLive,
  isSosActive,
  isTripModeOn,
  loadFamily,
  reportNow,
  sendFamilyAlert,
  startTripMode,
  stopLink,
  stopTripMode,
  type FamilyData,
} from "@/lib/family"
import { usePremium } from "@/lib/premium"
import { supabase } from "@/lib/supabase"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, Linking, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const RED = "#E53E3E"
const GREEN = "#2F855A"

export default function FamilyScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const { t } = useTranslation()
  const { isPremium } = usePremium()
  const params = useLocalSearchParams<{ code?: string }>()

  const [loggedIn, setLoggedIn] = useState(true)
  const [data, setData] = useState<FamilyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [invite, setInvite] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [code, setCode] = useState(typeof params.code === "string" ? params.code.toUpperCase() : "")
  const [tripOn, setTripOn] = useState(false)

  const refresh = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession()
    setLoggedIn(Boolean(s.session))
    if (!s.session) {
      setLoading(false)
      return
    }
    const [d, on] = await Promise.all([loadFamily(), isTripModeOn()])
    setData(d)
    setTripOn(on)
    setLoading(false)
  }, [])

  // Load when the screen opens, and every 20 s while it is open (fresh "updated" times).
  useFocusEffect(
    useCallback(() => {
      void refresh()
      const id = setInterval(() => void refresh(), 20000)
      return () => clearInterval(id)
    }, [refresh]),
  )

  // Opened from "X is looking for you": send my spot straight away.
  useEffect(() => {
    void isTripModeOn().then(on => on && reportNow())
  }, [])

  // ─── actions ──────────────────────────────────────────────────────────────
  const makeInvite = async () => {
    setBusy("invite")
    const c = await createInvite()
    setBusy(null)
    if (!c) return Alert.alert(t("fam_errorTitle"), t("fam_error"))
    setInvite(c)
  }

  const shareInvite = () => {
    if (!invite) return
    void Share.share({ message: t("fam_shareMsg", { code: invite, link: `https://www.myumrahconnect.com/get` }) })
  }

  const join = async () => {
    const c = code.trim().toUpperCase()
    if (c.length < 6) return
    setBusy("join")
    const r = await acceptInvite(c)
    setBusy(null)
    if (!r.ok) {
      const msg = r.reason === "expired" ? t("fam_codeExpired") : r.reason === "own" ? t("fam_codeOwn") : r.reason === "invalid" ? t("fam_codeInvalid") : t("fam_error")
      return Alert.alert(t("fam_errorTitle"), msg)
    }
    setCode("")
    await refresh()
    Alert.alert(t("fam_joinedTitle", { name: r.watcher }), t("fam_joinedBody"), [
      { text: t("fam_later"), style: "cancel" },
      { text: t("fam_tripOn"), onPress: () => void toggleTrip(true) },
    ])
  }

  // Google Play rule: explain background location in the app BEFORE the phone asks for permission.
  const toggleTrip = async (on: boolean) => {
    if (on) {
      const agreed = await new Promise<boolean>(resolve =>
        Alert.alert(t("fam_discTitle"), t("fam_discBody"), [
          { text: t("fam_discNo"), style: "cancel", onPress: () => resolve(false) },
          { text: t("fam_discYes"), onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) }),
      )
      if (!agreed) return
    }
    setBusy("trip")
    if (on) {
      const r = await startTripMode()
      if (r === "no-permission") {
        Alert.alert(t("fam_permTitle"), t("fam_permBody"), [
          { text: t("fam_later"), style: "cancel" },
          { text: t("fam_openSettings"), onPress: () => void Linking.openSettings() },
        ])
      } else if (r === "no-background") {
        Alert.alert(t("fam_alwaysTitle"), t("fam_alwaysBody"), [
          { text: t("fam_later"), style: "cancel" },
          { text: t("fam_openSettings"), onPress: () => void Linking.openSettings() },
        ])
      } else if (r === "error") {
        Alert.alert(t("fam_errorTitle"), t("fam_error"))
      }
    } else {
      await stopTripMode()
    }
    setTripOn(await isTripModeOn())
    setBusy(null)
  }

  const sos = () => {
    Alert.alert(t("fam_sosTitle"), t("fam_sosConfirm"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("fam_sosSend"),
        style: "destructive",
        onPress: async () => {
          setBusy("sos")
          const r = await sendFamilyAlert("sos")
          setBusy(null)
          Alert.alert(r.ok ? t("fam_sosSentTitle") : t("fam_errorTitle"), r.ok ? t("fam_sosSent") : t("fam_error"))
        },
      },
    ])
  }

  const remove = (linkId: string, name: string, watcherSide: boolean) => {
    Alert.alert(watcherSide ? t("fam_removeTitle", { name }) : t("fam_stopTitle", { name }), watcherSide ? t("fam_removeBody") : t("fam_stopBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: watcherSide ? t("fam_remove") : t("fam_stop"),
        style: "destructive",
        onPress: async () => {
          await stopLink(linkId)
          await refresh()
          // Nobody can see me any more: no need to keep sending.
          const d = await loadFamily()
          if (d && d.watchers.length === 0 && (await isTripModeOn())) await toggleTrip(false)
        },
      },
    ])
  }

  // ─── pieces ───────────────────────────────────────────────────────────────
  const card = [styles.card, { backgroundColor: theme.card, borderColor: theme.border }]
  const muted = { color: theme.textSecondary }

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{t("fam_title")}</Text>
        <Text style={styles.headerSub}>{t("fam_subtitle")}</Text>
      </View>
      <Ionicons name="people" size={26} color={GOLD} />
    </View>
  )

  if (!loggedIn) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        {header}
        <View style={styles.body}>
          <View style={[...card, { alignItems: "center" }]}>
            <Ionicons name="people-circle" size={56} color={GOLD} />
            <Text style={[styles.h2, { color: theme.text, textAlign: "center" }]}>{t("fam_introTitle")}</Text>
            <Text style={[styles.p, muted, { textAlign: "center" }]}>{t("fam_loginBody")}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.push("/auth/login" as any)}>
              <Text style={styles.primaryText}>{t("login")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    )
  }

  const watching = data?.watching ?? []
  const watchers = data?.watchers ?? []
  const canWatch = isPremium || Boolean(data?.premium)

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      {header}
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
        {/* Intro */}
        <View style={[styles.intro]}>
          <Text style={styles.introTitle}>{t("fam_introTitle")}</Text>
          <Text style={styles.introBody}>{t("fam_introBody")}</Text>
        </View>

        {loading ? <ActivityIndicator color={GOLD} style={{ marginTop: 20 }} /> : null}

        {/* ── 1. Find my family ── */}
        <Text style={[styles.section, muted]}>{t("fam_findSection")}</Text>
        {!canWatch ? (
          <>
            <Text style={[styles.p, muted]}>{t("fam_premiumNote")}</Text>
            <PremiumUpsellCard variant="banner" />
          </>
        ) : (
          <>
            {watching.map(p => {
              const live = isLive(p)
              const sos = isSosActive(p)
              return (
                <TouchableOpacity
                  key={p.linkId}
                  style={[...card, styles.personRow, sos && { borderColor: RED, borderWidth: 2 }]}
                  onPress={() => router.push({ pathname: "/family/map", params: { userId: p.userId } } as any)}
                  onLongPress={() => remove(p.linkId, p.name, true)}
                >
                  <View style={[styles.avatar, { backgroundColor: sos ? RED : NAVY }]}>
                    <Text style={styles.avatarText}>{p.name.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.personName, { color: theme.text }]}>{p.name}</Text>
                    <View style={styles.statusRow}>
                      <View style={[styles.dot, { backgroundColor: sos ? RED : live ? GREEN : theme.textSecondary }]} />
                      <Text style={[styles.small, muted]}>
                        {sos ? t("fam_sosActive") : p.lat == null ? t("fam_waiting") : live ? t("fam_liveAgo", { ago: agoText(p.updatedAt) }) : t("fam_lastSeen", { ago: agoText(p.updatedAt) })}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="map" size={22} color={GOLD} />
                </TouchableOpacity>
              )
            })}
            {watching.length ? <Text style={[styles.hint, muted]}>{t("fam_longPressHint")}</Text> : null}

            {invite ? (
              <View style={[...card, { alignItems: "center" }]}>
                <Text style={[styles.p, muted, { textAlign: "center" }]}>{t("fam_codeFor")}</Text>
                <Text selectable style={styles.code}>{invite}</Text>
                <Text style={[styles.small, muted, { textAlign: "center" }]}>{t("fam_codeSteps")}</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={shareInvite}>
                  <Ionicons name="share-social" size={18} color={NAVY} />
                  <Text style={styles.primaryText}>{t("fam_shareCode")}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.primaryBtn} onPress={makeInvite} disabled={busy !== null}>
                {busy === "invite" ? <ActivityIndicator color={NAVY} /> : <Ionicons name="person-add" size={18} color={NAVY} />}
                <Text style={styles.primaryText}>{t("fam_add")}</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        {/* ── 2. Share my location ── */}
        <Text style={[styles.section, muted, { marginTop: 18 }]}>{t("fam_shareSection")}</Text>

        {watchers.length ? (
          <>
            {/* Trip mode switch */}
            <View style={[...card, styles.tripRow]}>
              <Ionicons name="navigate-circle" size={30} color={tripOn ? GREEN : theme.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.personName, { color: theme.text }]}>{t("fam_tripMode")}</Text>
                <Text style={[styles.small, muted]}>{tripOn ? t("fam_tripOnHint") : t("fam_tripOffHint")}</Text>
              </View>
              {busy === "trip" ? <ActivityIndicator color={GOLD} /> : <Switch value={tripOn} onValueChange={v => void toggleTrip(v)} trackColor={{ true: GREEN }} />}
            </View>

            {/* SOS */}
            <TouchableOpacity style={styles.sosBtn} onPress={sos} disabled={busy !== null}>
              {busy === "sos" ? <ActivityIndicator color="#fff" /> : <Ionicons name="alert-circle" size={26} color="#fff" />}
              <View>
                <Text style={styles.sosText}>{t("fam_sosBtn")}</Text>
                <Text style={styles.sosSub}>{t("fam_sosSub")}</Text>
              </View>
            </TouchableOpacity>

            {/* Who can see me */}
            <View style={card}>
              <Text style={[styles.personName, { color: theme.text }]}>{t("fam_whoSees")}</Text>
              {watchers.map(w => (
                <View key={w.linkId} style={styles.watcherRow}>
                  <Ionicons name="eye" size={18} color={GOLD} />
                  <Text style={[styles.p, { color: theme.text, flex: 1 }]}>{w.name}</Text>
                  <TouchableOpacity onPress={() => remove(w.linkId, w.name, false)} hitSlop={8}>
                    <Text style={[styles.small, { color: RED, fontWeight: "700" }]}>{t("fam_stop")}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Enter a code */}
        <View style={card}>
          <Text style={[styles.personName, { color: theme.text }]}>{t("fam_haveCode")}</Text>
          <Text style={[styles.small, muted]}>{t("fam_haveCodeHint")}</Text>
          <View style={styles.codeRow}>
            <TextInput
              value={code}
              onChangeText={v => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="ABC123"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
              style={[styles.codeInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
            />
            <TouchableOpacity style={[styles.joinBtn, code.length < 6 && { opacity: 0.5 }]} onPress={join} disabled={code.length < 6 || busy !== null}>
              {busy === "join" ? <ActivityIndicator color={NAVY} /> : <Text style={styles.primaryText}>{t("fam_join")}</Text>}
            </TouchableOpacity>
          </View>
        </View>

        <Text style={[styles.hint, muted]}>{t("fam_privacy")}</Text>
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
  body: { padding: 16, gap: 12 },
  intro: { backgroundColor: NAVY, borderRadius: 18, padding: 16, gap: 6 },
  introTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  introBody: { color: "#E8D5A3", fontSize: 13, lineHeight: 19 },
  section: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase", marginTop: 6 },
  card: { borderRadius: 18, borderWidth: 0.5, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800" },
  p: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 12, lineHeight: 17 },
  hint: { fontSize: 12, textAlign: "center", lineHeight: 17 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  personName: { fontSize: 16, fontWeight: "800" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  code: { fontSize: 40, fontWeight: "900", letterSpacing: 6, color: GOLD },
  primaryBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GOLD, borderRadius: 24, paddingVertical: 13, paddingHorizontal: 24, alignSelf: "stretch", marginTop: 4 },
  primaryText: { color: NAVY, fontWeight: "800", fontSize: 15 },
  tripRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  sosBtn: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: RED, borderRadius: 18, paddingVertical: 16, paddingHorizontal: 18 },
  sosText: { color: "#fff", fontSize: 18, fontWeight: "900" },
  sosSub: { color: "rgba(255,255,255,0.85)", fontSize: 12 },
  watcherRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  codeRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  codeInput: { flex: 1, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 20, fontWeight: "800", letterSpacing: 4, height: 50 },
  joinBtn: { backgroundColor: GOLD, borderRadius: 14, paddingHorizontal: 20, alignItems: "center", justifyContent: "center" },
})
