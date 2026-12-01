import i18n from "@/i18n"
import {
  fetchAndCacheIslamicEvents,
  getEventNotificationCopy,
  ISLAMIC_EVENTS_HIJRI,
  type IslamicEvent,
} from "@/lib/islamicEvents"
import { playPrayerAdhan, stopAdhan } from "@/lib/adhanAudio"
import { triggerPrayerAlert } from "@/lib/prayerAlert"
import { DEFAULT_ADHAN_ID, prayerNameFromNotification, type PrayerName } from "@/lib/prayerConstants"
import {
  ADHAN_RECITERS,
  getAdhanFullSoundName,
  getAdhanLockSoundName,
  resolveAdhanId,
} from "@/lib/adhanCatalog"
import {
  emptyKahfProgress,
  getKahfFridayDate,
  getKahfWeekId,
  loadKahfWeeklyProgress,
  KAHF_READER_ROUTE,
} from "@/lib/kahfWeekly"
import { parsePrayerTimeHourMinute, readCachedPrayerTimes } from "@/lib/prayerTimes"
import {
  HAJJ_JOURNEY_PHASES,
  UMRAH_JOURNEY_PHASES,
  journeyNotifKind,
  kahfNotifKind,
  mulkNotifKind,
  nextWeekdayAt,
  isSameLocalDay,
  type JourneyNotifKind,
  type KahfNotifKind,
  type MulkNotifKind,
} from "@/lib/progressNotifCopy"
import { loadLastReadState } from "@/lib/quranLastRead"
import { ayahCountForSurah } from "@/lib/quranSurahMeta"
import { AL_MULK_SURAH_NUMBER } from "@/lib/homeQuranCard"
import { getHajjProgress, getUmrahProgress } from "@/lib/supabase"
import { isPremiumNow } from "@/lib/premium"
import { loadOffPrayers, loadQuietPrayers, SYSTEM_ADHAN_KEY } from "@/lib/prayerToggles"
import AsyncStorage from "@react-native-async-storage/async-storage"
import * as Device from "expo-device"
import * as Location from "expo-location"
import * as Notifications from "expo-notifications"
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
} from "expo-notifications"
import {
  canScheduleExactAlarms,
  cancelAdhanAlarms,
  hasNativeAdhanPlayer,
  openExactAlarmSettings,
  isBatteryUnrestricted,
  openAndroidAppSettings,
  scheduleAdhanAlarms,
} from "@/modules/exact-alarm"
import {
  cancelIosAdhanAlarms,
  iosAlarmsAvailable,
} from "@/modules/adhan-alarm"
import { Alert, AppState, Linking, Platform } from "react-native"
import { adhanPartSounds, chainSupported, ensureAdhanParts, PART_STEP_SECONDS } from "@/lib/adhanChain"

/** One background download of the Adhan parts at a time. */
let partsDownloadRunning = false

/** iPhone: notification category of the first Adhan part (Stop button + "dismissed" event). */
export const ADHAN_CATEGORY = "uc-adhan"
/** iPhone full Adhan in parts: days that get at least the first part (the rest of the room goes to full Adhans). */
const IOS_CHAIN_MIN_DAYS = 2

export const PRAYER_CHANNEL_ID = "prayer-adhan"
/**
 * Android plays the full Adhan as the channel sound.
 * iOS plays the trimmed wav (Apple's notification sound limit is 30 seconds).
 * v15 replaces older channels so a reciter change is not stuck on the previous file.
 */
const PRAYER_CHANNEL_PREFIX = "prayer-adhan-v15"
const PRAYER_HORIZON_DAYS = 12
const IOS_PENDING_LIMIT = 64
const IOS_RESERVED_SLOTS = 8
/**
 * iPhone keeps at most 64 scheduled alerts in total and silently drops the rest.
 * Budget (worst case): prayers 7 days × 5 = 35, Islamic dates 6, Adhkar 2, Mulk 2,
 * Kahf 4, Salawat 2 (Premium, Friday), journey 5, test 1 = 57. That always stays under 64, so nothing gets dropped.
 */
const IOS_PRAYER_MAX_DAYS = 7
const ISLAMIC_LOOKAHEAD_DAYS = 60
const ISLAMIC_MAX_ALERTS = 6

type DesiredAlert = {
  identifier: string
  at: number
  /** Fingerprint of time + sound + language. Same fingerprint = alert is already right, leave it. */
  sig: string
  /** iPhone: add the Kaaba picture right before booking (see lib/notifImage.ts). */
  image?: boolean
  request: Notifications.NotificationRequestInput
}

function alertSig(notification: Notifications.NotificationRequest) {
  const data = notification.content.data as Record<string, unknown> | undefined
  return String(data?.sig ?? "")
}

/**
 * Make one group of alerts match the list we want, WITHOUT cancelling everything first.
 * Old way: cancel all → schedule again. If iOS paused the app halfway (you opened it for a
 * second and left), you were left with no Adhan / no Adhkar for the day.
 * New way: keep the ones that are already correct, remove only wrong ones, add only missing ones
 * (soonest first, so the next prayers are always there).
 */
async function syncAlertGroup(isMine: (identifier: string) => boolean, desired: DesiredAlert[]) {
  const pending = await Notifications.getAllScheduledNotificationsAsync()
  const wanted = new Map(desired.map(alert => [alert.identifier, alert]))
  const keep = new Set<string>()

  for (const notification of pending) {
    if (!isMine(notification.identifier)) continue
    const want = wanted.get(notification.identifier)
    if (want && alertSig(notification) === want.sig) {
      keep.add(notification.identifier)
      continue
    }
    await Notifications.cancelScheduledNotificationAsync(notification.identifier).catch(() => {})
  }

  let added = 0
  for (const alert of [...desired].sort((a, b) => a.at - b.at)) {
    if (keep.has(alert.identifier)) continue
    try {
      const attachments = alert.image
        ? await import("@/lib/notifImage").then(m => m.adhanImageAttachment(alert.identifier)).catch(() => null)
        : null
      await Notifications.scheduleNotificationAsync({
        ...alert.request,
        identifier: alert.identifier,
        content: {
          ...alert.request.content,
          ...(attachments ? { attachments: attachments as any } : {}),
          data: { ...(alert.request.content.data ?? {}), sig: alert.sig },
        },
      })
      added++
    } catch (error) {
      console.log(`[Notifications] Could not schedule ${alert.identifier}:`, error)
    }
  }
  return { kept: keep.size, added }
}

function isPrayerAlertId(identifier: string) {
  return (
    (identifier.startsWith("prayer-") && !identifier.startsWith("prayer-adhan-test")) ||
    identifier.startsWith("adhan-soon-") ||
    identifier === "adhan-reopen"
  )
}

/** Dev only: how many alerts are waiting on this phone (iPhone max is 64). */
async function logPendingAlerts(label: string) {
  if (!__DEV__) return
  const pending = await Notifications.getAllScheduledNotificationsAsync()
  const groups: Record<string, number> = {}
  for (const n of pending) {
    const key = n.identifier.split("-").slice(0, 2).join("-")
    groups[key] = (groups[key] ?? 0) + 1
  }
  console.log(`[Notifications] ${label}: ${pending.length} pending`, groups)
}

export function getPrayerChannelId(adhanId: string, isFajr = false) {
  return isFajr
    ? `${PRAYER_CHANNEL_PREFIX}-${adhanId}-fajr`
    : `${PRAYER_CHANNEL_PREFIX}-${adhanId}`
}

/** iOS: wav under 30s. Android: the full Adhan file. */
export function getNotificationAdhanSound(adhanId: string, isFajr = false) {
  if (Platform.OS === "android") return getAdhanFullSoundName(adhanId, isFajr)
  return getAdhanLockSoundName(adhanId, isFajr)
}

async function getSelectedAdhanId() {
  const id = resolveAdhanId(await AsyncStorage.getItem("selected_adhan"))
  // A Premium voice falls back to the free default when Premium has ended.
  const premiumVoice = ADHAN_RECITERS.find(r => r.id === id)?.premium
  if (premiumVoice && !(await isPremiumNow())) return DEFAULT_ADHAN_ID
  return id
}

async function ensureAndroidChannel(adhanId: string, isFajr: boolean) {
  const channelId = getPrayerChannelId(adhanId, isFajr)
  // Expo docs: provide ONLY the base filename (e.g. azan3_lock.wav)
  const adhanSound = getNotificationAdhanSound(adhanId, isFajr)

  await Notifications.setNotificationChannelAsync(channelId, {
    name: isFajr ? "Fajr Adhan" : "Prayer Adhan",
    description: "The full Adhan at prayer time. Tap the notification to keep listening in the app.",
    importance: Notifications.AndroidImportance.MAX,
    sound: adhanSound,
    enableVibrate: false,
    bypassDnd: false,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    audioAttributes: {
      usage: AndroidAudioUsage.NOTIFICATION,
      contentType: AndroidAudioContentType.SONIFICATION,
      flags: {
        enforceAudibility: false,
        requestHardwareAudioVideoSynchronization: false,
      },
    },
  })

  console.log("[Notifications] Android channel ready:", channelId, "sound:", adhanSound)
  return channelId
}

/** Android channel for prayers set to "notification only": the phone's normal notification sound. */
export const PRAYER_QUIET_CHANNEL_ID = "prayer-quiet-v1"
async function ensureQuietPrayerChannel() {
  await Notifications.setNotificationChannelAsync(PRAYER_QUIET_CHANNEL_ID, {
    name: "Prayer reminder (no Adhan)",
    description: "A normal notification at prayer time, for prayers you set to notification only.",
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  })
  return PRAYER_QUIET_CHANNEL_ID
}

