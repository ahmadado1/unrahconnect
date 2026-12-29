// Family finder: share my location with family (Trip mode), and see family members on a map.
//
// How it works:
//   • The WATCHER (Premium) makes a 6-letter code and gives it to a parent.
//   • The SHARER types the code in their own app, then switches on Trip mode.
//   • While Trip mode is on, the sharer's phone sends its location every few minutes or after
//     walking ~30 m, even when the app is closed (background location task below).
//   • The watcher opens Family finder and sees them on the map, with "last updated" time.
//   • SOS (sharer) and "Ask for location now" (watcher) send a phone notification (family-alert).
// Trip mode switches itself off after 30 days so nobody is tracked by accident forever.
import AsyncStorage from "@react-native-async-storage/async-storage"
import * as Location from "expo-location"
import * as TaskManager from "expo-task-manager"
import { Platform } from "react-native"
import i18n from "@/i18n"
import { supabase } from "@/lib/supabase"

export const FAMILY_TASK = "uc-family-location"
const ON_KEY = "family_trip_until_v1" // time (ms) when Trip mode ends by itself; missing = off
const LAST_SENT_KEY = "family_last_sent_v1"
const TRIP_DAYS = 30
const MIN_GAP_MS = 60 * 1000 // never send more than once a minute (battery + data)

export type FamilyPerson = {
  linkId: string
  userId: string
  name: string
  lat: number | null
  lng: number | null
  accuracy: number | null
  sharing: boolean
  sosAt: string | null
  updatedAt: string | null
}
export type FamilyWatcher = { linkId: string; name: string }
export type FamilyData = { premium: boolean; watching: FamilyPerson[]; watchers: FamilyWatcher[] }

// ─── Sending my location ─────────────────────────────────────────────────────

async function send(loc: { latitude: number; longitude: number; accuracy?: number | null }, sos = false) {
  const { error } = await supabase.rpc("family_report", {
    p_lat: loc.latitude,
    p_lng: loc.longitude,
    p_accuracy: loc.accuracy ?? null,
    p_battery: null,
    p_sharing: true,
    p_sos: sos,
  })
  if (!error) await AsyncStorage.setItem(LAST_SENT_KEY, String(Date.now()))
  return !error
}

// Runs in the background when the phone has a new location (must be at the top level).
TaskManager.defineTask(FAMILY_TASK, async ({ data, error }) => {
  if (error) return
  try {
    const until = Number(await AsyncStorage.getItem(ON_KEY))
    if (!until || Date.now() > until) {
      await stopTripMode()
      return
    }
    const last = Number(await AsyncStorage.getItem(LAST_SENT_KEY)) || 0
    if (Date.now() - last < MIN_GAP_MS) return
    const locs = (data as { locations?: Location.LocationObject[] } | undefined)?.locations
    const loc = locs?.[locs.length - 1]
    if (loc) await send(loc.coords)
  } catch {
    // offline: the next location will try again
  }
})

/** Is Trip mode (sharing my location) on? */
export async function isTripModeOn() {
  const until = Number(await AsyncStorage.getItem(ON_KEY))
  return Boolean(until && Date.now() < until)
}

export type StartResult = "ok" | "no-permission" | "no-background" | "error"

/**
 * Switch Trip mode on: asks for location "Always" (so it works with the app closed),
 * sends the location once now, then keeps sending in the background.
 */
export async function startTripMode(): Promise<StartResult> {
  try {
    const fg = await Location.requestForegroundPermissionsAsync()
    if (fg.status !== "granted") return "no-permission"
    const bg = await Location.requestBackgroundPermissionsAsync()
    await AsyncStorage.setItem(ON_KEY, String(Date.now() + TRIP_DAYS * 24 * 3600 * 1000))
    await reportNow()
    if (bg.status !== "granted") return "no-background" // still works while the app is open
    await Location.startLocationUpdatesAsync(FAMILY_TASK, {
      accuracy: Location.Accuracy.High,
      distanceInterval: 30, // metres
      timeInterval: 2 * 60 * 1000, // Android: about every 2 minutes
      deferredUpdatesInterval: 2 * 60 * 1000,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.Fitness, // walking
      showsBackgroundLocationIndicator: true, // iPhone: blue pill so the user always knows
      foregroundService: {
        notificationTitle: i18n.t("fam_fgTitle"),
        notificationBody: i18n.t("fam_fgBody"),
        notificationColor: "#C9A84C",
      },
    })
    return "ok"
  } catch (e) {
    console.log("[Family] start failed:", String(e))
    return "error"
  }
}

