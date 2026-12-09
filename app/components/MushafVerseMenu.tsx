// Ayah menu: tap a verse number in Mushaf mode, or long-press / "…" on a verse card in Read mode.
// Play the verse, tafsir, Ask AI about it, bookmark, copy, share, choose the reciter.
import TouchableOpacity from "@/app/components/AppPressable"
import { useTheme } from "@/context/themeContext"
import { Ionicons } from "@expo/vector-icons"
import { useTranslation } from "react-i18next"
import { Modal, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const GOLD = "#C9A84C"

type Props = {
  target: { surah: number; ayah: number; name: string } | null
  isPlayingThis: boolean
  isBookmarked: boolean
  /** Bookmarks are saved per surah screen: only verses of the open surah. */
  canBookmark: boolean
  onClose: () => void
  onPlay: () => void
  onTafsir: () => void
  onBookmark: () => void
  onReciter: () => void
  onCopy?: () => void
  onShare?: () => void
  onAskAI?: () => void
}

/** One line of the menu: gold icon + label. */
function MenuRow({ icon, label, onPress, textColor, borderColor }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; textColor: string; borderColor: string }) {
  return (
    <TouchableOpacity style={[styles.row, { borderColor }]} onPress={onPress}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={GOLD} />
      </View>
      <Text style={[styles.rowText, { color: textColor }]}>{label}</Text>
    </TouchableOpacity>
  )
}

export default function MushafVerseMenu({ target, isPlayingThis, isBookmarked, canBookmark, onClose, onPlay, onTafsir, onBookmark, onReciter, onCopy, onShare, onAskAI }: Props) {
  const { theme } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()

  const rowColors = { textColor: theme.text, borderColor: theme.border }

  return (
    <Modal visible={target !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.handle} />
        {target ? (
          <>
            <View style={styles.head}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{target.ayah}</Text>
              </View>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {target.name ? `${target.name} · ` : ""}
                {target.surah}:{target.ayah}
              </Text>
              <TouchableOpacity onPress={onClose} style={styles.close} accessibilityLabel={t("close")}>
                <Ionicons name="close" size={20} color={theme.text} />
              </TouchableOpacity>
            </View>
            <MenuRow {...rowColors} icon={isPlayingThis ? "pause-circle" : "play-circle-outline"} label={t("qaPlayVerse")} onPress={onPlay} />
            <MenuRow {...rowColors} icon="book-outline" label={t("tafsirTitle")} onPress={onTafsir} />
            {onAskAI ? <MenuRow {...rowColors} icon="sparkles-outline" label={t("ayahAskAi")} onPress={onAskAI} /> : null}
            {canBookmark ? (
              <MenuRow {...rowColors} icon={isBookmarked ? "bookmark" : "bookmark-outline"} label={t(isBookmarked ? "vmRemoveBookmark" : "vmBookmark")} onPress={onBookmark} />
            ) : null}
            {onCopy ? <MenuRow {...rowColors} icon="copy-outline" label={t("copyAyah", { defaultValue: "Copy ayah" })} onPress={onCopy} /> : null}
            {onShare ? <MenuRow {...rowColors} icon="share-outline" label={t("ayahShare")} onPress={onShare} /> : null}
            <MenuRow {...rowColors} icon="mic-outline" label={t("vmReciter")} onPress={onReciter} />
          </>
        ) : null}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.15)", marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  badge: { minWidth: 34, height: 34, borderRadius: 17, borderWidth: 1.25, borderColor: "#8B6914", backgroundColor: "#F5EDD6", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#1A1A1A", fontWeight: "700" },
  title: { flex: 1, fontSize: 17, fontWeight: "800" },
  close: { backgroundColor: "rgba(201,168,76,0.2)", borderRadius: 18, padding: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(201,168,76,0.15)", alignItems: "center", justifyContent: "center" },
  rowText: { fontSize: 16, fontWeight: "600" },
})
