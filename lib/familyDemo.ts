// Family finder test helper (admin only, this phone only).
// Turns on a pretend family member called "Test" who walks in a slow circle about 150 m
// around you, so the Maps tab (pins, distance, "You're near…") can be checked with ONE phone.
// Nothing is sent to the server and no one else sees it. Turn it off in the Admin dashboard.
import AsyncStorage from "@react-native-async-storage/async-storage"
import type { FamilyPerson } from "./family"

const KEY = "family_demo_v1"

export async function isFamilyDemoOn() {
  return (await AsyncStorage.getItem(KEY).catch(() => null)) === "1"
}

export async function setFamilyDemo(on: boolean) {
  if (on) await AsyncStorage.setItem(KEY, "1").catch(() => {})
  else await AsyncStorage.removeItem(KEY).catch(() => {})
}

/** The pretend person, ~150 m from `me`, moving a little every few seconds. sos = show as SOS. */
export function demoPerson(me: { lat: number; lng: number }, sos = false): FamilyPerson {
  const angle = (Date.now() / 60000) * Math.PI * 2 // one full circle a minute
  const r = 0.00135 // ≈ 150 m
  return {
    linkId: "demo",
    userId: "demo",
    name: "Test",
    lat: me.lat + r * Math.sin(angle),
    lng: me.lng + (r * Math.cos(angle)) / Math.cos((me.lat * Math.PI) / 180),
    accuracy: 10,
    sharing: true,
    sosAt: sos ? new Date().toISOString() : null,
    updatedAt: new Date().toISOString(),
  }
}