/** Switch Trip mode off (also tells the server the location is no longer live). */
export async function stopTripMode() {
  await AsyncStorage.removeItem(ON_KEY)
  try {
    if (await Location.hasStartedLocationUpdatesAsync(FAMILY_TASK)) await Location.stopLocationUpdatesAsync(FAMILY_TASK)
  } catch {}
  await supabase.rpc("family_sharing_off").then(() => {}, () => {})
}

/** Send my location right now (when the app opens, on "Ask for location", and for SOS). */
export async function reportNow(sos = false) {
  try {
    const perm = await Location.getForegroundPermissionsAsync()
    if (perm.status !== "granted") return false
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    return await send(pos.coords, sos)
  } catch {
    try {
      const last = await Location.getLastKnownPositionAsync()
      return last ? await send(last.coords, sos) : false
    } catch {
      return false
    }
  }
}

/** On app start / coming back: if Trip mode is on, send a fresh spot and make sure tracking still runs. */
export async function resumeTripMode() {
  if (!(await isTripModeOn())) {
    // Trip ended by itself while the app was closed
    if (await AsyncStorage.getItem(ON_KEY)) await stopTripMode()
    return
  }
  void reportNow()
  try {
    const bg = await Location.getBackgroundPermissionsAsync()
    if (bg.status === "granted" && !(await Location.hasStartedLocationUpdatesAsync(FAMILY_TASK))) {
      await AsyncStorage.removeItem(LAST_SENT_KEY)
      const until = await AsyncStorage.getItem(ON_KEY)
      await startTripMode()
      if (until) await AsyncStorage.setItem(ON_KEY, until) // keep the original end date
    }
  } catch {}
}

// ─── Family links ────────────────────────────────────────────────────────────

export async function loadFamily(): Promise<FamilyData | null> {
  const { data, error } = await supabase.rpc("family_list")
  if (error || !data) return null
  return data as FamilyData
}

/** Watcher (Premium): make a code to give to a family member. */
export async function createInvite(): Promise<string | null> {
  const { data, error } = await supabase.rpc("family_create_invite")
  return error ? null : (data as string)
}

export type AcceptResult = { ok: true; watcher: string } | { ok: false; reason: "invalid" | "expired" | "own" | "error" }

/** Sharer: type the code from your family member. */
export async function acceptInvite(code: string): Promise<AcceptResult> {
  const { data, error } = await supabase.rpc("family_accept_invite", { p_code: code })
  if (error) {
    const m = error.message || ""
    return { ok: false, reason: m.includes("expired") ? "expired" : m.includes("own code") ? "own" : m.includes("invalid") ? "invalid" : "error" }
  }
  return { ok: true, watcher: (data as { watcher: string }).watcher }
}

export async function stopLink(linkId: string) {
  const { error } = await supabase.rpc("family_stop", { p_link: linkId })
  return !error
}

export async function renameLink(linkId: string, label: string) {
  const { error } = await supabase.rpc("family_rename", { p_link: linkId, p_label: label })
  return !error
}

/** SOS (sharer) or "Ask for location now" (watcher): phone notification via family-alert. */
export async function sendFamilyAlert(kind: "sos" | "find", linkId?: string) {
  if (kind === "sos") await reportNow(true)
  const { data, error } = await supabase.functions.invoke("family-alert", { body: { kind, linkId } })
  if (error) return { ok: false as const }
  return { ok: true as const, wait: Boolean((data as { wait?: boolean })?.wait) }
}

/** Open walking directions to a spot in Apple Maps / Google Maps. */
export function directionsUrl(lat: number, lng: number) {
  return Platform.OS === "ios"
    ? `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`
    : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`
}

/** Trip mode on and a location in the last 15 minutes. */
export function isLive(p: Pick<FamilyPerson, "sharing" | "updatedAt">) {
  return Boolean(p.sharing && p.updatedAt && Date.now() - new Date(p.updatedAt).getTime() < 15 * 60 * 1000)
}

/** Pressed SOS in the last hour. */
export function isSosActive(p: Pick<FamilyPerson, "sosAt">) {
  return Boolean(p.sosAt && Date.now() - new Date(p.sosAt).getTime() < 60 * 60 * 1000)
}

/** "2 min ago", "1 h ago"... */
export function agoText(iso: string | null) {
  if (!iso) return i18n.t("fam_never")
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return i18n.t("fam_justNow")
  if (s < 3600) return i18n.t("fam_minAgo", { n: Math.floor(s / 60) })
  if (s < 86400) return i18n.t("fam_hAgo", { n: Math.floor(s / 3600) })
  return i18n.t("fam_dAgo", { n: Math.floor(s / 86400) })
}