export async function setupPrayerNotificationChannel(selectedAdhan?: string) {
  if (Platform.OS !== "android") return null

  const adhanId = resolveAdhanId(selectedAdhan || (await getSelectedAdhanId()))

  // Pre-create channels for every Adhan voice so switching never hits a missing channel.
  for (const reciter of ADHAN_RECITERS) {
    await ensureAndroidChannel(reciter.id, false)
    await ensureAndroidChannel(reciter.id, true)
  }

  // Remove silent / outdated channels (Android locks sound after channel create).
  await Notifications.deleteNotificationChannelAsync(PRAYER_CHANNEL_ID).catch(() => {})
  const retiredIds = [
    "1",
    "2",
    "3",
    "4",
    "5",
    "abdulbasit",
    "trablsy",
    "mulla",
    "bokhari",
    "ozcan",
    "minshawi",
    "noreen",
    ...ADHAN_RECITERS.map(reciter => reciter.id),
  ]
  for (const id of retiredIds) {
    for (const prefix of [
      "prayer-adhan-v2-",
      "prayer-adhan-v3-",
      "prayer-adhan-v4-",
      "prayer-adhan-v5-",
      "prayer-adhan-v6-silent-",
      "prayer-adhan-v7-",
      "prayer-adhan-v8-",
      "prayer-adhan-v9-",
      "prayer-adhan-v10-",
      "prayer-adhan-v11-",
      "prayer-adhan-v12-",
      "prayer-adhan-v13-",
      "prayer-adhan-v14-",
    ]) {
      await Notifications.deleteNotificationChannelAsync(`${prefix}${id}`).catch(() => {})
      await Notifications.deleteNotificationChannelAsync(`${prefix}${id}-fajr`).catch(() => {})
    }
  }

  return getPrayerChannelId(adhanId, false)
}

Notifications.setNotificationHandler({
  handleNotification: async notification => {
    const identifier = notification.request.identifier
    const appIsOpen = AppState.currentState === "active"
    const prayerWhileOpen = identifier.startsWith("prayer-") && appIsOpen
    const isAdhanPart = Boolean((notification.request.content.data as { adhanPart?: number } | undefined)?.adhanPart)
    if (isAdhanPart && appIsOpen) {
      return { shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false }
    }
    return {
      shouldShowAlert: true,
      // While the app is open the full Adhan plays inside the app, from the start.
      shouldPlaySound: !prayerWhileOpen,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }
  },
})

export async function requestNotificationPermission(): Promise<boolean> {
  if (!Device.isDevice) {
    console.log("Notifications only work on real devices")
    return false
  }

  const permissions = await Notifications.getPermissionsAsync()
  console.log("Notification permission (current):", permissions.status)

  if (permissions.status !== "granted") {
    // Already said no (or Android won't show the question again): don't open the permission
    // screen again — on Android that flips the app to the background and back, which made loops.
    if (permissions.status === "denied" || permissions.canAskAgain === false) return false
    if (notificationAsk) return notificationAsk
    notificationAsk = requestNotificationPermissionOnce().finally(() => {
      notificationAsk = null
    })
    return notificationAsk
  }

  // Android 13+ needs POST_NOTIFICATIONS; also ensure prayer channels exist early.
  if (Platform.OS === "android") {
    await setupPrayerNotificationChannel().catch(e =>
      console.warn("[Notifications] Android channel setup failed:", e)
    )
  }

  return true
}

let notificationAsk: Promise<boolean> | null = null

async function requestNotificationPermissionOnce(): Promise<boolean> {
  {
    const newPermissions = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
        allowCriticalAlerts: false,
      },
      android: {},
    })
    console.log("Notification permission (after request):", newPermissions.status)
    if (newPermissions.status !== "granted") return false
  }

  // Android 13+ needs POST_NOTIFICATIONS; also ensure prayer channels exist early.
  if (Platform.OS === "android") {
    await setupPrayerNotificationChannel().catch(e =>
      console.warn("[Notifications] Android channel setup failed:", e)
    )
  }

  return true
}

/** Verse of the day is shown in the app. Do not schedule a daily push for it. */
export async function scheduleDailyVerseNotification() {
  await Notifications.cancelScheduledNotificationAsync("daily-verse").catch(() => {})
  return false
}

/** Prevent overlapping cancel/schedule races that leave zero prayer alerts. */
let schedulePrayerChain: Promise<void> = Promise.resolve()

const EXACT_ALARM_ASKED_KEY = "exact_alarm_prompt_asked_at"
const BATTERY_ASKED_KEY = "battery_prompt_asked_at"
/** Ask again after this long if the user said "Not now" (the Adhan depends on it). */
const ASK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000
let exactAlarmPromptedThisProcess = false

const IOS_BANNER_ASKED_KEY = "ios_banner_prompt_asked_at"
let iosBannerPromptedThisProcess = false

/**
 * iPhone, phone in use (e.g. on Instagram): a "Temporary" banner slides away after a few seconds
 * and iPhone stops the notification sound with it, so the 30-second Adhan is cut short.
 * A "Persistent" banner stays until the user acts, and the Adhan plays its full 30 seconds.
 * Only the user can change it, so when the banner style is Temporary we explain and open Settings.
 * Asked again every few days (like the Android prompts) until it is Persistent.
 */
async function promptIosPersistentBannerIfNeeded() {
  if (Platform.OS !== "ios") return
  if (AppState.currentState !== "active" || iosBannerPromptedThisProcess) return
  try {
    const perm = await Notifications.getPermissionsAsync()
    if (perm.status !== "granted") return
    // 1 = Temporary banner, 2 = Persistent ("Alert"), 0 = no banners
    if (perm.ios?.alertStyle !== Notifications.IosAlertStyle.BANNER) return
    if (await askedRecently(IOS_BANNER_ASKED_KEY)) return
    iosBannerPromptedThisProcess = true
    await AsyncStorage.setItem(IOS_BANNER_ASKED_KEY, String(Date.now())).catch(() => {})
    setTimeout(() => {
      Alert.alert(
        i18n.t("iosBannerTitle", { defaultValue: "Hear the Adhan while using your phone" }),
        i18n.t("iosBannerBody", {
          defaultValue:
            "When you are using your phone, iPhone cuts the Adhan as soon as the banner slides away. Fix it once: Notifications → UmrahConnect → Banner Style → Persistent.",
        }),
        [
          { text: i18n.t("exactAlarmNotNow"), style: "cancel" },
          { text: i18n.t("iosBannerOpen", { defaultValue: "Open Settings" }), onPress: () => void Linking.openSettings() },
        ]
      )
    }, 1500)
  } catch {}
}

async function askedRecently(key: string) {
  const at = Number((await AsyncStorage.getItem(key).catch(() => null)) || 0)
  return Date.now() - at < ASK_AGAIN_MS
}

/**
 * Android 12+: without "Alarms & reminders" Android may deliver the Adhan very late (even an hour),
 * and then it can't play the sound. With it, the Adhan is an "alarm clock" alarm that is never delayed.
 * So we ask, and ask again every few days while it is off. After that, the battery setting:
 * "Unrestricted" stops Android (and Tecno, Infinix, Xiaomi, Samsung...) from pausing the app.
 */
async function promptAndroidExactAlarmIfNeeded() {
  if (Platform.OS !== "android") return
  if (AppState.currentState !== "active") return
  if (exactAlarmPromptedThisProcess) return
  const needsExact = !(typeof Platform.Version === "number" && Platform.Version < 31) && !canScheduleExactAlarms()

  if (needsExact) {
    if (await askedRecently(EXACT_ALARM_ASKED_KEY)) return
    exactAlarmPromptedThisProcess = true
    await AsyncStorage.setItem(EXACT_ALARM_ASKED_KEY, String(Date.now())).catch(() => {})
    await new Promise<void>(resolve => {
      Alert.alert(i18n.t("exactAlarmBody"), i18n.t("exactAlarmWhy"), [
        { text: i18n.t("exactAlarmNotNow"), style: "cancel", onPress: () => resolve() },
        {
          text: i18n.t("exactAlarmAllow"),
          onPress: () => {
            openExactAlarmSettings()
            const sub = AppState.addEventListener("change", state => {
              if (state !== "active") return
              sub.remove()
              if (canScheduleExactAlarms()) void reschedulePrayerNotificationsFromCache()
            })
            resolve()
          },
        },
      ], { cancelable: true, onDismiss: () => resolve() })
    })
    return
  }

  // Exact alarms OK: now the battery setting.
  if (isBatteryUnrestricted()) return
  if (await askedRecently(BATTERY_ASKED_KEY)) return
  exactAlarmPromptedThisProcess = true
  await AsyncStorage.setItem(BATTERY_ASKED_KEY, String(Date.now())).catch(() => {})
  await new Promise<void>(resolve => {
    Alert.alert(i18n.t("batteryTitle"), i18n.t("batteryBody"), [
      { text: i18n.t("exactAlarmNotNow"), style: "cancel", onPress: () => resolve() },
      { text: i18n.t("batteryOpen"), onPress: () => { openAndroidAppSettings(); resolve() } },
    ], { cancelable: true, onDismiss: () => resolve() })
  })
}

function formatClock(time: string) {
  const parsed = parsePrayerTimeHourMinute(time)
  if (!parsed) return time
  return `${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`
}

function localDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function prayerDisplayName(name: string) {
  return i18n.t(`prayerName${name}`, { defaultValue: name })
}

function prayerNotificationCopy(name: string, time: string, adhan = false) {
  const prayer = prayerDisplayName(name)
  const clock = formatClock(time)
  // iPhone plays 30 seconds of the Adhan: invite the tap that continues the full Adhan in the app.
  if (adhan && Platform.OS === "ios") {
    return {
      title: `🕌 ${i18n.t("prayerNotifTitle", { prayer, defaultValue: `Time for ${prayer}` })}`,
      body: i18n.t("prayerNotifBodyIos", {
        prayer,
        time: clock,
        defaultValue: `${prayer} at ${clock} · ▶ Tap to hear the full Adhan`,
      }),
    }
  }
  return {
    title: i18n.t("prayerNotifTitle", {
      prayer,
      defaultValue: `Time for ${prayer}`,
    }),
    body: i18n.t("prayerNotifBody", {
      prayer,
      time: clock,
      defaultValue: `${prayer} at ${clock}, tap to listen to the Adhan`,
    }),
  }
}

