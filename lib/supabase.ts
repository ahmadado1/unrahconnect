import { createClient } from "@supabase/supabase-js";
import "react-native-url-polyfill/auto";
import { isDomAvailable, safeStorage } from "./safeStorage";

export const supabaseUrl = "https://yqabuipymbaylholmmoi.supabase.co"
export const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlxYWJ1aXB5bWJheWxob2xtbW9pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxNDc3ODIsImV4cCI6MjA5MzcyMzc4Mn0.tJly9kx4fdBzuNcyaM11ELLbu51q3AI8d2Vnq2LkYr0"

const canUseNativeStorage = isDomAvailable()

// Metro evaluates this module in Node (no native WebSocket on Node 20).
// React Native / browsers already provide WebSocket — only stub for Node bundling.
if (typeof (globalThis as any).WebSocket === "undefined") {
  ;(globalThis as any).WebSocket = class {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    readyState = 3
    close() {}
    send() {}
    addEventListener() {}
    removeEventListener() {}
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: safeStorage,
    autoRefreshToken: canUseNativeStorage,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

/**
 * The logged-in user from the session saved on the phone. Same result shape as
 * supabase.auth.getUser(), but WITHOUT a network call (getUser asks the server every time,
 * which made log in / log out / profile screens feel slow). The server still checks every
 * request with RLS, so this is only for showing things and knowing the user id.
 */
export async function getUserFast() {
  const session = await getSessionOrOffline()
  return { data: { user: session?.user ?? null }, error: null }
}

/** Where supabase-js keeps the session on the phone (its default key for this project). */
const AUTH_STORAGE_KEY = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`

/** The session saved on the phone, read directly (no refresh, no network). */
async function readStoredSession(): Promise<{ user: any; access_token?: string } | null> {
  try {
    const raw = await safeStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const session = parsed?.currentSession ?? parsed
    return session?.user?.id ? session : null
  } catch {
    return null
  }
}

/**
 * The session, also when offline.
 * When the hour-long access token has expired and there is no internet, supabase-js can't
 * refresh it, so getSession() returns no session for a while, even though the user never
 * logged out. The app then looked logged out and Premium switched off until the internet came
 * back. Here we fall back to the session saved on the phone in that case. It is only used to
 * SHOW things (name, Premium already paid for); the server still checks every request.
 */
export async function getSessionOrOffline(): Promise<{ user: any; access_token?: string } | null> {
  try {
    const { data, error } = await supabase.auth.getSession()
    if (data.session) return data.session
    // No session and no error = really logged out.
    if (!error) return null
  } catch {
    // network trouble: fall through to the saved copy
  }
  return readStoredSession()
}

const isInvalidSessionError = (message: string) =>
  message.includes("Refresh Token") ||
  message.includes("Invalid Refresh Token") ||
  message.includes("JWT")

/**
 * Save the app language on the account (user_metadata.language), so emails from the server
 * (welcome, Premium news) are written in the user's language. Only writes when it changed.
 */
export async function syncUserLanguage(language: string) {
  try {
    const lang = String(language || "en").slice(0, 2)
    const { data } = await supabase.auth.getSession()
    const user = data.session?.user
    if (!user || user.user_metadata?.language === lang) return
    await supabase.auth.updateUser({ data: { language: lang } })
  } catch {}
}

export async function clearLocalAuth() {
  await safeStorage.removeItem("cached_user")
  await supabase.auth.signOut({ scope: "local" })
}

export async function getValidSession() {
  const { data: { session }, error } = await supabase.auth.getSession()

  if (error) {
    if (isInvalidSessionError(error.message)) {
      await clearLocalAuth()
    }
    return null
  }

  return session
}

// Clear stale tokens on startup before auto-refresh throws
if (canUseNativeStorage) {
  supabase.auth.getSession().then(({ error }) => {
    if (error && isInvalidSessionError(error.message)) {
      clearLocalAuth()
    }
  }).catch(() => {})
}

// Checks if a specific item is already in the user's favorites
export const isFavorite = async (itemId: string, itemType: string) => {
  // Get the currently logged in user
  const { data: { user } } = await getUserFast()
  if (!user) return false

  // Search favorites table for a row matching this user, item and type
  const { data, error } = await supabase
    .from("favorites")
    .select("id")
    .eq("user_id", user.id)
    .eq("item_id", String(itemId))
    .eq("item_type", itemType)
    .maybeSingle()

  if (error) {
    console.error("isFavorite error:", error.message)
    return false
  }

  // If data exists it means it's already a favorite
  return !!data
}

// Adds or removes a favorite depending on current state
export const toggleFavorite = async (itemId: string, itemType: string) => {
  // Get the currently logged in user
  const { data: { user } } = await getUserFast()
  if (!user) return false

  // Check if already favorited
  const already = await isFavorite(itemId, itemType)

  if (already) {
    // Already a favorite — remove it from the table
    const { error } = await supabase
      .from("favorites")
      .delete()
      .eq("user_id", user.id)
      .eq("item_id", String(itemId))
      .eq("item_type", itemType)

    if (error) {
      console.error("toggleFavorite delete error:", error.message)
      return true
    }
  } else {
    // Not a favorite yet — add it to the table
    const { error } = await supabase
      .from("favorites")
      .insert({ user_id: user.id, item_id: String(itemId), item_type: itemType })

    if (error) {
      console.error("toggleFavorite insert error:", error.message)
      return false
    }
  }

  // Return the new state — true if now favorited, false if removed
  return !already
}

// Gets all completed phase ids for the current user
export const getUmrahProgress = async () => {
  // Get logged in user
  const { data: { user } } = await getUserFast()
  if (!user) return []

  // Get all completed phases for this user
  const { data } = await supabase
    .from("umrah_progress")
    .select("phase_id")
    .eq("user_id", user.id)

  // Return just the phase ids as an array like ["1", "2", "3"]
  return (data ?? []).map(row => row.phase_id)
}

// Marks a phase as complete or incomplete (toggles)
export const markPhaseComplete = async (phaseId: string) => {
  // Get logged in user
  const { data: { user } } = await getUserFast()
  if (!user) return

  // Check if already completed
  const { data } = await supabase
    .from("umrah_progress")
    .select("id")
    .eq("user_id", user.id)
    .eq("phase_id", phaseId)
    .single()

  if (data) {
    // Already completed — remove it (unmark)
    await supabase
      .from("umrah_progress")
      .delete()
      .eq("user_id", user.id)
      .eq("phase_id", phaseId)
    return false // Now incomplete
  } else {
    // Not completed — add it (mark as done)
    await supabase
      .from("umrah_progress")
      .insert({ user_id: user.id, phase_id: phaseId })
    return true // Now complete
  }
}



// Gets all completed Hajj phase ids for the current user
export const getHajjProgress = async () => {
  const { data: { user } } = await getUserFast()
  if (!user) return []

  const { data } = await supabase
    .from("hajj_progress")
    .select("phase_id")
    .eq("user_id", user.id)

  return (data ?? []).map(row => row.phase_id)
}

export const markHajjPhaseComplete = async (phaseId: string) => {
  const { data: { user } } = await getUserFast()
  if (!user) return

  const { data } = await supabase
    .from("hajj_progress")
    .select("id")
    .eq("user_id", user.id)
    .eq("phase_id", phaseId)
    .single()

  if (data) {
    await supabase.from("hajj_progress").delete().eq("user_id", user.id).eq("phase_id", phaseId)
    return false
  } else {
    await supabase.from("hajj_progress").insert({ user_id: user.id, phase_id: phaseId })
    return true
  }
}
supabase.auth.onAuthStateChange((event, session) => {
  if (session) {
    void safeStorage.setItem("cached_user", JSON.stringify(session.user))
  } else if (event === "SIGNED_OUT") {
    // Only a real log out clears it (offline, the session can be missing for a while).
    void safeStorage.removeItem("cached_user")
  }
})