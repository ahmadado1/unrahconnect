// Small "🌐 English ▾" button for the login screen (top corner).
// Tap → a clean bottom sheet with the 6 languages written in their own script.
// Choosing one switches the whole app (same steps as Settings → Language), so a first-time
// user can read the login screen in their language before making an account.
import TouchableOpacity from "@/app/components/AppPressable"
import { LANGUAGES } from "@/app/components/LanguageDropdown"
import { useTheme } from "@/context/themeContext"
import { scheduleDailyDhikrReminders } from "@/lib/notifications"
import { ensureQuranForLanguage } from "@/lib/quranDownload"
import { applyRtlForLanguage, restartIfDirectionWrong } from "@/lib/rtl"
import { Ionicons } from "@expo/vector-icons"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Modal, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"

export default function LanguagePill() {
  const { theme } = useTheme()
  const { t, i18n } = useTranslation()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState(false)
  const current = (i18n.language || "en").split("-")[0]
  const selected = LANGUAGES.find(l => l.code === current) ?? LANGUAGES[0]

  // Same steps as Settings → Language.
  const choose = async (code: string) => {
    setOpen(false)
    if (code === current) return
    await i18n.changeLanguage(code)
    await AsyncStorage.setItem("language", code)
    await applyRtlForLanguage(code)
    ensureQuranForLanguage(code).catch(() => {})
    await scheduleDailyDhikrReminders().catch(() => {})
    // English ↔ Arabic/Urdu: restart so the layout switches sides.
    await restartIfDirectionWrong(code)
  }

  return (
    <>
      <TouchableOpacity style={[styles.pill, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => setOpen(true)}>
        <Ionicons name="globe-outline" size={16} color={GOLD} />
        <Text style={[styles.pillText, { color: theme.text }]}>{selected.native}</Text>
        <Ionicons name="chevron-down" size={14} color={theme.textSecondary} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
            <View style={styles.handle} />
            <Text style={[styles.sheetTitle, { color: theme.text }]}>{t("language")}</Text>
            <View style={styles.grid}>
              {LANGUAGES.map(l => {
                const on = l.code === selected.code
                return (
                  <TouchableOpacity
                    key={l.code}
                    style={[styles.option, { borderColor: on ? GOLD : theme.border, backgroundColor: on ? "rgba(201,168,76,0.12)" : "transparent" }]}
                    onPress={() => void choose(l.code)}
                  >
                    <Text style={[styles.optionText, { color: theme.text }]}>{l.native}</Text>
                    {on ? <Ionicons name="checkmark-circle" size={18} color={GOLD} /> : null}
                  </TouchableOpacity>
                )
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-end", borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  pillText: { fontSize: 13.5, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(127,127,127,0.35)", alignSelf: "center", marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: "800", marginBottom: 14, color: NAVY },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  option: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 14 },
  optionText: { fontSize: 16, fontWeight: "700" },
})