type HorizonDay = {
  date: Date
  fajr: string
  dhuhr: string
  asr: string
  maghrib: string
  isha: string
}

async function loadHorizon(lat: number, lng: number, today: HorizonDay): Promise<HorizonDay[]> {
  const method = lat >= 16 && lat <= 32 && lng >= 36 && lng <= 56 ? 4 : 5
  const byKey = new Map<string, HorizonDay>()
  const months = new Set<string>()
  for (let offset = 0; offset < PRAYER_HORIZON_DAYS; offset++) {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + offset)
    months.add(`${date.getFullYear()}-${date.getMonth() + 1}`)
  }

  try {
    for (const key of months) {
      const [year, month] = key.split("-").map(Number)
      const response = await fetch(
        `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${lat}&longitude=${lng}&method=${method}`
      )
      const payload = await response.json()
      if (payload?.code !== 200 || !Array.isArray(payload.data)) continue
      for (const day of payload.data) {
        const gregorian = day?.date?.gregorian
        const timings = day?.timings
        if (!gregorian || !timings?.Fajr) continue
        const monthNumber = Number(gregorian.month?.number ?? gregorian.month)
        const date = new Date(Number(gregorian.year), monthNumber - 1, Number(gregorian.day))
        date.setHours(0, 0, 0, 0)
        byKey.set(localDateKey(date), {
          date,
          fajr: timings.Fajr,
          dhuhr: timings.Dhuhr,
          asr: timings.Asr,
          maghrib: timings.Maghrib,
          isha: timings.Isha,
        })
      }
    }
  } catch (error) {
    console.log("[Notifications] Prayer calendar fetch failed:", error)
  }

  const days: HorizonDay[] = []
  for (let offset = 0; offset < PRAYER_HORIZON_DAYS; offset++) {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + offset)
    days.push(byKey.get(localDateKey(date)) ?? { ...today, date })
  }
  return days
}

async function cancelPrayerNotifications() {
  lastPrayerSig = "" // next booking must run again (e.g. alerts switched back on)
  // Android full-Adhan player alarms and iPhone AlarmKit alarms too (no-ops elsewhere / older builds).
  cancelAdhanAlarms()
  void cancelIosAdhanAlarms()
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()
  await Promise.all(
    scheduled
      .filter(
        notification =>
          notification.identifier.startsWith("prayer-") ||
          notification.identifier.startsWith("adhan-soon-") ||
          notification.identifier === "adhan-reopen"
      )
      .map(notification =>
        Notifications.cancelScheduledNotificationAsync(notification.identifier).catch(() => {})
      )
  )
}

type PrayerRow = { name: string; time: string; arabic: string }

function prayerRows(times: {
  fajr: string
  dhuhr: string
  asr: string
  maghrib: string
  isha: string
}): PrayerRow[] {
  return [
    { name: "Fajr", time: times.fajr, arabic: "الفجر" },
    { name: "Dhuhr", time: times.dhuhr, arabic: "الظهر" },
    { name: "Asr", time: times.asr, arabic: "العصر" },
    { name: "Maghrib", time: times.maghrib, arabic: "المغرب" },
    { name: "Isha", time: times.isha, arabic: "العشاء" },
  ]
}

export async function schedulePrayerNotifications(
  prayerTimes: {
    fajr: string
    dhuhr: string
    asr: string
    maghrib: string
    isha: string
  },
  selectedAdhan?: string
) {
  const run = async () => {
    const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
    if (notifEnabled === "false") {
      console.warn("[Notifications] Skipping prayer schedule, master notifications off")
      await cancelPrayerNotifications()
      return
    }
    const prayerAlerts = (await AsyncStorage.getItem("prayer_alerts_enabled")) !== "false"
    if (!prayerAlerts) {
      console.warn("[Notifications] Skipping prayer schedule, prayer alerts off")
      await cancelPrayerNotifications()
      return
    }

    const adhanId = resolveAdhanId(selectedAdhan || (await getSelectedAdhanId()))

    // Nothing changed since the last booking (same times, voice, prayer modes, language, day)?
    // Then the alarms are already right: skip. Budget Android phones were re-booking every
    // alarm and channel every 2 seconds. A real change (new voice, mode, day) books at once.
    const sig = JSON.stringify([
      prayerTimes,
      adhanId,
      [...(await loadOffPrayers())].sort(),
      [...(await loadQuietPrayers())].sort(),
      i18n.language,
      localDateKey(new Date()),
    ])
    if (sig === lastPrayerSig && Date.now() - lastPrayerAt < PRAYER_RESYNC_MS) return
    lastPrayerSig = sig
    lastPrayerAt = Date.now()

    // Find what keeps asking (logs who called if it happens a lot).
    prayerCallTimes = prayerCallTimes.filter(t => Date.now() - t < 60_000)
    prayerCallTimes.push(Date.now())
    if (prayerCallTimes.length > 5) console.warn("[Notifications] prayer booking asked often by:", new Error().stack)

    const granted = await requestNotificationPermission()
    if (!granted) {
      console.warn("[Notifications] Skipping prayer schedule, permission not granted")
      await cancelPrayerNotifications()
      return
    }
    await setupPrayerNotificationChannel(adhanId)

    const regularChannelId =
      Platform.OS === "android" ? getPrayerChannelId(adhanId, false) : null
    const fajrChannelId =
      Platform.OS === "android" ? getPrayerChannelId(adhanId, true) : null

    if (Platform.OS === "android") {
      await promptAndroidExactAlarmIfNeeded()
    } else {
      void promptIosPersistentBannerIfNeeded()
    }

    const cached = await readCachedPrayerTimes()
    const today: HorizonDay = {
      date: new Date(),
      fajr: prayerTimes.fajr,
      dhuhr: prayerTimes.dhuhr,
      asr: prayerTimes.asr,
      maghrib: prayerTimes.maghrib,
      isha: prayerTimes.isha,
    }
    const horizon =
      typeof cached?.latitude === "number" && typeof cached?.longitude === "number"
        ? await loadHorizon(cached.latitude, cached.longitude, today)
        : Array.from({ length: PRAYER_HORIZON_DAYS }, (_, offset) => {
            const date = new Date()
            date.setHours(0, 0, 0, 0)
            date.setDate(date.getDate() + offset)
            return { ...today, date }
          })

    // How many days fit? Count everything that is not a prayer alert.
    const pending = await Notifications.getAllScheduledNotificationsAsync()
    const others = pending.filter(n => !isPrayerAlertId(n.identifier)).length
    const room = Math.max(0, IOS_PENDING_LIMIT - IOS_RESERVED_SLOTS - others)
    // iPhone: ONE notification per prayer with the 30-second Adhan (Apple's limit), and
    // "tap / Play full Adhan" opens the app and continues the full Adhan. The old way (the full
    // Adhan as 5-6 notifications every 29 s) was too many notifications and only fit 2 days of
    // prayers in iPhone's 64-alert limit. Turned off; this way books 7 days ahead.
    const iosChain = false && Platform.OS === "ios" && chainSupported()
    const dayLimit =
      Platform.OS === "ios"
        ? Math.max(1, Math.min(iosChain ? IOS_CHAIN_MIN_DAYS : IOS_PRAYER_MAX_DAYS, Math.floor(room / 5)))
        : PRAYER_HORIZON_DAYS

    // Home-screen widget: the same days of prayer times (Premium; no-op without the widget).
    void import("@/lib/prayerWidget").then(m => m.updatePrayerWidget(horizon)).catch(() => {})

    // Prayers the user switched off, and prayers set to "notification only" (no Adhan).
    const offPrayers = await loadOffPrayers()
    const quietPrayers = await loadQuietPrayers()
    const quietChannelId =
      Platform.OS === "android" && quietPrayers.size > 0 ? await ensureQuietPrayerChannel() : null
    const desired: DesiredAlert[] = []
    for (const day of horizon.slice(0, dayLimit)) {
      const rows = prayerRows({
        fajr: day.fajr,
        dhuhr: day.dhuhr,
        asr: day.asr,
        maghrib: day.maghrib,
        isha: day.isha,
      })
      for (const prayer of rows) {
        if (offPrayers.has(prayer.name)) continue
        const parsed = parsePrayerTimeHourMinute(prayer.time)
        if (!parsed) continue
        const when = new Date(day.date)
        when.setHours(parsed.hour, parsed.minute, 0, 0)
        if (when.getTime() <= Date.now() + 1000) continue

        const isFajr = prayer.name === "Fajr"
        const quiet = quietPrayers.has(prayer.name)
        const sound = quiet ? "default" : getNotificationAdhanSound(adhanId, isFajr)
        const channelId = quiet ? quietChannelId : isFajr ? fajrChannelId : regularChannelId
        const copy = prayerNotificationCopy(prayer.name, prayer.time, !quiet)
        const dateKey = localDateKey(when)

        desired.push({
          identifier: `prayer-${prayer.name.toLowerCase()}-${dateKey}`,
          at: when.getTime(),
          sig: `${when.getTime()}|${sound}|${channelId ?? ""}|${i18n.language}|v3`,
          image: Platform.OS === "ios" && !quiet,
          request: {
            content: {
              title: copy.title,
              body: copy.body,
              sound,
              priority: Notifications.AndroidNotificationPriority.MAX,
              ...(Platform.OS === "ios"
                ? { interruptionLevel: "timeSensitive" as const, ...(quiet ? {} : { categoryIdentifier: ADHAN_CATEGORY }) }
                : {}),
              data: {
                screen: "prayer",
                prayerName: prayer.name,
                prayerAt: when.getTime(),
                alertMode: quiet ? "notify" : "adhan",
              },
              ...(Platform.OS === "android" && channelId ? { channelId } : {}),
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: when,
              ...(Platform.OS === "android" && channelId ? { channelId } : {}),
            },
          },
        })
      }
    }

    // Android with the native Adhan player (new builds): a background player plays the FULL Adhan
    // on the alarm volume (lock screen / other apps) and shows its own notification with a Stop button.
    // So the normal prayer notifications are not scheduled, otherwise the Adhan would play twice.
    // Older builds (no native player) keep the notification-sound way below.
    if (Platform.OS === "android" && hasNativeAdhanPlayer()) {
      const isQuiet = (d: DesiredAlert) =>
        ((d.request.content.data ?? {}) as { alertMode?: string }).alertMode === "notify"
      const quietAlerts = desired.filter(isQuiet)
      const alarms = desired.filter(d => !isQuiet(d)).map(d => {
        const content = d.request.content as { title?: string; body?: string; sound?: unknown }
        return {
          id: d.identifier,
          at: d.at,
          title: String(content.title ?? ""),
          body: String(content.body ?? ""),
          sound: String(content.sound ?? "").replace(/\.(mp3|wav)$/i, ""),
        }
      })
      const set = scheduleAdhanAlarms(alarms)
      if (set > 0 || alarms.length === 0) {
        await AsyncStorage.setItem(SYSTEM_ADHAN_KEY, "true").catch(() => {})
        // "Notification only" prayers stay normal notifications (no Adhan player).
        await syncAlertGroup(isPrayerAlertId, quietAlerts)
        console.log(`[Notifications] Android full-Adhan player: ${set} prayer alarms set, ${quietAlerts.length} quiet (adhan ${adhanId})`)
        return
      }
      console.warn("[Notifications] Native Adhan player failed, using notification sounds instead")
    }

    // iPhone: the FULL Adhan in 30-second parts (see lib/adhanChain.ts).
    // The prayer notification plays part 1. Parts 2, 3, ... follow every 29 seconds as notifications
    // with the same title (iPhone stays silent for a notification with no text), stacked as one group.
    // Only the next prayers get all parts (iPhone keeps 64 alerts); the others get part 1 (30 seconds)
    // and become full when the app books again (app opened, background refresh).
    if (Platform.OS === "ios") {
      // AlarmKit is not used any more (its sounds are also limited to 30 seconds): remove old alarms.
      if (iosAlarmsAvailable()) await cancelIosAdhanAlarms()
      await AsyncStorage.setItem(SYSTEM_ADHAN_KEY, "false").catch(() => {})
      if (iosChain) {
        const [regularParts, fajrParts] = await Promise.all([
          adhanPartSounds(adhanId, false),
          adhanPartSounds(adhanId, true),
        ])
        // Parts not on the phone yet (first time, or a new voice): book the normal 30-second Adhan
        // now, download the parts in the background, then book again with the full Adhan.
        // Never wait for the download here: a slow connection must not delay the prayer alerts.
        if (regularParts.length === 0 || fajrParts.length === 0) {
          if (!partsDownloadRunning) {
            partsDownloadRunning = true
            void ensureAdhanParts(adhanId)
              .then(async ok => {
                const ready = (await adhanPartSounds(adhanId, false)).length > 0
                if (ok && ready) await reschedulePrayerNotificationsFromCache(adhanId).catch(() => false)
              })
              .catch(() => {})
              .finally(() => {
                partsDownloadRunning = false
              })
          }
        }
        let budget = Math.max(0, room - desired.length)
        const extra: DesiredAlert[] = []
        for (const d of [...desired].sort((a, b) => a.at - b.at)) {
          const data = (d.request.content.data ?? {}) as { prayerName?: string; prayerAt?: number; alertMode?: string }
          if (data.alertMode === "notify") continue
          const parts = data.prayerName === "Fajr" ? fajrParts : regularParts
          if (parts.length < 2) continue
          if (budget < parts.length - 1) break
          budget -= parts.length - 1
          d.request.content.sound = parts[0]
          d.request.content.categoryIdentifier = ADHAN_CATEGORY
          d.request.content.data = { ...data, chain: d.identifier }
          d.sig = `${d.sig}|chain:${parts[0]}:${parts.length}`
          parts.slice(1).forEach((sound, i) => {
            const at = d.at + (i + 1) * PART_STEP_SECONDS * 1000
            extra.push({
              identifier: `${d.identifier}-p${String(i + 2).padStart(2, "0")}`,
              at,
              sig: `${at}|${sound}|titled`,
              request: {
                content: {
                  // iPhone does NOT play the sound of a notification that has no title and no text,
                  // so each part repeats the prayer title. iPhone stacks them under the app as one group,
                  // and opening the app / Stop / swiping clears the rest (stopAdhanChain).
                  title: String(d.request.content.title ?? ""),
                  body: String(d.request.content.body ?? ""),
                  sound,
                  categoryIdentifier: ADHAN_CATEGORY,
                  interruptionLevel: "timeSensitive" as const,
                  data: { chain: d.identifier, adhanPart: i + 2, prayerName: data.prayerName, prayerAt: d.at },
                },
                trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
              },
            })
          })
        }
        desired.push(...extra)
        if (extra.length) console.log(`[Notifications] iPhone full Adhan: ${extra.length} extra parts booked (adhan ${adhanId})`)
      }
    }

    const result = await syncAlertGroup(isPrayerAlertId, desired)
    console.log(
      `[Notifications] Prayer alerts: ${desired.length} over ${dayLimit} days (kept ${result.kept}, added ${result.added}, adhan ${adhanId}, ${Platform.OS})`
    )
    await logPendingAlerts("after prayers")
  }

  // Many screens ask to book prayer alerts (home, Umrah tab, prayer widget, alert service...).
  // Booking 55 alarms + all sound channels each time kept budget Android phones busy nonstop
  // (hundreds of times in a few minutes). Now requests that arrive while one is waiting are
  // merged: only the newest one runs.
  latestPrayerRun = run
  if (pendingPrayerRun) {
    await pendingPrayerRun
    return
  }
  const runLatest = () => {
    pendingPrayerRun = null
    const r = latestPrayerRun
    latestPrayerRun = null
    return r ? r() : undefined
  }
  const next = schedulePrayerChain.then(runLatest, runLatest)
  pendingPrayerRun = next.catch(() => {})
  schedulePrayerChain = pendingPrayerRun
  await next
}
let pendingPrayerRun: Promise<void> | null = null
let lastPrayerSig = ""
let lastPrayerAt = 0
let prayerCallTimes: number[] = []
const PRAYER_RESYNC_MS = 30 * 60 * 1000
let latestPrayerRun: (() => Promise<void>) | null = null

