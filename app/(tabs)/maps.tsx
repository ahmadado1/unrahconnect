// Maps tab.
//
// In Saudi Arabia: a live map fills the top of the screen (your blue dot, Follow me, family pins),
// with a card over it: "You're near …" and the family (Share my location / SOS).
// Anywhere else: a big card with a picture of the map. Tapping it opens the same live map.
// Below (both cases): Family (outside Saudi), the Offline map (Premium), holy sites,
// Makkah places and Lost & found.
//
// The map uses OpenStreetMap tiles saved on the phone (the same cache as the Offline map),
// so places you have looked at, or the saved Offline map, still show with no internet.
import { ensureLocationPermission } from "@/lib/locationPermission"
import TouchableOpacity from "@/app/components/AppPressable"
import { AppIcon, AppIconKey } from "@/components/AppIcon"
import { useTheme } from "@/context/themeContext"
import { agoText, isLive, isSosActive, loadFamily, sendFamilyAlert, type FamilyData, type FamilyPerson } from "@/lib/family"
import { CITY_CENTER, OFFLINE_PLACES, distanceMeters, formatDistance, walkMinutes } from "@/lib/offlinePlaces"
import { isOfflineMapSaved, MAX_NATIVE_ZOOM, TILE_CACHE, TILE_URL } from "@/lib/offlineMapTiles"
import { demoPerson, isFamilyDemoOn } from "@/lib/familyDemo"
import { usePremium } from "@/lib/premium"
import { cardShadow, GOLD, NAVY, tabScrollBottom, ui } from "@/lib/ui"
import { Ionicons } from "@expo/vector-icons"
import * as Location from "expo-location"
import { useFocusEffect, useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Image, NativeModules, Platform, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const BLUE = "#1D9BF0"
const RED = "#C0392B"
const NINETY_DAYS = 90 * 24 * 60 * 60
const AVATAR_COLORS = ["#E07A5F", "#3D9970", "#8E6CC8", "#D9822B", "#2E86AB"]

const LOCATIONS = [
  { id: "haram", icon: "kaaba" as AppIconKey, nameKey: "masjidAlHaram", subKey: "makkah" },
  { id: "nabawi", icon: "mosque" as AppIconKey, nameKey: "masjidNabawi", subKey: "madinah" },
  { id: "mina", icon: "camp" as AppIconKey, nameKey: "mina", subKey: "hajjSite" },
  { id: "arafah", icon: "mountain" as AppIconKey, nameKey: "arafah", subKey: "hajjSite" },
  { id: "zamzam", icon: "water" as AppIconKey, nameKey: "zamzamWell", subKey: "makkah" },
  { id: "safa", icon: "walk" as AppIconKey, nameKey: "safaMarwah", subKey: "makkah" },
] as const

// Load react-native-maps only when the native part exists (not in Expo Go / web).
function loadMaps() {
  if (Platform.OS === "web") return null
  const hasNative = NativeModules.RNMapsAirModule != null || NativeModules.AIRMapManager != null || NativeModules.AIRGoogleMapManager != null
  if (!hasNative) return null
  try {
    return require("react-native-maps")
  } catch {
    return null
  }
}
const maps = loadMaps()
const MapView = maps?.default ?? null
const Marker = maps?.Marker ?? null
const UrlTile = maps?.UrlTile ?? null

type Spot = { lat: number; lng: number }

/** Rough box around Saudi Arabia: the live map opens by itself only there. */
function inSaudi(p: Spot | null) {
  return Boolean(p && p.lat > 16.3 && p.lat < 32.2 && p.lng > 34.5 && p.lng < 55.7)
}

/** The closest known place (gate, Zamzam, hospital…) within 3 km, with its distance. */
function nearestPlace(me: Spot | null) {
  if (!me) return null
  let best: { nameKey: string; m: number } | null = null
  for (const p of OFFLINE_PLACES) {
    const m = distanceMeters(me, { lat: p.lat, lng: p.lng })
    if (m < 3000 && (!best || m < best.m)) best = { nameKey: p.nameKey, m }
  }
  return best
}

export default function MapsScreen() {
  const { theme, isDark } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { isPremium } = usePremium()
  const mapRef = useRef<any>(null)

  const [me, setMe] = useState<Spot | null>(null)
  const [locationOff, setLocationOff] = useState(false)
  const [follow, setFollow] = useState(true)
  const [openedByTap, setOpenedByTap] = useState(false) // outside Saudi: the user opened the map
  const [family, setFamily] = useState<FamilyData | null>(null)
  const [offlineSaved, setOfflineSaved] = useState(false)
  const [demoOn, setDemoOn] = useState(false) // admin test: pretend family member (lib/familyDemo.ts)
  const [, setTick] = useState(0)

  // ─── Live location while this tab is open (stops when you leave the tab) ──
  useFocusEffect(
    useCallback(() => {
      let sub: Location.LocationSubscription | null = null
      let cancelled = false
      ensureLocationPermission().then(async granted => {
        if (cancelled) return
        setLocationOff(!granted)
        if (!granted) return
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 8, timeInterval: 4000 },
          pos => setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        ).catch(() => null)
        if (cancelled) sub?.remove()
      })
      // Family on the map (Premium watchers see the people they look after)
      loadFamily().then(d => !cancelled && setFamily(d)).catch(() => {})
      isOfflineMapSaved().then(s => !cancelled && setOfflineSaved(s)).catch(() => {})
      isFamilyDemoOn().then(on => !cancelled && setDemoOn(on))
      return () => {
        cancelled = true
        sub?.remove()
      }
    }, []),
  )

  // Follow me: keep the map centred on the blue dot until the user moves the map.
  useEffect(() => {
    if (follow && me && mapRef.current) {
      mapRef.current.animateCamera?.({ center: { latitude: me.lat, longitude: me.lng } }, { duration: 600 })
    }
  }, [me, follow])

  // The pretend family member moves every few seconds while the test is on.
  useEffect(() => {
    if (!demoOn) return
    const timer = setInterval(() => setTick(x => x + 1), 3000)
    return () => clearInterval(timer)
  }, [demoOn])

  const showLiveMap = Boolean(MapView && UrlTile) && (inSaudi(me) || openedByTap)
  const near = nearestPlace(me)
  // People I look after (Premium), plus the pretend one when the admin test is on.
  const people: FamilyPerson[] = [...(family?.premium ? family.watching : []), ...(demoOn ? [demoPerson(me ?? CITY_CENTER.makkah)] : [])]
  const watching = people.filter(p => p.lat != null && p.lng != null)
  const center = me ?? CITY_CENTER.makkah

  const recenter = () => {
    setFollow(true)
    if (me) mapRef.current?.animateCamera?.({ center: { latitude: me.lat, longitude: me.lng }, zoom: 16 }, { duration: 500 })
  }

  const sos = () => {
    Alert.alert(t("fam_sosTitle"), t("fam_sosConfirm"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("fam_sosSend"),
        style: "destructive",
        onPress: async () => {
          const r = await sendFamilyAlert("sos")
          Alert.alert(r.ok ? t("fam_sosSentTitle") : t("fam_errorTitle"), r.ok ? t("fam_sosSent") : t("fam_error"))
        },
      },
    ])
  }

  // ─── "You're near …" line ────────────────────────────────────────────────
  const whereAmI = (
    <View>
      <Text style={[styles.nearTitle, { color: theme.text }]} numberOfLines={1}>
        {locationOff ? t("mp_locOff") : near ? t("mp_near", { place: t(near.nameKey) }) : t("mp_here")}
      </Text>
      <Text style={[styles.nearSub, { color: theme.textSecondary }]} numberOfLines={1}>
        {locationOff ? t("mp_locOffSub") : near ? t("mp_nearSub", { dist: formatDistance(near.m), min: walkMinutes(near.m) }) : t("mp_hereSub")}
      </Text>
    </View>
  )

  // ─── Family (people I look after + Share my location / SOS) ─────────────
  const familyBlock = (onDark: boolean) => (
    <View>
      <View style={styles.rowBetween}>
        <Text style={[styles.famTitle, { color: onDark ? "#fff" : theme.text }]}>{t("mp_family")}</Text>
        <View style={styles.proPill}>
          <Ionicons name="star" size={8} color={NAVY} />
          <Text style={styles.proText}>{t("premiumBadge").toUpperCase()}</Text>
        </View>
      </View>
      <TouchableOpacity onPress={() => router.push("/family" as any)} style={{ marginTop: 10 }}>
        {people.length ? (
          <View style={{ gap: 8 }}>
            {people.slice(0, 3).map((p, i) => {
              const sosOn = isSosActive(p)
              const dist = me && p.lat != null && p.lng != null ? formatDistance(distanceMeters(me, { lat: p.lat, lng: p.lng })) : null
              return (
                <View key={p.linkId} style={styles.personRow}>
                  <View style={[styles.avatar, { backgroundColor: sosOn ? RED : AVATAR_COLORS[i % AVATAR_COLORS.length] }]}>
                    <Text style={styles.avatarText}>{(p.name || "?").slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <Text style={[styles.personText, { color: onDark ? "#fff" : theme.text }]} numberOfLines={1}>
                    <Text style={{ fontWeight: "800" }}>{p.name}</Text>
                    {sosOn ? `  ·  ${t("fam_sosActive")}` : `  ·  ${dist ? t("mp_away", { dist }) : t("fam_waiting")}  ·  ${isLive(p) ? t("fam_justNow") : agoText(p.updatedAt)}`}
                  </Text>
                </View>
              )
            })}
          </View>
        ) : (
          <Text style={[styles.famSub, { color: onDark ? "rgba(255,255,255,0.8)" : theme.textSecondary }]}>{t("mp_familySub")}</Text>
        )}
      </TouchableOpacity>
      <View style={styles.famBtns}>
        <TouchableOpacity style={styles.shareBtn} onPress={() => router.push("/family" as any)}>
          <Ionicons name="location" size={16} color={NAVY} />
          <Text style={styles.shareText}>{t("mp_shareLoc")}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sosBtn} onPress={sos}>
          <Text style={styles.sosText}>{t("mp_sos")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  )

  // ─── The live map ────────────────────────────────────────────────────────
  const liveMap = MapView && UrlTile ? (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      mapType={Platform.OS === "android" ? "none" : "standard"}
      initialRegion={{ latitude: center.lat, longitude: center.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
      showsUserLocation
      showsCompass
      showsMyLocationButton={false}
      onPanDrag={() => setFollow(false)}
    >
      <UrlTile
        urlTemplate={TILE_URL}
        maximumZ={19}
        maximumNativeZ={MAX_NATIVE_ZOOM}
        shouldReplaceMapContent
        tileCachePath={TILE_CACHE}
        tileCacheMaxAge={NINETY_DAYS}
      />
      {Marker
        ? watching.map((p, i) => (
            <Marker key={p.linkId} coordinate={{ latitude: p.lat!, longitude: p.lng! }} title={p.name} tracksViewChanges={false}>
              <View style={[styles.pin, { backgroundColor: isSosActive(p) ? RED : AVATAR_COLORS[i % AVATAR_COLORS.length] }]}>
                <Text style={styles.avatarText}>{(p.name || "?").slice(0, 1).toUpperCase()}</Text>
              </View>
            </Marker>
          ))
        : null}
    </MapView>
  ) : null

  // ─── Holy sites, Makkah places, Lost & found (same as before) ───────────
  const rest = (
    <>
      {/* Offline map (Premium): works with no internet in Makkah and Madinah */}
      <TouchableOpacity style={[styles.offlineCard]} onPress={() => router.push("/offline-map" as any)}>
        <View style={[styles.rowIcon, { backgroundColor: "rgba(201,168,76,0.18)" }]}>
          <Ionicons name="cloud-offline" size={22} color={GOLD} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={styles.offlineTitle}>{t("om_cardTitle")}</Text>
            <View style={styles.proPill}>
              <Ionicons name="star" size={8} color={NAVY} />
              <Text style={styles.proText}>{t("premiumBadge").toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.offlineSub} numberOfLines={2}>{offlineSaved ? t("mp_offlineSaved") : t("om_cardSub")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={GOLD} />
      </TouchableOpacity>

      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{t("holySites")}</Text>
      <View style={styles.grid}>
        {LOCATIONS.map(loc => (
          <TouchableOpacity
            key={loc.id}
            style={[styles.siteCard, { backgroundColor: theme.card, borderColor: theme.border }]}
            onPress={() => router.push(`/maps/${loc.id}` as any)}
          >
            <View style={[styles.siteIcon, { backgroundColor: isDark ? "rgba(201,168,76,0.14)" : "#FAF3E3" }]}>
              <AppIcon name={loc.icon} size={26} />
            </View>
            <Text style={[styles.siteName, { color: theme.text }]} numberOfLines={2}>{t(loc.nameKey)}</Text>
            <Text style={[styles.locationSub, { color: theme.textSecondary }]} numberOfLines={1}>{t(loc.subKey)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{t("makkah")}</Text>
      <TouchableOpacity
        style={[styles.locationCard, { backgroundColor: theme.card, borderColor: theme.border }]}
        onPress={() => router.push("/makkah-places" as any)}
      >
        <View style={[styles.rowIcon, { backgroundColor: isDark ? "rgba(201,168,76,0.14)" : "#FAF3E3" }]}>
          <AppIcon name="mountain" size={24} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.locationName, { color: theme.text }]}>{t("makkahPlacesTitle")}</Text>
          <Text style={[styles.locationSub, { color: theme.textSecondary }]}>{t("makkahPlacesSub")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={GOLD} />
      </TouchableOpacity>

      {/* Lost & found / help: kept apart so it's easy to find in a hurry */}
      <TouchableOpacity
        style={[styles.locationCard, styles.helpCard, { backgroundColor: theme.card }]}
        onPress={() => router.push("/maps/lost-found" as any)}
      >
        <View style={[styles.rowIcon, { backgroundColor: isDark ? "rgba(220,80,80,0.18)" : "#FDECEC" }]}>
          <AppIcon name="search" size={24} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.locationName, { color: theme.text }]}>{t("lostAndFound")}</Text>
          <Text style={[styles.locationSub, { color: theme.textSecondary }]}>{t("lostAndFoundSub")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={GOLD} />
      </TouchableOpacity>
    </>
  )

  // ═══ In Saudi (or opened): the map fills the top of the screen ═══════════
  if (showLiveMap) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <StatusBar style="dark" />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: tabScrollBottom(insets.bottom) }}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
        >
          <View style={styles.hero}>
            {liveMap}
            {/* Title + status over the map */}
            <View style={[styles.heroTop, { top: insets.top + 8 }]} pointerEvents="box-none">
              <View style={styles.titlePill}>
                <Text style={styles.titlePillText}>{t("maps")}</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {me ? (
                  <View style={[styles.statusPill, { backgroundColor: BLUE }]}>
                    <View style={styles.liveDot} />
                    <Text style={[styles.statusText, { color: "#fff" }]}>{t("mp_live")}</Text>
                  </View>
                ) : null}
                {isPremium && offlineSaved ? (
                  <View style={styles.statusPill}>
                    <Ionicons name="cloud-done" size={13} color={NAVY} />
                    <Text style={styles.statusText}>{t("mp_offlineReady")}</Text>
                  </View>
                ) : null}
                {openedByTap && !inSaudi(me) ? (
                  <TouchableOpacity style={styles.statusPill} onPress={() => setOpenedByTap(false)}>
                    <Ionicons name="close" size={15} color={NAVY} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
            {/* Follow me / open the full offline map */}
            <View style={styles.mapBtns}>
              <TouchableOpacity style={styles.mapBtn} onPress={recenter}>
                <Ionicons name={follow ? "navigate" : "navigate-outline"} size={20} color={follow ? BLUE : NAVY} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.mapBtn} onPress={() => router.push("/offline-map" as any)}>
                <Ionicons name="expand" size={19} color={NAVY} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Card over the map: where I am + family */}
          <View style={[styles.overCard, { backgroundColor: theme.card }]}>
            {whereAmI}
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            {familyBlock(false)}
          </View>

          <View style={{ paddingHorizontal: ui.space }}>{rest}</View>
        </ScrollView>
      </View>
    )
  }

  // ═══ Anywhere else: big card with a picture of the map ═══════════════════
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Text style={styles.title}>{t("maps")}</Text>
        <Text style={styles.subtitle}>{t("mapsSub")}</Text>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: tabScrollBottom(insets.bottom) }]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
      >
        {/* Big preview card: tap to open the live map */}
        <TouchableOpacity
          style={[styles.previewCard, { backgroundColor: theme.card, borderColor: theme.border }]}
          onPress={() => (MapView ? setOpenedByTap(true) : router.push("/offline-map" as any))}
        >
          <Image source={require("@/assets/images/maps-preview.png")} style={styles.previewImg} resizeMode="cover" />
          <View style={styles.previewBadge}>
            <Ionicons name="navigate" size={12} color="#fff" />
            <Text style={styles.previewBadgeText}>{t("mp_live")}</Text>
          </View>
          <View style={styles.previewBody}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.nearTitle, { color: theme.text }]}>{t("mp_previewTitle")}</Text>
              <Text style={[styles.nearSub, { color: theme.textSecondary }]} numberOfLines={2}>{t("mp_previewSub")}</Text>
            </View>
            <View style={styles.openBtn}>
              <Text style={styles.openBtnText}>{t("mp_open")}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Family sharing */}
        <View style={styles.familyCard}>{familyBlock(true)}</View>

        {rest}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: NAVY, paddingHorizontal: 20, paddingBottom: 20 },
  title: { color: "#fff", fontSize: 26, fontWeight: "bold", marginTop: 16 },
  subtitle: { color: GOLD, fontSize: 13, marginTop: 4 },
  content: { padding: ui.space },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },

  // Live map (Saudi)
  hero: { height: 440, backgroundColor: "#EEF0E8" },
  heroTop: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titlePill: { backgroundColor: NAVY, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9, ...cardShadow },
  titlePillText: { color: "#fff", fontSize: 20, fontWeight: "800" },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#fff", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7, ...cardShadow },
  statusText: { color: NAVY, fontWeight: "800", fontSize: 12 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#fff" },
  mapBtns: { position: "absolute", right: 16, bottom: 80, gap: 8 },
  mapBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", ...cardShadow },
  overCard: { marginTop: -60, marginHorizontal: 16, borderRadius: 22, padding: 16, ...cardShadow },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
  pin: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center" },

  // Where am I
  nearTitle: { fontSize: 16, fontWeight: "800" },
  nearSub: { fontSize: 12.5, marginTop: 2 },

  // Family
  famTitle: { fontSize: 16, fontWeight: "800" },
  famSub: { fontSize: 13, lineHeight: 18 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  personText: { flex: 1, fontSize: 13 },
  famBtns: { flexDirection: "row", gap: 8, marginTop: 12 },
  shareBtn: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: GOLD, borderRadius: 12, paddingVertical: 11 },
  shareText: { color: NAVY, fontWeight: "800", fontSize: 13.5 },
  sosBtn: { backgroundColor: RED, borderRadius: 12, paddingHorizontal: 18, justifyContent: "center" },
  sosText: { color: "#fff", fontWeight: "800", fontSize: 13.5 },
  familyCard: { backgroundColor: NAVY, borderRadius: 20, padding: 16, marginTop: 14, ...cardShadow },

  // Preview card (outside Saudi)
  previewCard: { borderRadius: 22, overflow: "hidden", borderWidth: ui.hairline, ...cardShadow },
  previewImg: { width: "100%", height: 190 },
  previewBadge: { position: "absolute", top: 12, left: 12, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: BLUE, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  previewBadgeText: { color: "#fff", fontWeight: "800", fontSize: 11.5 },
  previewBody: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14 },
  openBtn: { backgroundColor: NAVY, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  openBtnText: { color: "#fff", fontWeight: "800", fontSize: 12.5 },

  // The rest
  offlineCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: NAVY, borderRadius: 18, padding: 14, marginTop: 14, borderWidth: 1, borderColor: "rgba(201,168,76,0.5)" },
  offlineTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  offlineSub: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2, lineHeight: 16 },
  sectionTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", marginTop: 22, marginBottom: 10, marginLeft: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  siteCard: { width: "48.3%", borderRadius: 18, padding: 14, borderWidth: ui.hairline, ...cardShadow },
  siteIcon: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  siteName: { fontSize: 15, fontWeight: "700", lineHeight: 19 },
  locationCard: { flexDirection: "row", alignItems: "center", gap: 14, padding: ui.cardPad, borderRadius: 18, borderWidth: ui.hairline, marginBottom: ui.gap, ...cardShadow },
  helpCard: { borderColor: "rgba(220,80,80,0.45)", borderWidth: 1, marginTop: 2 },
  rowIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  proPill: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
  proText: { color: NAVY, fontSize: 8, fontWeight: "800" },
  locationName: { fontSize: 15, fontWeight: "600" },
  locationSub: { fontSize: 12, marginTop: 2 },
})
