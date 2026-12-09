// "Ask AI about this ayah": a sheet with the ayah on top and the AI box underneath.
// The AI is told exactly which ayah (Arabic + translation), so "explain this" just works.
// Same AI, rules and limits as the guide pages (AskAIInline: free users have a weekly limit).
import AskAIInline from "@/app/components/AskAIInline"
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { Ionicons } from "@expo/vector-icons"
import { useTranslation } from "react-i18next"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const GOLD = "#C9A84C"

export type AyahForAI = { surah: number; ayah: number; name: string; arabic: string; translation: string }

export default function AyahAISheet({ target, onClose }: { target: AyahForAI | null; onClose: () => void }) {
  const { theme } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  if (!target) return null
  const ref = `${target.name ? `${target.name} ` : ""}${target.surah}:${target.ayah}`
  const context =
    `The user is reading the Quran, Surah ${target.name || target.surah}, ayah ${target.surah}:${target.ayah}.\n` +
    `Arabic: ${target.arabic}\n` +
    (target.translation ? `Translation: ${target.translation}\n` : "") +
    "Answer about this ayah. Base explanations on well-known tafsir (Ibn Kathir, As-Sa'di, Al-Tabari) and say which when you quote one. " +
    "Do not invent hadith or reasons for revelation: if not known, say so. Keep it clear and short."

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.wrap}>
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: insets.bottom + 10 }]}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Ionicons name="sparkles" size={18} color={GOLD} />
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>{t("ayahAiTitle", { ref })}</Text>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel={t("close")}>
              <Ionicons name="close" size={20} color={theme.text} />
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <View style={[styles.ayahBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.arabic, { color: theme.text }]}>{target.arabic}</Text>
              {target.translation ? <Text style={[styles.translation, { color: theme.textSecondary }]}>{target.translation}</Text> : null}
            </View>
            <AskAIInline
              topic={ref}
              pageContext={context}
              suggestions={[t("ayahAiQ1"), t("ayahAiQ2"), t("ayahAiQ3")]}
              style={{ marginHorizontal: 0, marginTop: 4 }}
            />
            <Text style={[styles.note, { color: theme.textSecondary }]}>{t("ayahAiNote")}</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.4)" },
  wrap: { flex: 1, justifyContent: "flex-end" },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(127,127,127,0.35)", marginBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  title: { flex: 1, fontSize: 16.5, fontWeight: "800" },
  close: { padding: 6, borderRadius: 16, backgroundColor: "rgba(201,168,76,0.18)" },
  ayahBox: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 8 },
  arabic: { fontSize: 22, lineHeight: 42, textAlign: "right", writingDirection: "rtl" },
  translation: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  note: { fontSize: 11.5, textAlign: "center", marginTop: 8, marginBottom: 6 },
})