/**
 * iPhone test: the FULL Adhan in parts, starting in `seconds`. Uses the same parts as prayer time.
 * Returns "ok", "downloading" (parts not on the phone yet / no internet) or "unsupported" (old build).
 */
export async function scheduleTestFullAdhan(seconds = 20): Promise<"ok" | "downloading" | "unsupported"> {
  if (!chainSupported()) return "unsupported"
  const granted = await requestNotificationPermission()
  if (!granted) return "unsupported"
  const adhanId = resolveAdhanId(await getSelectedAdhanId())
  await ensureAdhanParts(adhanId).catch(() => false)
  const parts = await adhanPartSounds(adhanId, false)
  if (parts.length === 0) return "downloading"
  await stopAdhanChain("prayer-adhan-test")
  const start = Date.now() + seconds * 1000
  const copy = prayerNotificationCopy("Dhuhr", "")
  for (let i = 0; i < parts.length; i++) {
    const at = start + i * PART_STEP_SECONDS * 1000
    await Notifications.scheduleNotificationAsync({
      identifier: i === 0 ? "prayer-adhan-test" : `prayer-adhan-test-p${String(i + 1).padStart(2, "0")}`,
      content:
        i === 0
          ? {
              title: copy.title,
              body: i18n.t("adhanTestBody", { defaultValue: "Test: the full Adhan, lock your phone now." }),
              sound: parts[0],
              categoryIdentifier: ADHAN_CATEGORY,
              interruptionLevel: "timeSensitive" as const,
              data: { chain: "prayer-adhan-test", adhanTest: true },
            }
          : {
              // Parts need a title and text, otherwise iPhone stays silent.
              title: copy.title,
              body: i18n.t("adhanTestBody", { defaultValue: "Test: the full Adhan, lock your phone now." }),
              sound: parts[i],
              categoryIdentifier: ADHAN_CATEGORY,
              interruptionLevel: "timeSensitive" as const,
              data: { chain: "prayer-adhan-test", adhanPart: i + 1 },
            },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    })
  }
  return "ok"
}

/**
 * Fire a one-off Adhan lock-sound notification in ~60s so you can lock the phone and verify audio.
 */
export async function scheduleTestAdhanNotification(seconds = 15) {
  const granted = await requestNotificationPermission()
  if (!granted) {
    console.warn("[Notifications] Test Adhan blocked, permission not granted")
    return false
  }

  const adhanId = resolveAdhanId(await getSelectedAdhanId())
  const sound = getNotificationAdhanSound(adhanId, false)
  const channelId = await setupPrayerNotificationChannel(adhanId)

  await Notifications.cancelScheduledNotificationAsync("prayer-adhan-test").catch(() => {})

  console.log(
    "[Notifications] Scheduling TEST Adhan in",
    seconds,
    "s | sound:",
    sound,
    "| channel:",
    channelId,
    "| platform:",
    Platform.OS
  )

  await Notifications.scheduleNotificationAsync({
    identifier: "prayer-adhan-test",
    content: {
      title: "Test Prayer Notification",
      body: "Testing Adhan sound, lock your phone now",
      sound,
      priority: Notifications.AndroidNotificationPriority.MAX,
      ...(Platform.OS === "ios"
        ? { interruptionLevel: "timeSensitive" as const }
        : {}),
      data: { screen: "prayer", prayerName: "Dhuhr", test: true },
      ...(Platform.OS === "android" && channelId ? { channelId } : {}),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(5, Math.floor(seconds)),
      repeats: false,
      ...(Platform.OS === "android" && channelId ? { channelId } : {}),
    },
  })

  const pending = await Notifications.getAllScheduledNotificationsAsync()
  const test = pending.find(n => n.identifier === "prayer-adhan-test")
  console.log(
    "[Notifications] TEST scheduled OK:",
    !!test,
    "content.sound=",
    (test?.content as { sound?: string } | undefined)?.sound
  )

  return true
}

