// Fake-account guard (Dec 2026: one person made 40+ accounts on one phone with temp-mail addresses).
// The app tells the server, once a day per account: "this account is open on this phone today".
//   * Which phone: Android ID (stays the same after reinstalling) / iPhone "ID for vendor".
//     If neither is available, a random ID made once and kept on the phone.
//   * Which days: an account only counts for agencies after it was used on 2 different days.
// The server (SQL: register_device) decides what counts; this file only reports.
import AsyncStorage from "@react-native-async-storage/async-storage"
import * as Application from "expo-application"
import { Platform } from "react-native"
import { supabase } from "./supabase"

const FALLBACK_KEY = "device_guard_id_v1"
let cachedId: string | null = null

function randomId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
}

/** A stable ID for this phone (not linked to the person, only used to group accounts). */
export async function deviceId(): Promise<string> {
  if (cachedId) return cachedId
  let id: string | null = null
  try {
    if (Platform.OS === "android") id = Application.getAndroidId() || null
    else if (Platform.OS === "ios") id = (await Application.getIosIdForVendorAsync()) || null
  } catch {}
  if (!id) {
    try {
      id = await AsyncStorage.getItem(FALLBACK_KEY)
      if (!id) {
        id = randomId()
        await AsyncStorage.setItem(FALLBACK_KEY, id)
      }
    } catch {
      id = randomId()
    }
  }
  cachedId = `${Platform.OS}:${id}`
  return cachedId
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** Report "this account is open on this phone today" (at most once a day per account). */
export async function noteAppOpen(userId: string | undefined | null) {
  if (!userId) return
  const key = `device_guard_seen_${userId}`
  try {
    if ((await AsyncStorage.getItem(key)) === today()) return
    const { error } = await supabase.rpc("register_device", { p_device: await deviceId(), p_platform: Platform.OS })
    if (!error) await AsyncStorage.setItem(key, today())
  } catch {
    // Offline or the SQL isn't installed yet: try again next time.
  }
}
