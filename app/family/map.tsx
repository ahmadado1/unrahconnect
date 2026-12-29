// Family finder map: where is my family member now?
// Shows their last spot (with a circle for how accurate it is), when it was updated,
// "Walk to them" (Apple / Google Maps directions) and "Ask for location now".
// Refreshes every 15 seconds while open.
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { agoText, directionsUrl, isLive, isSosActive, loadFamily, sendFamilyAlert, type FamilyPerson } from "@/lib/family"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, Linking, NativeModules, Platform, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const RED = "#E53E3E"
const GREEN = "#2F855A"

// react-native-maps only exists in real builds (not Expo Go): load it safely.
function loadMaps() {
  if (Platform.OS === "web") return null
  const has = NativeModules.RNMapsAirModule != null || NativeModules.AIRMapManager != null || NativeModules.AIRGoogleMapManager != null
  if (!has) return null
  try {
    return require("react-native-maps")
  } catch {
    return null
  }
}
const maps = loadMaps()
const MapView = maps?.default ?? null
const Marker = maps?.Marker ?? null
const Circle = maps?.Circle ?? null

export default function FamilyMapScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { theme } = useTheme()
  const { t } = useTranslation()
  const { userId } = useLocalSearchParams<{ userId?: string }>()
  const [person, setPerson] = useState<FamilyPerson | null>(null)
  const [loading, setLoading] = useState(true)
  const [asking, setAsking] = useState(false)
  const [, setTick] = useState(0) // re-draw "x min ago"
  const mapRef = useRef<any>(null)
  const lastSpot = useRef("")

  const refresh = useCallback(async () => {
    const d = await loadFamily()
    const p = d?.watching.find(w => w.userId === userId) ?? null
    setPerson(p)
    setLoading(false)
    setTick(x => x + 1)
  }, [userId])

  useFocusEffect(
    useCallback(() => {
      void refresh()
      const id = setInterval(() => void refresh(), 15000)
      return () => clearInterval(id)
    }, [refresh]),
  )

  // Move the map when their spot changes.
  useEffect(() => {
    if (person?.lat == null || person?.lng == null) return
    const key = `${person.lat},${person.lng}`
    if (key === lastSpot.current) return
    lastSpot.current = key
    mapRef.current?.animateToRegion?.({ latitude: person.lat, longitude: person.lng, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 600)
  }, [person?.lat, person?.lng])

  const ask = async () => {
    if (!person) return
    setAsking(true)
    const r = await sendFamilyAlert("find", person.linkId)
    setAsking(false)
    Alert.alert(r.ok ? t("fam_askedTitle") : t("fam_errorTitle"), r.ok ? (r.wait ? t("fam_askedWait") : t("fam_asked", { name: person.name })) : t("fam_error"))
  }

  const hasSpot = person?.lat != null && person?.lng != null
  const live = person ? isLive(person) : false
  const sos = person ? isSosActive(person) : false

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{person?.name ?? t("fam_title")}</Text>
          <Text style={styles.headerSub}>
            {!person ? " " : !hasSpot ? t("fam_waiting") : live ? t("fam_liveAgo", { ago: agoText(person.updatedAt) }) : t("fam_lastSeen", { ago: agoText(person.updatedAt) })}
          </Text>
        </View>
        <TouchableOpacity onPress={() => void refresh()} style={styles.backBtn} hitSlop={10}>
          <Ionicons name="refresh" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {sos ? (
        <View style={styles.sosBar}>
          <Ionicons name="alert-circle" size={20} color="#fff" />
          <Text style={styles.sosText}>{t("fam_sosActiveLong", { name: person?.name ?? "" })}</Text>
        </View>
      ) : null}

      <View style={{ flex: 1 }}>
        {loading ? (
          <ActivityIndicator color={GOLD} style={{ marginTop: 40 }} />
        ) : !person ? (
          <Text style={[styles.empty, { color: theme.textSecondary }]}>{t("fam_notFound")}</Text>
        ) : !hasSpot ? (
          <View style={styles.emptyBox}>
            <Ionicons name="time-outline" size={44} color={GOLD} />
            <Text style={[styles.empty, { color: theme.textSecondary }]}>{t("fam_waitingLong", { name: person.name })}</Text>
          </View>
        ) : MapView && Marker ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            showsUserLocation
            showsCompass
            initialRegion={{ latitude: person.lat, longitude: person.lng, latitudeDelta: 0.004, longitudeDelta: 0.004 }}
          >
            {Circle && person.accuracy ? (
              <Circle
                center={{ latitude: person.lat, longitude: person.lng }}
                radius={Math.min(person.accuracy, 200)}
                strokeColor="rgba(201,168,76,0.8)"
                fillColor="rgba(201,168,76,0.18)"
              />
            ) : null}
            <Marker coordinate={{ latitude: person.lat, longitude: person.lng }} title={person.name} description={agoText(person.updatedAt)}>
              <View style={[styles.pin, { backgroundColor: sos ? RED : live ? NAVY : "#718096" }]}>
                <Text style={styles.pinText}>{person.name.slice(0, 1).toUpperCase()}</Text>
              </View>
            </Marker>
          </MapView>
        ) : (
          <View style={styles.emptyBox}>
            <Ionicons name="map-outline" size={44} color={GOLD} />
            <Text style={[styles.empty, { color: theme.textSecondary }]}>{t("mapsNativeBuildRequired")}</Text>
          </View>
        )}
      </View>

      {person ? (
        <View style={[styles.panel, { backgroundColor: theme.card, paddingBottom: insets.bottom + 14 }]}>
          {hasSpot && person.accuracy ? (
            <Text style={[styles.small, { color: theme.textSecondary }]}>
              {t("fam_accuracy", { m: Math.round(person.accuracy) })}
              {!live ? ` · ${t("fam_notLive")}` : ""}
            </Text>
          ) : null}
          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: GOLD }, !hasSpot && { opacity: 0.5 }]}
              disabled={!hasSpot}
              onPress={() => hasSpot && void Linking.openURL(directionsUrl(person.lat as number, person.lng as number))}
            >
              <Ionicons name="walk" size={18} color={NAVY} />
              <Text style={[styles.btnText, { color: NAVY }]}>{t("fam_walkTo")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: NAVY }]} onPress={ask} disabled={asking}>
              {asking ? <ActivityIndicator color="#fff" /> : <Ionicons name="locate" size={18} color="#fff" />}
              <Text style={[styles.btnText, { color: "#fff" }]}>{t("fam_askNow")}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.liveRow}>
            <View style={[styles.dot, { backgroundColor: live ? GREEN : theme.textSecondary }]} />
            <Text style={[styles.small, { color: theme.textSecondary }]}>{live ? t("fam_tripIsOn") : t("fam_tripIsOff")}</Text>
          </View>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: NAVY, paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", gap: 10, zIndex: 2 },
  backBtn: { backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 18, padding: 6 },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  headerSub: { color: "#E8D5A3", fontSize: 12, marginTop: 2 },
  sosBar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: RED, paddingHorizontal: 16, paddingVertical: 10 },
  sosText: { color: "#fff", fontWeight: "800", flex: 1 },
  emptyBox: { alignItems: "center", gap: 10, padding: 30, marginTop: 30 },
  empty: { fontSize: 14, textAlign: "center", lineHeight: 20, padding: 20 },
  pin: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: GOLD },
  pinText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  panel: { padding: 14, gap: 10, borderTopLeftRadius: 22, borderTopRightRadius: 22, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, elevation: 10 },
  small: { fontSize: 12, textAlign: "center" },
  btnRow: { flexDirection: "row", gap: 10 },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16, paddingVertical: 14 },
  btnText: { fontWeight: "800", fontSize: 14 },
  liveRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
})