export async function reschedulePrayerNotificationsFromCache(selectedAdhan?: string) {
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") {
    await cancelPrayerNotifications()
    return false
  }

  const prayerAlerts = (await AsyncStorage.getItem("prayer_alerts_enabled")) !== "false"
  if (!prayerAlerts) {
    await cancelPrayerNotifications()
    return false
  }

  const { fetchAndCachePrayerTimes, isPrayerTimesCacheFresh, readCachedPrayerTimes } =
    await import("@/lib/prayerTimes")

  let times = await readCachedPrayerTimes()
  if (!isPrayerTimesCacheFresh(times)) {
    times = await fetchAndCachePrayerTimes({ force: true })
  }
  if (!times) return false

  await schedulePrayerNotifications(
    {
      fajr: times.Fajr,
      dhuhr: times.Dhuhr,
      asr: times.Asr,
      maghrib: times.Maghrib,
      isha: times.Isha,
    },
    selectedAdhan
  )
  return true
}

export async function scheduleDailyDhikrReminders() {
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false

  const morningEnabled = (await AsyncStorage.getItem("adhkar_morning_enabled")) !== "false"
  const eveningEnabled = (await AsyncStorage.getItem("adhkar_evening_enabled")) !== "false"

  const morningHour = Number((await AsyncStorage.getItem("adhkar_morning_hour")) ?? "8")
  const morningMinute = Number((await AsyncStorage.getItem("adhkar_morning_minute")) ?? "0")
  const eveningHour = Number((await AsyncStorage.getItem("adhkar_evening_hour")) ?? "17")
  const eveningMinute = Number((await AsyncStorage.getItem("adhkar_evening_minute")) ?? "0")

  const slots: Array<{
    id: string
    hour: number
    minute: number
    title: string
    body: string
    period: "morning" | "evening"
    route: string
  }> = []

  if (morningEnabled) {
    slots.push({
      id: "adhkar-reminder-morning",
      hour: Number.isFinite(morningHour) ? morningHour : 8,
      minute: Number.isFinite(morningMinute) ? morningMinute : 0,
      title: i18n.t("morningAdhkarNotifTitle"),
      body: i18n.t("morningAdhkarNotifBody"),
      period: "morning",
      route: "/MorningAdhkarScreen",
    })
  }
  if (eveningEnabled) {
    slots.push({
      id: "adhkar-reminder-evening",
      hour: Number.isFinite(eveningHour) ? eveningHour : 17,
      minute: Number.isFinite(eveningMinute) ? eveningMinute : 0,
      title: i18n.t("eveningAdhkarNotifTitle"),
      body: i18n.t("eveningAdhkarNotifBody"),
      period: "evening",
      route: "/EveningAdhkarScreen",
    })
  }

  // Old ids from earlier versions
  for (const id of ["dhikr-reminder", "dhikr-reminder-morning", "dhikr-reminder-evening"]) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  }

  if (Platform.OS === "android" && slots.length > 0) {
    await Notifications.setNotificationChannelAsync("adhkar-reminders", {
      name: "Morning & Evening Adhkar",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
      vibrationPattern: [0, 200, 100, 200],
      enableVibrate: true,
    })
  }

  const desired: DesiredAlert[] = slots.map(slot => ({
    identifier: slot.id,
    at: nextLocalTime(slot.hour, slot.minute).getTime(),
    sig: `${slot.hour}:${slot.minute}|${i18n.language}`,
    request: {
      content: {
        title: slot.title,
        body: slot.body,
        sound: true,
        data: {
          screen: "adhkar",
          period: slot.period,
          route: slot.route,
        },
        ...(Platform.OS === "android" ? { channelId: "adhkar-reminders" } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: slot.hour,
        minute: slot.minute,
        ...(Platform.OS === "android" ? { channelId: "adhkar-reminders" } : {}),
      },
    },
  }))

  await syncAlertGroup(id => id.startsWith("adhkar-reminder-"), desired)
  return true
}

/** @deprecated Use scheduleDailyDhikrReminders — kept for compatibility */
export async function scheduleDhikrReminder(_hour?: number, _minute?: number) {
  return scheduleDailyDhikrReminders()
}

const AL_KAHF_NOTIF_IDS = [
  "al-kahf-thursday-eve",
  "al-kahf-friday",
  "al-kahf-friday-next",
  "al-kahf-friday-evening",
] as const

function kahfNotifCopy(kind: KahfNotifKind): { title: string; body: string } {
  switch (kind) {
    case "continue":
      return {
        title: i18n.t("alKahfNotifFriContinueTitle", { defaultValue: "Continue Surah Al-Kahf" }),
        body: i18n.t("alKahfNotifFriContinueBody", {
          defaultValue: "Pick up Surah Al-Kahf from where you stopped.",
        }),
      }
    case "finish":
      return {
        title: i18n.t("alKahfNotifFriFinishTitle", { defaultValue: "Finish your Kahf" }),
        body: i18n.t("alKahfNotifFriFinishBody", {
          defaultValue: "You're almost there, finish Surah Al-Kahf before Friday ends.",
        }),
      }
    case "dontMiss":
      return {
        title: i18n.t("alKahfNotifFriDontMissTitle", { defaultValue: "Don't miss Surah Al-Kahf today" }),
        body: i18n.t("alKahfNotifFriDontMissBody", {
          defaultValue: "It's Friday, take a moment to read Surah Al-Kahf.",
        }),
      }
    case "start":
    default:
      return {
        title: i18n.t("alKahfNotifThuStartTitle", { defaultValue: "Start reciting Surah Al-Kahf" }),
        body: i18n.t("alKahfNotifThuStartBody", {
          defaultValue: "Tomorrow is Friday, start Surah Al-Kahf when you're ready.",
        }),
      }
  }
}

function kahfNotifContent(kind: KahfNotifKind) {
  const copy = kahfNotifCopy(kind)
  return {
    title: copy.title,
    body: copy.body,
    sound: true as const,
    data: {
      screen: "al-kahf",
      route: KAHF_READER_ROUTE,
      surah: 18,
    },
    ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
  }
}

async function cancelAlKahfReminders() {
  for (const id of AL_KAHF_NOTIF_IDS) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  }
}

const AL_MULK_NOTIF_ID = "al-mulk-night"
const AL_MULK_NOTIF_ID_NEXT = "al-mulk-night-next"

function mulkNotifCopy(kind: MulkNotifKind): { title: string; body: string } {
  switch (kind) {
    case "continue":
      return {
        title: i18n.t("alMulkNotifContinueTitle", { defaultValue: "Continue Surah Al-Mulk" }),
        body: i18n.t("alMulkNotifContinueBody", {
          defaultValue: "Pick up Surah Al-Mulk from where you stopped.",
        }),
      }
    case "finish":
      return {
        title: i18n.t("alMulkNotifFinishTitle", { defaultValue: "Finish Surah Al-Mulk" }),
        body: i18n.t("alMulkNotifFinishBody", {
          defaultValue: "Finish Surah Al-Mulk before you sleep.",
        }),
      }
    default:
      return {
        title: i18n.t("alMulkNotifStartTitle", {
          defaultValue: i18n.t("alMulkNotifTitle", { defaultValue: "Surah Al-Mulk" }),
        }),
        body: i18n.t("alMulkNotifStartBody", {
          defaultValue: i18n.t("alMulkNotifBody", {
            defaultValue: "Read Surah Al-Mulk before you sleep.",
          }),
        }),
      }
  }
}

function mulkNotifContent(kind: MulkNotifKind = "start") {
  const copy = mulkNotifCopy(kind)
  return {
    title: copy.title,
    body: copy.body,
    sound: true as const,
    data: {
      screen: "al-mulk",
      route: "/quran/mulk",
      surah: 67,
    },
    ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
  }
}

async function ensureQuranReminderChannel() {
  if (Platform.OS !== "android") return
  await Notifications.setNotificationChannelAsync("quran-reminders", {
    name: "Quran Reminders",
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: "default",
    vibrationPattern: [0, 200, 100, 200],
    enableVibrate: true,
  })
}

function nextLocalTime(hour: number, minute: number, now = new Date(), extraDays = 0): Date {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0)
  target.setDate(target.getDate() + extraDays)
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1)
  return target
}

/** Nightly Al-Mulk reminder around 10pm, including Friday nights. */
export async function scheduleAlMulkReminder() {
  await Notifications.cancelScheduledNotificationAsync(AL_MULK_NOTIF_ID).catch(() => {})
  await Notifications.cancelScheduledNotificationAsync(AL_MULK_NOTIF_ID_NEXT).catch(() => {})

  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false

  await ensureQuranReminderChannel()

  const now = new Date()
  // Premium = guided: "continue from ayah X", "finish before you sleep", no reminder if already read.
  // Free = the same simple "Read Surah Al-Mulk" reminder every night.
  const guided = await isPremiumNow()
  const lastRead = (await loadLastReadState()).entries.find(e => e.surahNumber === AL_MULK_SURAH_NUMBER)
  const readToday = Boolean(lastRead && isSameLocalDay(lastRead.registeredAt, now))
  // Ticked tonight (read to the end, or listened to the end) → no reminder tonight.
  const { isMulkCompleteTonight } = await import("@/lib/mulkNightly")
  const doneTonight = await isMulkCompleteTonight(now).catch(() => false)
  const tonightKind: MulkNotifKind = guided
    ? doneTonight
      ? "skip"
      : mulkNotifKind({
        lastAyah: lastRead?.ayah ?? null,
        ayahCount: ayahCountForSurah(AL_MULK_SURAH_NUMBER),
        readToday,
      })
    : "start"

  const tonight = nextLocalTime(22, 0, now)
  const isTonight = tonight.getDate() === now.getDate() && tonight.getMonth() === now.getMonth()
  const firstKind: MulkNotifKind = isTonight && tonightKind !== "skip" ? tonightKind : "start"
  const firstAt = isTonight && tonightKind === "skip" ? nextLocalTime(22, 0, now, 1) : tonight
  const secondAt = new Date(firstAt)
  secondAt.setDate(secondAt.getDate() + 1)

  await Notifications.scheduleNotificationAsync({
    identifier: AL_MULK_NOTIF_ID,
    content: mulkNotifContent(firstKind),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: firstAt,
      ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
    },
  })

  await Notifications.scheduleNotificationAsync({
    identifier: AL_MULK_NOTIF_ID_NEXT,
    content: mulkNotifContent("start"),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: secondAt,
      ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
    },
  })

  return true
}

