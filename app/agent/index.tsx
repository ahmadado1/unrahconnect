import { COUNTRY_DIALS, countriesByName, countryName, localizeCountryName } from "@/lib/countries"
import SelectDropdown from "@/app/components/SelectDropdown"
import { guessUserCountry, isOnAgencyWaitlist, joinAgencyWaitlist, pickCountry, sameCountry, type UserCountry } from "@/lib/userCountry"
// Find an Agent: verified, paid agencies from the website's Agent Zone (active_agents view).
// Featured agencies are shown first with a gold badge; verified ones get a blue ✓.
import { AnimatedHeroIcon } from "@/components/AnimatedHeroIcon"
import { AppIcon } from "@/components/AppIcon"
import { useTheme } from "@/context/themeContext"
import { getActiveAgents, type PublicAgent } from "@/lib/agents"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import { useLocalSearchParams, useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import TouchableOpacity from "@/app/components/AppPressable"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const BLUE = "#1D9BF0"

/** Featured first, then verified, then A–Z. */
/** 🇳🇬 from "NG" */
function flagOf(code: string) {
  return code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : "🌍"
}

function sortAgents(list: PublicAgent[]) {
  return [...list].sort((a, b) => {
    if (a.plan !== b.plan) return a.plan === "featured" ? -1 : 1
    if (a.verified !== b.verified) return a.verified ? -1 : 1
    return a.business_name.localeCompare(b.business_name)
  })
}

export default function FindAgentScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const { t, i18n } = useTranslation()
  const params = useLocalSearchParams<{ country?: string }>()

  const [agents, setAgents] = useState<PublicAgent[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [search, setSearch] = useState("")
  const [chosenCountry, setChosenCountry] = useState<string | null>(params.country ? String(params.country) : null)
  // The user's own country (phone number, nationality or phone region), and "Notify me".
  const [myCountry, setMyCountry] = useState<UserCountry | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [notifyBusy, setNotifyBusy] = useState(false)

  useEffect(() => {
    let active = true
    void guessUserCountry().then(found => {
      if (!active || !found) return
      setMyCountry(found)
      void isOnAgencyWaitlist(found.name).then(on => active && setWaiting(on)).catch(() => {})
    })
    return () => {
      active = false
    }
  }, [])

  const load = useCallback(async () => {
    try {
      setFailed(false)
      const rows = await getActiveAgents()
      setAgents(sortAgents(rows))
    } catch (e) {
      console.log("Find agent load error:", e)
      setFailed(true)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Countries that have at least one agency, for the filter chips.
  const countries = useMemo(() => {
    const set = new Map<string, string>()
    for (const agent of agents) {
      const name = agent.country?.trim()
      if (name) set.set(name.toLowerCase(), name)
    }
    return [...set.values()].sort((a, b) => a.localeCompare(b))
  }, [agents])

  // Agencies from the user's country exist: the list opens filtered to that country,
  // until the user picks another chip ("All" included).
  const myMatch = myCountry ? agents.find(a => sameCountry(a.country, myCountry.name)) : undefined
  const myCountryHasAgencies = Boolean(myMatch)
  const country = chosenCountry ?? myMatch?.country?.trim() ?? ""
  const setCountry = (name: string) => setChosenCountry(name)

  const notifyMe = async () => {
    if (!myCountry || notifyBusy) return
    setNotifyBusy(true)
    try {
      await joinAgencyWaitlist(myCountry.name)
      setWaiting(true)
    } catch {
      Alert.alert(t("somethingWentWrong"))
    } finally {
      setNotifyBusy(false)
    }
  }

  // No agency from the user's country yet: say so, offer "Notify me", and show everyone else.
  const comingSoon =
    myCountry && !myCountryHasAgencies && !loading && !failed ? (
      <View style={[styles.soonCard, { backgroundColor: theme.card, borderColor: GOLD }]}>
        <Text style={styles.soonFlag}>{flagOf(myCountry.code)}</Text>
        <Text style={[styles.soonTitle, { color: theme.text }]}>
          {t("agSoonTitle", { country: countryName(myCountry.code, i18n.language) })}
        </Text>
        <Text style={[styles.soonBody, { color: theme.textSecondary }]}>
          {t("agSoonBody", { country: countryName(myCountry.code, i18n.language) })}
        </Text>
        {waiting ? (
          <View style={styles.soonDone}>
            <Ionicons name="checkmark-circle" size={18} color={GOLD} />
            <Text style={[styles.soonDoneText, { color: theme.text }]}>{t("agSoonWaiting")}</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.soonBtn} onPress={() => void notifyMe()} disabled={notifyBusy}>
            {notifyBusy ? <ActivityIndicator color={NAVY} /> : <Ionicons name="notifications-outline" size={17} color={NAVY} />}
            <Text style={styles.soonBtnText}>{t("agSoonNotify")}</Text>
          </TouchableOpacity>
        )}
        <View style={{ alignSelf: "stretch", marginTop: 10 }}>
          <SelectDropdown
            label={t("agSoonNotYour")}
            value={myCountry.code}
            options={countriesByName(i18n.language).map(c => ({ id: c.code, label: `${flagOf(c.code)}  ${countryName(c.code, i18n.language)}` }))}
            onChange={code => {
              const c = COUNTRY_DIALS.find(x => x.code === code)
              if (!c) return
              void pickCountry(c.code)
              setMyCountry({ code: c.code, name: c.name, source: "picked" })
              setWaiting(false)
              void isOnAgencyWaitlist(c.name).then(setWaiting).catch(() => {})
              setChosenCountry(null) // follow the newly picked country
            }}
          />
        </View>
        {agents.length ? <Text style={[styles.soonMeanwhile, { color: theme.textSecondary }]}>{t("agSoonMeanwhile")}</Text> : null}
      </View>
    ) : null

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const wanted = country.trim().toLowerCase()
    return agents.filter((agent) => {
      if (wanted && agent.country?.toLowerCase() !== wanted) return false
      if (!q) return true
      return (
        agent.business_name.toLowerCase().includes(q) ||
        (agent.country || "").toLowerCase().includes(q) ||
        agent.cities.some((city) => city.toLowerCase().includes(q)) ||
        (agent.description || "").toLowerCase().includes(q)
      )
    })
  }, [agents, search, country])

  const renderAgent = ({ item }: { item: PublicAgent }) => {
    const featured = item.plan === "featured"
    const place = [item.country ? localizeCountryName(item.country, i18n.language) : "", item.cities.slice(0, 2).join(", ")].filter(Boolean).join(" · ")
    return (
      <TouchableOpacity
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: featured ? GOLD : theme.border },
          featured && styles.cardFeatured,
        ]}
        onPress={() => router.push(`/agent/${item.id}` as any)}
      >
        {item.logo_url ? (
          <Image source={{ uri: item.logo_url }} style={styles.logo} contentFit="cover" />
        ) : (
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{item.business_name?.charAt(0)?.toUpperCase() || "A"}</Text>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {item.business_name}
            </Text>
            {item.verified ? (
              <Ionicons name="checkmark-circle" size={16} color={BLUE} accessibilityLabel={t("agentVerified")} />
            ) : null}
          </View>

          {place ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={12} color={GOLD} />
              <Text style={[styles.meta, { color: theme.textSecondary }]} numberOfLines={1}>
                {place}
              </Text>
            </View>
          ) : null}

          {item.description ? (
            <Text style={[styles.desc, { color: theme.textSecondary }]} numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}

          <View style={styles.badges}>
            {featured ? (
              <View style={styles.featuredBadge}>
                <AppIcon name="star" size={10} color={NAVY} />
                <Text style={styles.featuredText}>{t("featured")}</Text>
              </View>
            ) : null}
            {item.verified ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="shield-checkmark" size={10} color={BLUE} />
                <Text style={styles.verifiedText}>{t("agentVerified")}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <Ionicons name="chevron-forward" size={20} color={GOLD} />
      </TouchableOpacity>
    )
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t("findAgent")}</Text>
          <Text style={styles.headerSub}>{t("findAgentSub")}</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push("/agent/scan" as any)}
          style={styles.scanBtn}
          accessibilityLabel={t("agentScanQr")}
        >
          <Ionicons name="qr-code-outline" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={[styles.searchBar, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Ionicons name="search" size={16} color={theme.textSecondary} />
        <TextInput
          style={[styles.searchInput, { color: theme.text }]}
          placeholder={t("agentsSearchPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={16} color={theme.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {countries.length > 1 ? (
        // flexShrink: 0 stops Android from squeezing this row (and cutting the chip text) when the list below is long.
        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsRow}>
          {["", ...countries].map((name) => {
            const active = country.toLowerCase() === name.toLowerCase()
            return (
              <TouchableOpacity
                key={name || "all"}
                onPress={() => setCountry(name)}
                style={[styles.chip, { borderColor: active ? NAVY : theme.border, backgroundColor: active ? NAVY : theme.card }]}
              >
                <Text style={[styles.chipText, { color: active ? "#fff" : theme.text }]}>{name ? localizeCountryName(name, i18n.language) : t("agentsAll")}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={GOLD} size="large" />
        </View>
      ) : (
        <FlatList keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
          data={shown}
          keyExtractor={(item) => item.id}
          renderItem={renderAgent}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, shown.length === 0 && { flexGrow: 1 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load() }} tintColor={GOLD} />}
          ListHeaderComponent={
            <>
              {comingSoon}
              {shown.length ? (
                <Text style={[styles.count, { color: theme.textSecondary }]}>
                  {t("agentsCount", { count: shown.length })}
                </Text>
              ) : null}
            </>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <AnimatedHeroIcon name="business" size={48} accent="gold" />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {failed ? t("agentsLoadError") : t("noAgentsFound")}
              </Text>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {failed ? t("agentsPullToRetry") : t("agentsEmptyBody")}
              </Text>
            </View>
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: NAVY, padding: 20, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 20, padding: 6 },
  scanBtn: { backgroundColor: "rgba(201,168,76,0.35)", borderRadius: 20, padding: 8 },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  headerSub: { color: GOLD, fontSize: 12, marginTop: 1 },
  searchBar: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginTop: 16, marginBottom: 10, borderRadius: 12, padding: 12, borderWidth: 0.5 },
  searchInput: { flex: 1, fontSize: 14 },
  chipsRow: { flexGrow: 0, flexShrink: 0, minHeight: 46 },
  chips: { paddingHorizontal: 16, gap: 8, paddingVertical: 4, alignItems: "center" },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 34, justifyContent: "center", alignItems: "center" },
  chipText: { fontSize: 13, lineHeight: 18, fontWeight: "600", includeFontPadding: false },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, gap: 12, paddingBottom: 100 },
  count: { fontSize: 12, marginBottom: 2 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 0.5 },
  cardFeatured: { borderWidth: 1.5 },
  logo: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#F1F4F8" },
  avatar: { width: 52, height: 52, borderRadius: 12, backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 20, fontWeight: "bold", color: GOLD },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 3 },
  name: { fontSize: 15, fontWeight: "bold", flexShrink: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 },
  meta: { fontSize: 12, flexShrink: 1 },
  desc: { fontSize: 12, lineHeight: 17, marginBottom: 6 },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  featuredBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: GOLD, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  featuredText: { fontSize: 10, color: NAVY, fontWeight: "700" },
  verifiedBadge: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(29,155,240,0.12)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  verifiedText: { fontSize: 10, color: BLUE, fontWeight: "700" },
  soonCard: { borderWidth: 1.2, borderRadius: 18, padding: 16, alignItems: "center", marginBottom: 6 },
  soonFlag: { fontSize: 34, marginBottom: 6 },
  soonTitle: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  soonBody: { fontSize: 13.5, lineHeight: 19, textAlign: "center", marginTop: 6 },
  soonBtn: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: GOLD, borderRadius: 22, paddingVertical: 11, paddingHorizontal: 22, marginTop: 14 },
  soonBtnText: { color: NAVY, fontWeight: "800", fontSize: 14.5 },
  soonDone: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14 },
  soonDoneText: { fontSize: 14, fontWeight: "700" },
  soonMeanwhile: { fontSize: 12.5, marginTop: 12, textAlign: "center" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  emptyTitle: { fontSize: 18, fontWeight: "bold", textAlign: "center" },
  emptyText: { fontSize: 14, textAlign: "center" },
})
