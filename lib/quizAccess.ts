// Who can play the Daily Quiz.
// Premium users always can. While "quiz_free" is switched on in Supabase (table app_settings),
// every logged-in user can too: we use the quiz to bring people in while we advertise it.
// To switch it off later, run in Supabase SQL:
//   update public.app_settings set value = 'false' where key = 'quiz_free';
// No app update is needed either way.
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useState } from "react"
import { AppState } from "react-native"
import { usePremium } from "@/lib/premium"
import { supabase } from "@/lib/supabase"

const CACHE_KEY = "quiz_free_v1"

// Last known value, shared by every screen (starts as "free" until we hear from the server).
let freeNow = true
const listeners = new Set<(v: boolean) => void>()

function setFree(v: boolean) {
  if (v === freeNow) return
  freeNow = v
  listeners.forEach(fn => fn(v))
}

/** Ask Supabase whether the quiz is free for everyone right now (cached for offline). */
export async function refreshQuizFree() {
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY)
    if (cached !== null) setFree(cached === "1")
    const { data, error } = await supabase.from("app_settings").select("value").eq("key", "quiz_free").maybeSingle()
    if (error) return freeNow
    const v = data?.value === true || data?.value === "true"
    setFree(v)
    await AsyncStorage.setItem(CACHE_KEY, v ? "1" : "0")
  } catch {
    // Offline: keep the last known value.
  }
  return freeNow
}

/** Is the quiz free for everyone right now? (updates when the app comes back to the front) */
export function useQuizFree() {
  const [free, setState] = useState(freeNow)
  useEffect(() => {
    listeners.add(setState)
    void refreshQuizFree()
    const sub = AppState.addEventListener("change", s => {
      if (s === "active") void refreshQuizFree()
    })
    return () => {
      listeners.delete(setState)
      sub.remove()
    }
  }, [])
  return free
}

/** open: this person may play (Premium, or the quiz is free). loggedIn: needed to save scores and streaks. */
export function useQuizAccess() {
  const { isPremium } = usePremium()
  const free = useQuizFree()
  const [loggedIn, setLoggedIn] = useState(true)
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setLoggedIn(Boolean(data.session)))
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setLoggedIn(Boolean(session)))
    return () => data.subscription.unsubscribe()
  }, [])
  return { open: isPremium || free, free: free && !isPremium, isPremium, loggedIn }
}