// ─── Friday Salawat on the Prophet ﷺ (Premium) ─────────────────────────────
// Two gentle reminders on the next Friday (10:00 and 16:30). Tapping opens the dhikr counter.
const SALAWAT_NOTIF_IDS = ["salawat-friday-am", "salawat-friday-pm"]

export async function scheduleSalawatReminder() {
  for (const id of SALAWAT_NOTIF_IDS) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  }
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false
  if (!(await isPremiumNow())) return false

  await ensureQuranReminderChannel()
  const now = new Date()
  const times = [nextWeekdayAt(5, 10, 0, now), nextWeekdayAt(5, 16, 30, now)]
  for (let i = 0; i < times.length; i++) {
    await Notifications.scheduleNotificationAsync({
      identifier: SALAWAT_NOTIF_IDS[i],
      content: {
        title: i18n.t("salawatNotifTitle", { defaultValue: "Jumu'ah Mubarak ﷺ" }),
        body: i18n.t("salawatNotifBody", {
          defaultValue: "Send blessings on the Prophet ﷺ today. Tap to count your Salawat.",
        }),
        sound: true,
        data: { screen: "dhikr", route: "/dhikr", id: "salawat" },
        ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: times[i],
        ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
      },
    })
  }
  return true
}

async function fridayEveningDate(now = new Date()): Promise<Date | null> {
  const friday = getKahfFridayDate(now)
  const maghrib = (await readCachedPrayerTimes())?.Maghrib
  const parsed = maghrib ? parsePrayerTimeHourMinute(maghrib) : null
  friday.setHours(parsed?.hour ?? 18, parsed?.minute ?? 0, 0, 0)
  if (friday.getTime() <= now.getTime()) return null
  return friday
}

async function scheduleKahfDate(id: string, date: Date, kind: KahfNotifKind) {
  if (kind === "skip") return
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: kahfNotifContent(kind),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
    },
  })
}

/** Weekly Kahf reminders: Thu 9pm start, Fri 9:30am + evening from this week's progress. */
export async function scheduleAlKahfReminder() {
  await cancelAlKahfReminders()

  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false

  if (Platform.OS === "android") {
    await ensureQuranReminderChannel()
  }

  const now = new Date()
  // Premium = guided by this week's reading progress (continue / finish / skip when done, plus a Friday-evening nudge).
  // Free = simple reminders: Thursday night "start" and Friday morning "don't miss".
  const guided = await isPremiumNow()
  const progress = guided ? await loadKahfWeeklyProgress(now) : emptyKahfProgress(now)

  await Notifications.scheduleNotificationAsync({
    identifier: "al-kahf-thursday-eve",
    content: kahfNotifContent("start"),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: 5, // Thursday
      hour: 21,
      minute: 0,
    },
  })

  const nextFriAm = nextWeekdayAt(5, 9, 30, now)
  const sameWeekAsNextAm = getKahfWeekId(nextFriAm) === getKahfWeekId(now)
  const nextAmProgress = sameWeekAsNextAm ? progress : emptyKahfProgress(nextFriAm)
  const nextAmKind = kahfNotifKind("FriAm", nextAmProgress)

  if (nextAmKind === "skip") {
    const following = new Date(nextFriAm)
    following.setDate(following.getDate() + 7)
    await scheduleKahfDate("al-kahf-friday", following, "dontMiss")
    const afterThat = new Date(following)
    afterThat.setDate(afterThat.getDate() + 7)
    await scheduleKahfDate("al-kahf-friday-next", afterThat, "dontMiss")
  } else {
    await scheduleKahfDate("al-kahf-friday", nextFriAm, nextAmKind)
    const following = new Date(nextFriAm)
    following.setDate(following.getDate() + 7)
    await scheduleKahfDate("al-kahf-friday-next", following, "dontMiss")
  }

  const eveKind = guided ? kahfNotifKind("FriEve", progress) : "skip"
  const eveningAt = eveKind === "skip" ? null : await fridayEveningDate(now)
  if (eveningAt) {
    await scheduleKahfDate("al-kahf-friday-evening", eveningAt, eveKind)
  }

  return true
}

function journeyNotifCopy(
  type: "umrah" | "hajj",
  kind: Exclude<JourneyNotifKind, "skip">,
  phaseName: string,
): { title: string; body: string } {
  const label = type === "hajj" ? "Hajj" : "Umrah"
  const prefix = type === "hajj" ? "journeyHajj" : "journeyUmrah"
  if (kind === "start") {
    return {
      title: i18n.t(`${prefix}StartTitle`, { defaultValue: `Start your ${label} journey` }),
      body: i18n.t(`${prefix}StartBody`, {
        phase: phaseName,
        defaultValue: `Begin with ${phaseName}. Open UmrahConnect to start.`,
      }),
    }
  }
  if (kind === "finish") {
    return {
      title: i18n.t(`${prefix}FinishTitle`, { defaultValue: `Finish your ${label} journey` }),
      body: i18n.t(`${prefix}FinishBody`, {
        phase: phaseName,
        defaultValue: `You're on ${phaseName}, open UmrahConnect to finish.`,
      }),
    }
  }
  return {
    title: i18n.t(`${prefix}ContinueTitle`, { defaultValue: `Continue your ${label} journey` }),
    body: i18n.t(`${prefix}ContinueBody`, {
      phase: phaseName,
      defaultValue: `Pick up at ${phaseName}. Open UmrahConnect to continue.`,
    }),
  }
}

const JOURNEY_WELCOME_KEY = "journey_welcome_at"
const JOURNEY_OCCASIONAL_KEY = "journey_occasional_at"
const JOURNEY_NEAR_KEY = "journey_near_burst_at"
const JOURNEY_ARAFAH_KEY = "journey_arafah_for"
const OCCASIONAL_GAP_MS = 21 * 24 * 60 * 60 * 1000
const NEAR_GAP_MS = 14 * 24 * 60 * 60 * 1000

/** Saudi Arabia plus the approaches used by pilgrims (Red Sea and Gulf). */
export function isNearSaudiCoords(latitude: number, longitude: number) {
  return latitude >= 15.5 && latitude <= 32.5 && longitude >= 34 && longitude <= 56.5
}

function morningOn(base: Date, hour = 9) {
  const d = new Date(base)
  d.setHours(hour, 0, 0, 0)
  return d
}

function addDays(base: Date, days: number) {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return morningOn(d)
}

async function cancelDailyJourneyNotifications() {
  await Promise.all(
    ["journey-reminder", "journey-reminder-umrah", "journey-reminder-hajj"].map(id =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
    )
  )
}

async function activeJourney(): Promise<"umrah" | "hajj" | null> {
  const [umrah, hajj] = await Promise.all([getUmrahProgress(), getHajjProgress()])
  const umrahOpen = umrah.length < UMRAH_JOURNEY_PHASES
  const hajjOpen = hajj.length < HAJJ_JOURNEY_PHASES
  if (!umrahOpen && !hajjOpen) return null
  if (hajj.length > 0 && hajjOpen) return "hajj"
  if (umrah.length > 0 && umrahOpen) return "umrah"
  if (umrahOpen) return "umrah"
  return "hajj"
}

async function scheduleJourneyAt(
  id: string,
  when: Date,
  type: "umrah" | "hajj",
  phaseName: string,
) {
  if (when.getTime() <= Date.now()) return
  const completed = type === "hajj" ? await getHajjProgress() : await getUmrahProgress()
  const total = type === "hajj" ? HAJJ_JOURNEY_PHASES : UMRAH_JOURNEY_PHASES
  const kind = journeyNotifKind(completed.length, total)
  if (kind === "skip") return
  const copy = journeyNotifCopy(type, kind, phaseName)
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: copy.title,
      body: copy.body,
      sound: true,
      data: { type },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: when,
    },
  })
}

async function isNearSaudi() {
  try {
    const perm = await Location.getForegroundPermissionsAsync()
    if (perm.status !== "granted") return false
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })
    return isNearSaudiCoords(pos.coords.latitude, pos.coords.longitude)
  } catch {
    return false
  }
}

/** Progress updates refresh the same sparse schedule. They do not add a daily alarm. */
export async function scheduleJourneyReminder(_phaseName?: string, _type?: "umrah" | "hajj") {
  return scheduleJourneyReminders()
}

const UMRAH_PHASE_TITLE_KEYS = [
  "phase_umrah_1_title",
  "phase_umrah_2_title",
  "phase_umrah_3_title",
  "phase_umrah_4_title",
  "phase_umrah_5_title",
  "phase_umrah_6_title",
  "phase_umrah_7_title",
] as const

const HAJJ_PHASE_TITLE_KEYS = [
  "phase_hajj_1_title",
  "phase_hajj_2_title",
  "phase_hajj_3_title",
  "phase_hajj_4_title",
  "phase_hajj_5_title",
  "phase_hajj_6_title",
  "phase_hajj_7_title",
  "phase_hajj_8_title",
  "phase_hajj_9_title",
] as const

/** One welcome after install, then about every three weeks. Near Saudi: two mornings. Before Arafah: one extra reminder. */
export async function scheduleJourneyReminders() {
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  await cancelDailyJourneyNotifications()
  if (notifEnabled === "false") {
    await Promise.all(
      ["journey-welcome", "journey-occasional", "journey-near-1", "journey-near-2", "journey-arafah"].map(id =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
      )
    )
    return false
  }

  const type = await activeJourney()
  if (!type) {
    await Promise.all(
      ["journey-welcome", "journey-occasional", "journey-near-1", "journey-near-2", "journey-arafah"].map(id =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
      )
    )
    return false
  }

  const done = type === "hajj" ? await getHajjProgress() : await getUmrahProgress()
  const keys = type === "hajj" ? HAJJ_PHASE_TITLE_KEYS : UMRAH_PHASE_TITLE_KEYS
  const phaseName = i18n.t(keys[done.length] ?? keys[0])
  const now = new Date()

  const welcomeRaw = await AsyncStorage.getItem(JOURNEY_WELCOME_KEY)
  let welcomeAt = welcomeRaw ? Number(welcomeRaw) : 0
  if (!welcomeAt) {
    welcomeAt = addDays(now, 1).getTime()
    await AsyncStorage.setItem(JOURNEY_WELCOME_KEY, String(welcomeAt))
    await scheduleJourneyAt("journey-welcome", new Date(welcomeAt), type, phaseName)
  }

  const occasionalRaw = await AsyncStorage.getItem(JOURNEY_OCCASIONAL_KEY)
  let occasionalAt = occasionalRaw ? Number(occasionalRaw) : 0
  if (!occasionalAt || occasionalAt <= now.getTime()) {
    occasionalAt = Math.max(welcomeAt + OCCASIONAL_GAP_MS, now.getTime() + OCCASIONAL_GAP_MS)
    await AsyncStorage.setItem(JOURNEY_OCCASIONAL_KEY, String(occasionalAt))
  }
  await Notifications.cancelScheduledNotificationAsync("journey-occasional").catch(() => {})
  await scheduleJourneyAt("journey-occasional", new Date(occasionalAt), type, phaseName)

  if (await isNearSaudi()) {
    const burstRaw = await AsyncStorage.getItem(JOURNEY_NEAR_KEY)
    const burstAt = burstRaw ? Number(burstRaw) : 0
    if (!burstAt || now.getTime() - burstAt > NEAR_GAP_MS) {
      await scheduleJourneyAt("journey-near-1", addDays(now, 1), type, phaseName)
      await scheduleJourneyAt("journey-near-2", addDays(now, 2), type, phaseName)
      await AsyncStorage.setItem(JOURNEY_NEAR_KEY, String(now.getTime()))
    }
  }

  const hajjOpen = (await getHajjProgress()).length < HAJJ_JOURNEY_PHASES
  if (hajjOpen) {
    const events = await fetchAndCacheIslamicEvents().catch(() => [])
    const arafah = events.find(event => event.baseId === "arafah")
    if (arafah) {
      const already = await AsyncStorage.getItem(JOURNEY_ARAFAH_KEY)
      if (already !== arafah.gregorianDate) {
        const lead = new Date(arafah.gregorianYear, arafah.gregorianMonth - 1, arafah.gregorianDay)
        lead.setDate(lead.getDate() - 2)
        const when = morningOn(lead)
        if (when.getTime() > now.getTime()) {
          await scheduleJourneyAt("journey-arafah", when, "hajj", phaseName)
          await AsyncStorage.setItem(JOURNEY_ARAFAH_KEY, arafah.gregorianDate)
        }
      }
    }
  }

  return true
}

export async function scheduleIslamicDateReminders() {
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false

  const islamicEnabled = (await AsyncStorage.getItem("islamic_dates_enabled")) !== "false"
  if (!islamicEnabled) {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync()
    for (const notif of scheduled) {
      if (notif.identifier.startsWith("islamic-")) {
        await Notifications.cancelScheduledNotificationAsync(notif.identifier).catch(() => {})
      }
    }
    return false
  }

  if (!Device.isDevice) {
    console.log("Islamic date notifications only work on real devices")
    return false
  }

  const events = await fetchAndCacheIslamicEvents()
  if (!events.length) return false


  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("islamic-events", {
      name: "Islamic Calendar",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 250, 250, 250],
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    })
  }

  const now = Date.now()
  const eveIds = new Set(
    ISLAMIC_EVENTS_HIJRI.filter(e => e.eveReminder).map(e => e.id)
  )

  const horizonEnd = now + ISLAMIC_LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000
  const desired: DesiredAlert[] = []

  const islamicAlert = (identifier: string, date: Date, event: IslamicEvent, kind: "day" | "eve"): DesiredAlert => {
    const copy = getEventNotificationCopy(event, kind)
    return {
      identifier,
      at: date.getTime(),
      sig: `${date.getTime()}|${i18n.language}`,
      request: {
        content: {
          title: copy.title,
          body: copy.body,
          sound: true,
          data: {
            screen: "islamic-calendar",
            eventId: event.id,
            baseId: event.baseId,
          },
          ...(Platform.OS === "android" ? { channelId: "islamic-events" } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          ...(Platform.OS === "android" ? { channelId: "islamic-events" } : {}),
        },
      },
    }
  }

  for (const event of events) {
    const dayOf = buildEventDate(event, 8, 0)
    if (dayOf && dayOf.getTime() > now) {
      desired.push(islamicAlert(`islamic-${event.id}-day`, dayOf, event, "day"))
    }

    if (!eveIds.has(event.baseId)) continue

    // Laylatul Qadr: evening of the day itself (night of power)
    const isLaylatulQadr = event.baseId === "laylatul-qadr"
    const eve = buildEventDate(event, 20, 0)
    if (eve && !isLaylatulQadr) eve.setDate(eve.getDate() - 1)
    if (eve && eve.getTime() > now) {
      desired.push(islamicAlert(`islamic-${event.id}-eve`, eve, event, "eve"))
    }
  }

  // Only the next few: the rest get scheduled later when the app is opened again.
  const soon = desired
    .filter(alert => alert.at <= horizonEnd)
    .sort((a, b) => a.at - b.at)
    .slice(0, ISLAMIC_MAX_ALERTS)

  await syncAlertGroup(id => id.startsWith("islamic-"), soon)
  console.log(`Scheduled ${soon.length} Islamic calendar notifications`)
  return soon.length > 0
}

function buildEventDate(event: IslamicEvent, hour: number, minute: number) {
  const year = event.gregorianYear
  const month = event.gregorianMonth
  const day = event.gregorianDay

  if (year && month && day) {
    return new Date(year, month - 1, day, hour, minute, 0, 0)
  }

  const parsed = new Date(event.gregorianDate)
  if (Number.isNaN(parsed.getTime())) return null
  parsed.setHours(hour, minute, 0, 0)
  return parsed
}

export async function cancelAllNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync()
  // Also the full-Adhan alarms (Android player / iPhone AlarmKit).
  cancelAdhanAlarms()
  await cancelIosAdhanAlarms()
  await AsyncStorage.setItem(SYSTEM_ADHAN_KEY, "false").catch(() => {})
}

/** Turn every prayer Adhan alert off (keeps other reminders). */
export async function cancelPrayerAlertsOnly() {
  await cancelPrayerNotifications()
  await AsyncStorage.setItem(SYSTEM_ADHAN_KEY, "false").catch(() => {})
}

/**
 * Stop the rest of a full Adhan (iPhone parts): cancel the parts still waiting and clear
 * the ones already delivered. Used by the Stop button, swiping the notification away,
 * opening the app (the app then plays the Adhan itself) and the app being open at prayer time.
 */
export async function stopAdhanChain(chainId?: string | null) {
  if (!chainId) return
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync()
    for (const n of pending) {
      if (n.identifier.startsWith(`${chainId}-p`)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})
      }
    }
    const delivered = await Notifications.getPresentedNotificationsAsync()
    for (const n of delivered) {
      if (n.request.identifier.startsWith(`${chainId}-p`)) {
        await Notifications.dismissNotificationAsync(n.request.identifier).catch(() => {})
      }
    }
  } catch {}
}

/** iPhone: Stop button on the Adhan notification; swiping it away also stops the Adhan. */
export async function registerAdhanCategory() {
  if (Platform.OS !== "ios") return
  try {
    await Notifications.setNotificationCategoryAsync(
      ADHAN_CATEGORY,
      [
        {
          // Long-press the prayer notification: opens the app and plays the full Adhan
          identifier: "play-adhan",
          buttonTitle: i18n.t("adhanPlayFull", { defaultValue: "▶ Play full Adhan" }),
          options: { opensAppToForeground: true },
        },
        {
          identifier: "stop-adhan",
          buttonTitle: i18n.t("adhanStop", { defaultValue: "Stop Adhan" }),
          options: { opensAppToForeground: false, isDestructive: true },
        },
      ],
      { customDismissAction: true }
    )
  } catch {}
}

/**
 * Stop button or swipe-away on the iPhone Adhan notification: stop the rest of the Adhan.
 * Returns true when the response was one of these (then the app should not open a screen).
 */
export function handleAdhanAction(response: Notifications.NotificationResponse): boolean {
  const action = response.actionIdentifier
  const isStop = action === "stop-adhan"
  const isDismiss = action === "com.apple.UNNotificationDismissActionIdentifier"
  if (!isStop && !isDismiss) return false
  const data = response.notification.request.content.data as Record<string, unknown> | undefined
  const chain = typeof data?.chain === "string" ? data.chain : response.notification.request.identifier
  void stopAdhanChain(chain)
  void stopAdhan().catch(() => {})
  return true
}

let foregroundPrayer: PrayerName | null = null
let foregroundPrayerAt = 0

/** The notification arrived while the app was open: play the full Adhan from the start. */
export function handlePrayerNotificationForeground(
  identifier: string,
  data: Record<string, unknown> | undefined
) {
  if (!identifier.startsWith("prayer-")) return false
  if (data?.adhanPart) return true
  const prayerName = prayerNameFromNotification(identifier, data)
  if (!prayerName) return false
  // "Notification only" prayer: just the banner, no Adhan.
  if (data?.alertMode === "notify") return true
  // The app plays the full Adhan itself, so the iPhone parts are not needed.
  void stopAdhanChain(typeof data?.chain === "string" ? data.chain : null)
  foregroundPrayer = prayerName
  foregroundPrayerAt = Date.now()
  // iPhone alarm / Android player already plays the full Adhan: don't start a second one in the app.
  void AsyncStorage.getItem(SYSTEM_ADHAN_KEY).then(v => {
    if (v !== "true") void playPrayerAdhan(prayerName, { fromStart: true })
  })
  triggerPrayerAlert(prayerName, { playSound: false, forceShow: true })
  return true
}

/** The user tapped the notification. Continue the full Adhan from seconds since prayer time. */
export function handlePrayerNotificationOpen(
  identifier: string,
  data: Record<string, unknown> | undefined,
  navigateToGuide: () => void,
  _deliveredAt?: Date | number | string | null
) {
  if (!identifier.startsWith("prayer-")) return false

  // iPhone full Adhan in parts: the app takes over, so cancel the remaining parts.
  void stopAdhanChain(typeof data?.chain === "string" ? data.chain : identifier.replace(/-p\d+$/, ""))

  const prayerName = prayerNameFromNotification(identifier, data)
  navigateToGuide()

  if (prayerName) {
    // Full-screen prayer popup on top of the Guide tab.
    setTimeout(() => triggerPrayerAlert(prayerName, { playSound: false, forceShow: true }), 400)
    const justStartedHere =
      foregroundPrayer === prayerName && Date.now() - foregroundPrayerAt < 8000
    if (!justStartedHere && data?.alertMode !== "notify") {
      const prayerAt = Number(data?.prayerAt)
      setTimeout(() => {
        // Skip when the iPhone alarm / Android player plays the Adhan (no double Adhan).
        void AsyncStorage.getItem(SYSTEM_ADHAN_KEY).then(v => {
          if (v === "true") return
          void playPrayerAdhan(prayerName, {
            fromStart: false,
            prayerAtMs: Number.isFinite(prayerAt) ? prayerAt : undefined,
          })
        })
      }, 350)
    }
  }

  return true
}

// ─── Quran goal: one smart reminder a day (Premium) ────────────────────────
// Booked for today and the next 2 days, at 9:00 (or 20:30 today if 9:00 has already passed).
// The text depends on the goal that needs it most:
//   running late  → all the days have passed, pages still left
//   behind        → "Day 1 has passed…", want to catch up?
//   last day      → pages left today
//   on track      → "Day 2 of 3: about N pages today"
// Skipped for today when today's pages are already read. Booked again whenever the user reads
// and when the app opens, so the numbers stay up to date. Several goals = one reminder.
const QURAN_GOAL_NOTIF_IDS = ["quran-goal-0", "quran-goal-1", "quran-goal-2", "quran-goal-3"]
// Daily goals ("Yasin every morning"): one reminder per time of day, today + tomorrow.
const QURAN_DAILY_NOTIF_IDS = ["quran-daily-m0", "quran-daily-m1", "quran-daily-e0", "quran-daily-e1"]
const DAILY_TIMES = { morning: { hour: 7, minute: 0 }, evening: { hour: 20, minute: 0 } } as const
const GOAL_REMIND_HOUR = 9
const GOAL_REMIND_LATE = { hour: 20, minute: 30 }

export async function scheduleQuranGoalReminders() {
  for (const id of [...QURAN_GOAL_NOTIF_IDS, ...QURAN_DAILY_NOTIF_IDS]) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  }
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false") return false
  if (!(await isPremiumNow())) return false
  const { loadGoals, goalStats, goalLabel, goalStreak, sortGoals } = await import("@/lib/quranGoals")
  const all = (await loadGoals()).filter(g => !g.completedAt)
  if (!all.length) return false

  await ensureQuranReminderChannel()
  const t = (key: string, opts?: Record<string, unknown>) => String(i18n.t(key, opts as any))
  const now = new Date()

  // ─ Daily goals: at their time (morning 7:00 / evening 20:00), skipped once today's reading is done.
  for (const time of ["morning", "evening"] as const) {
    const dailies = all.filter(g => g.daily?.time === time)
    if (!dailies.length) continue
    for (let day = 0; day < 2; day++) {
      const at = DAILY_TIMES[time]
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, at.hour, at.minute, 0, 0)
      if (when.getTime() <= now.getTime() + 60 * 1000) continue
      // Tomorrow everything starts fresh; today only the ones not done yet.
      const due = day === 0 ? dailies.filter(g => goalStats(g, when).todayLeft > 0) : dailies
      if (!due.length) continue
      const names = due.map(g => goalLabel(g, t)).join(" · ")
      // Streak if today is done before the reminder for tomorrow; else the streak so far.
      const streak = Math.max(...due.map(g => goalStreak(g, day === 0 ? now : when)))
      await Notifications.scheduleNotificationAsync({
        identifier: `quran-daily-${time[0]}${day}`,
        content: {
          title: t("qgD_title", { goal: names }),
          body: streak > 0 ? t("qgD_body", { goal: names, streak }) : t("qgD_bodyStart", { goal: names }),
          sound: true,
          data: { screen: "quran-goal", goalId: due[0].id },
          ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
        },
      }).catch(error => console.log("[Notifications] Daily Quran goal:", error))
    }
  }

  // ─ Goals with an end (finish in N days): one smart reminder a day.
  const running = all.filter(g => !g.daily)
  if (!running.length) return true
  for (let day = 0; day < 3; day++) {
    let when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, GOAL_REMIND_HOUR, 0, 0, 0)
    // Today's 9:00 is gone: remind this evening instead.
    if (day === 0 && when.getTime() <= now.getTime() + 60 * 1000) {
      when = new Date(now.getFullYear(), now.getMonth(), now.getDate(), GOAL_REMIND_LATE.hour, GOAL_REMIND_LATE.minute, 0, 0)
    }
    if (when.getTime() <= now.getTime() + 60 * 1000) continue

    // Goals that still need reading on that day, most urgent first.
    const needing = sortGoals(running, when).filter(g => goalStats(g, when).todayLeft > 0)
    if (!needing.length) continue
    const goal = needing[0]
    const s = goalStats(goal, when)
    const label = goalLabel(goal, t)
    let title = t("qgNotifTitle")
    let body: string
    if (s.overdue) {
      title = t("qgN_lateTitle")
      body = t("qgN_late", { goal: label, days: goal.days, count: s.remaining })
    } else if (s.behind) {
      title = t("qgN_passedTitle", { passed: s.day - 1 })
      body = t("qgN_passed", { goal: label, passed: s.day - 1, count: s.todayLeft })
    } else if (s.lastDay) {
      body = t("qgN_last", { goal: label, count: s.todayLeft })
    } else {
      body = t("qgN_day", { goal: label, day: s.day, days: goal.days, count: s.todayLeft })
    }
    if (needing.length > 1) body += t("qgN_more", { count: needing.length - 1 })

    await Notifications.scheduleNotificationAsync({
      identifier: QURAN_GOAL_NOTIF_IDS[day],
      content: {
        title,
        body,
        sound: true,
        data: { screen: "quran-goal", goalId: goal.id },
        ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        ...(Platform.OS === "android" ? { channelId: "quran-reminders" } : {}),
      },
    }).catch(error => console.log("[Notifications] Quran goal reminder:", error))
  }
  return true
}


// ─── Daily Islamic Quiz (Premium) ────────────────────────────────────────────
// Not every day: 3 reminders a week (Monday and Wednesday evening, Friday morning for the
// Friday special). Plus one Saturday reminder for users who haven't done any quiz this week.
const QUIZ_NOTIF_IDS = ["quiz-mon", "quiz-tue", "quiz-wed", "quiz-thu", "quiz-fri"]
const QUIZ_CATCHUP_ID = "quiz-catchup"

/**
 * @param quizzesThisWeek  quizzes the user did since Monday (known when the quiz screen loads).
 *   0 → a reminder on Saturday at 11:00 to catch up; more than 0 → that reminder is cancelled.
 *   Left out (app start): the Saturday reminder is left as it is.
 */
export async function scheduleQuizReminders(quizzesThisWeek?: number) {
  // (Old daily ids are cancelled too, so phones that had 5 reminders a week drop to 3.)
  for (const id of QUIZ_NOTIF_IDS) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  if (quizzesThisWeek !== undefined) await Notifications.cancelScheduledNotificationAsync(QUIZ_CATCHUP_ID).catch(() => {})
  const notifEnabled = await AsyncStorage.getItem("notifications_enabled")
  if (notifEnabled === "false" || !(await isPremiumNow())) {
    await Notifications.cancelScheduledNotificationAsync(QUIZ_CATCHUP_ID).catch(() => {})
    return false
  }
  await ensureQuranReminderChannel()
  const t = (key: string) => String(i18n.t(key))
  const android = Platform.OS === "android" ? { channelId: "quran-reminders" } : {}
  // expo weekday: 1 = Sunday … 7 = Saturday
  const plan = [
    { id: "quiz-mon", weekday: 2, hour: 19, friday: false },
    { id: "quiz-wed", weekday: 4, hour: 19, friday: false },
    { id: "quiz-fri", weekday: 6, hour: 10, friday: true },
  ]
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: {
        title: p.friday ? t("dq_notifFridayTitle") : t("dq_notifTitle"),
        body: p.friday ? t("dq_notifFridayBody") : t("dq_notifBody"),
        sound: true,
        data: { screen: "quiz" },
        ...android,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: p.weekday, hour: p.hour, minute: 0 },
    }).catch(() => {})
  }
  // No quiz yet this week: one nudge this Saturday morning.
  if (quizzesThisWeek === 0) {
    const now = new Date()
    const saturday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7), 11, 0, 0, 0)
    if (saturday.getTime() > now.getTime() + 60 * 1000) {
      await Notifications.scheduleNotificationAsync({
        identifier: QUIZ_CATCHUP_ID,
        content: { title: t("dq_notifCatchTitle"), body: t("dq_notifCatchBody"), sound: true, data: { screen: "quiz" }, ...android },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: saturday },
      }).catch(() => {})
    }
  }
  return true
}
