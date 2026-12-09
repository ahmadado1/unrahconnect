import { showPremiumPrompt } from "@/lib/premiumPrompt"
import i18n from "@/i18n"
import {
  MUSHAF_FONT_PREVIEW,
  MUSHAF_FONTS,
  type MushafFontConfig,
  type MushafFontId,
} from "@/lib/mushafFonts"
import type { QuranReadMode } from "@/lib/quranReadMode"
import { isRtlLanguage } from "@/lib/rtl"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  BackHandler,
  I18nManager,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePremium } from "@/lib/premium"
import { PALETTES, type PageDesign, type PageTurn, type ReaderTheme } from "@/lib/mushafReader"
import { TAJWEED_LEGEND, tajweedColor } from "@/lib/tajweed"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"
const PANEL_MAX_WIDTH = 360
const OPEN_MS = 240
const CLOSE_MS = 200

/** Physical side (not flipped by I18nManager): right in LTR, left in RTL. */
function useDrawerLayout() {
  const rtl = isRtlLanguage(i18n.language)
  const physicalLeft = rtl
  const layoutFlipped = I18nManager.isRTL && I18nManager.doLeftAndRightSwapInRTL
  return {
    rtl,
    physicalLeft,
    edgeStyle: physicalLeft !== layoutFlipped ? { left: 0 } : { right: 0 },
    row: (rtl !== I18nManager.isRTL ? "row-reverse" : "row") as "row" | "row-reverse",
    textAlign: (rtl ? "right" : "left") as "right" | "left",
  }
}

export default function MushafSettingsDrawer({
  visible,
  onClose,
  children,
}: {
  visible: boolean
  onClose: () => void
  children: ReactNode
}) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { width: screenWidth } = useWindowDimensions()
  const { physicalLeft, edgeStyle, row, textAlign } = useDrawerLayout()
  const panelWidth = Math.min(PANEL_MAX_WIDTH, Math.round(screenWidth * 0.86))
  const offscreen = physicalLeft ? -panelWidth : panelWidth

  const [mounted, setMounted] = useState(visible)
  const translateX = useSharedValue(offscreen)

  useEffect(() => {
    if (visible) {
      setMounted(true)
      translateX.value = withTiming(0, { duration: OPEN_MS })
      return
    }
    translateX.value = withTiming(offscreen, { duration: CLOSE_MS }, finished => {
      if (finished) runOnJS(setMounted)(false)
    })
  }, [visible, offscreen, translateX])

  useEffect(() => {
    if (!visible) return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose()
      return true
    })
    return () => sub.remove()
  }, [visible, onClose])

  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onUpdate(e => {
      translateX.value = physicalLeft ? Math.min(0, e.translationX) : Math.max(0, e.translationX)
    })
    .onEnd(e => {
      const towardEdge = physicalLeft ? -e.velocityX : e.velocityX
      if (Math.abs(translateX.value) > panelWidth * 0.3 || towardEdge > 600) {
        runOnJS(onClose)()
      } else {
        translateX.value = withTiming(0, { duration: OPEN_MS })
      }
    })

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }))
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(translateX.value), [0, panelWidth], [1, 0]),
  }))

  if (!mounted) return null

  return (
    <GestureDetector gesture={swipe}>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("mushafSettingsClose")}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.panel,
            premiumLook && P.panel,
            edgeStyle,
            { width: panelWidth, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 },
            physicalLeft ? styles.panelLeftEdge : styles.panelRightEdge,
            panelStyle,
          ]}
          accessibilityViewIsModal
        >
          <View style={[styles.panelHeader, { flexDirection: row }]}>
            <Text style={[styles.panelTitle, premiumLook && P.panelTitle, { textAlign }]}>{t("mushafSettingsTitle")}</Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel={t("mushafSettingsClose")}
            >
              <Ionicons name="close" size={22} color={GOLD} />
            </Pressable>
          </View>

          <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.panelBody} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </GestureDetector>
  )
}

/** One titled group of settings inside the drawer. */
/** Premium members get a brighter, bolder version of this drawer. */
function usePremiumLook() {
  return usePremium().isPremium
}

export function MushafSettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const { textAlign } = useDrawerLayout()
  const premium = usePremiumLook()
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, premium && P.sectionTitle, { textAlign }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  )
}

function FontOption({
  font,
  selected,
  fontsLoaded,
  locked = false,
  onPress,
}: {
  font: MushafFontConfig
  selected: boolean
  fontsLoaded: boolean
  locked?: boolean
  onPress: () => void
}) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  const { row, textAlign } = useDrawerLayout()
  const label = font.labelKey ? t(font.labelKey) : font.name
  const note = font.labelKey
    ? font.noteKey
      ? `${t(font.noteKey)} · ${font.name}`
      : font.name
    : font.noteKey
      ? t(font.noteKey)
      : null
  const previewSize = Math.round(24 * font.sizeScale)

  return (
    <Pressable
      onPress={onPress}
      style={[styles.option, premiumLook && P.option, font.premium && styles.optionPremium, selected && styles.optionSelected, selected && premiumLook && P.optionSelected]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={note ? `${label}, ${note}` : label}
    >
      <View style={[styles.optionTop, { flexDirection: row }]}>
        <View style={styles.optionLabels}>
          <View style={{ flexDirection: row, alignItems: "center", gap: 6 }}>
            <Text style={[styles.optionLabel, premiumLook && P.optionLabel, { textAlign }]}>{label}</Text>
            {font.premium ? (
              <View style={styles.proPill}>
                <Ionicons name="star" size={9} color={NAVY} />
                <Text style={styles.proPillText}>{t("premiumBadge").toUpperCase()}</Text>
              </View>
            ) : null}
          </View>
          {note ? <Text style={[styles.optionNote, { textAlign }]}>{note}</Text> : null}
          {locked ? <Text style={[styles.lockedNote, { textAlign }]}>{t("premiumUnlocks")}</Text> : null}
        </View>
        <Ionicons
          name={selected ? "checkmark-circle" : locked ? "lock-closed" : "ellipse-outline"}
          size={selected ? 22 : 20}
          color={selected || locked ? GOLD : "rgba(255,255,255,0.3)"}
        />
      </View>
      <Text
        style={[
          styles.preview,
          locked && styles.previewLocked,
          {
            fontSize: previewSize,
            lineHeight: Math.round(previewSize * font.lineHeight),
          },
          fontsLoaded && { fontFamily: font.family },
        ]}
      >
        {MUSHAF_FONT_PREVIEW[font.textField]}
      </Text>
    </Pressable>
  )
}

const READ_MODE_OPTIONS = [
  { mode: "mushaf", icon: "book-outline", labelKey: "quranReadModeMushaf", noteKey: "quranReadModeMushafDesc" },
  { mode: "verses", icon: "list-outline", labelKey: "quranReadModeVerses", noteKey: "quranReadModeVersesDesc" },
] as const

export function MushafReadModeSection({
  mode,
  onSelect,
}: {
  mode: QuranReadMode
  onSelect: (mode: QuranReadMode) => void
}) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  const { row, textAlign } = useDrawerLayout()
  return (
    <MushafSettingsSection title={t("quranReadModeTitle")}>
      {READ_MODE_OPTIONS.map(option => {
        const selected = option.mode === mode
        return (
          <Pressable
            key={option.mode}
            onPress={() => onSelect(option.mode)}
            style={[styles.option, premiumLook && P.option, styles.modeOption, selected && styles.optionSelected, selected && premiumLook && P.optionSelected]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${t(option.labelKey)}, ${t(option.noteKey)}`}
          >
            <View style={[styles.optionTop, { flexDirection: row }]}>
              <Ionicons name={option.icon} size={20} color={GOLD} />
              <View style={styles.optionLabels}>
                <Text style={[styles.optionLabel, premiumLook && P.optionLabel, { textAlign }]}>{t(option.labelKey)}</Text>
                <Text style={[styles.optionNote, { textAlign }]}>{t(option.noteKey)}</Text>
              </View>
              <Ionicons
                name={selected ? "checkmark-circle" : "ellipse-outline"}
                size={22}
                color={selected ? GOLD : "rgba(255,255,255,0.3)"}
              />
            </View>
          </Pressable>
        )
      })}
    </MushafSettingsSection>
  )
}

export function MushafTextSizeSection({
  fontSize,
  onDecrease,
  onIncrease,
  canDecrease,
  canIncrease,
}: {
  fontSize: number
  onDecrease: () => void
  onIncrease: () => void
  canDecrease: boolean
  canIncrease: boolean
}) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  return (
    <MushafSettingsSection title={t("mushafTextSizeSection")}>
      <View style={[styles.sizeRow, premiumLook && P.option]}>
        <Pressable
          onPress={onDecrease}
          disabled={!canDecrease}
          hitSlop={6}
          style={[styles.sizeBtn, premiumLook && P.sizeBtn, !canDecrease && styles.sizeBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={t("quranSmallerText")}
        >
          <Ionicons name="remove" size={premiumLook ? 24 : 22} color={premiumLook ? NAVY : GOLD} />
        </Pressable>
        <View style={styles.sizeValue}>
          <Text style={[styles.sizeMark, { fontSize: Math.min(fontSize, 34) }]}>أ</Text>
          <Text style={styles.optionNote}>{fontSize}</Text>
        </View>
        <Pressable
          onPress={onIncrease}
          disabled={!canIncrease}
          hitSlop={6}
          style={[styles.sizeBtn, premiumLook && P.sizeBtn, !canIncrease && styles.sizeBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={t("quranLargerText")}
        >
          <Ionicons name="add" size={premiumLook ? 24 : 22} color={premiumLook ? NAVY : GOLD} />
        </Pressable>
      </View>
    </MushafSettingsSection>
  )
}

/** Shortcuts at the top of the menu: Quran goal, reciter, about this surah. */
export function MushafQuickActions({
  items,
}: {
  items: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }[]
}) {
  const { t } = useTranslation()
  const premiumLook = usePremiumLook()
  return (
    <MushafSettingsSection title={t("quranQuickActions", { defaultValue: "Quick actions" })}>
      {items.map(item => (
        <Pressable
          key={item.label}
          onPress={item.onPress}
          style={[styles.option, premiumLook && P.option, styles.quickAction]}
          accessibilityRole="button"
          accessibilityLabel={item.label}
        >
          <Ionicons name={item.icon} size={20} color={GOLD} />
          <Text style={[styles.optionLabel, premiumLook && P.optionLabel, { flex: 1 }]}>{item.label}</Text>
          <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.5)" />
        </Pressable>
      ))}
    </MushafSettingsSection>
  )
}

/** Translation size (verse view): "Aa" preview between − and +. */
export function TranslationSizeSection({
  fontSize,
  onDecrease,
  onIncrease,
  canDecrease,
  canIncrease,
}: {
  fontSize: number
  onDecrease: () => void
  onIncrease: () => void
  canDecrease: boolean
  canIncrease: boolean
}) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  return (
    <MushafSettingsSection title={t("translationSizeSection", { defaultValue: "Translation size" })}>
      <View style={[styles.sizeRow, premiumLook && P.option]}>
        <Pressable
          onPress={onDecrease}
          disabled={!canDecrease}
          hitSlop={6}
          style={[styles.sizeBtn, premiumLook && P.sizeBtn, !canDecrease && styles.sizeBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={t("quranSmallerText")}
        >
          <Ionicons name="remove" size={premiumLook ? 24 : 22} color={premiumLook ? NAVY : GOLD} />
        </Pressable>
        <View style={styles.sizeValue}>
          <Text style={[styles.sizeMarkLatin, { fontSize: Math.min(fontSize + 4, 30) }]}>Aa</Text>
          <Text style={styles.optionNote}>{fontSize}</Text>
        </View>
        <Pressable
          onPress={onIncrease}
          disabled={!canIncrease}
          hitSlop={6}
          style={[styles.sizeBtn, premiumLook && P.sizeBtn, !canIncrease && styles.sizeBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={t("quranLargerText")}
        >
          <Ionicons name="add" size={premiumLook ? 24 : 22} color={premiumLook ? NAVY : GOLD} />
        </Pressable>
      </View>
    </MushafSettingsSection>
  )
}

export function MushafFontSection({
  selectedId,
  onSelect,
  fontsLoaded,
}: {
  selectedId: MushafFontId
  onSelect: (id: MushafFontId) => void
  fontsLoaded: boolean
}) {
  const { t } = useTranslation()
  const { isPremium } = usePremium()
  return (
    <MushafSettingsSection title={t("mushafFontSection")}>
      {[false, true].map(premiumGroup => {
        const fonts = MUSHAF_FONTS.filter(font => font.premium === premiumGroup)
        if (!fonts.length) return null
        return (
          <View key={String(premiumGroup)} style={{ gap: 10 }}>
            {premiumGroup ? (
              <View style={styles.proHeader}>
                <Ionicons name="star" size={12} color={GOLD} />
                <Text style={styles.proHeaderText}>{t("premiumFontsSection")}</Text>
                {isPremium ? <Text style={styles.proHeaderOn}>{t("premiumUnlockedShort")}</Text> : null}
              </View>
            ) : null}
            {fonts.map(font => (
              <FontOption
                key={font.id}
                font={font}
                selected={font.id === selectedId}
                fontsLoaded={fontsLoaded}
                locked={font.premium && !isPremium}
                onPress={() => {
                  if (font.premium && !isPremium) {
                    showPremiumPrompt()
                    return
                  }
                  onSelect(font.id)
                }}
              />
            ))}
          </View>
        )
      })}
    </MushafSettingsSection>
  )
}

/** Reader colours: Classic, Sepia, Night, Auto (follows the phone's light/dark setting). */
export function MushafThemeSection({ theme, onSelect }: { theme: ReaderTheme; onSelect: (theme: ReaderTheme) => void }) {
  const { t } = useTranslation()
  const options: { id: ReaderTheme; label: string }[] = [
    { id: "classic", label: t("mushafThemeClassic") },
    { id: "sepia", label: t("mushafThemeSepia") },
    { id: "night", label: t("mushafThemeNight") },
    { id: "auto", label: t("mushafThemeAuto") },
  ]
  return (
    <MushafSettingsSection title={t("mushafThemeSection")}>
      <View style={styles.themeRow}>
        {options.map(option => {
          const selected = option.id === theme
          const pal = option.id === "auto" ? PALETTES.classic : PALETTES[option.id]
          return (
            <Pressable
              key={option.id}
              onPress={() => onSelect(option.id)}
              style={styles.themeItem}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
            >
              <View style={[styles.themeSwatch, { backgroundColor: pal.page }, selected && styles.themeSwatchOn]}>
                {option.id === "auto" ? <View style={[styles.themeHalf, { backgroundColor: PALETTES.night.page }]} /> : null}
                <Text style={[styles.themeMark, { color: option.id === "auto" ? PALETTES.classic.ink : pal.ink }]}>بِسۡمِ</Text>
              </View>
              <Text style={[styles.themeLabel, selected && { color: GOLD }]} numberOfLines={1}>{option.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </MushafSettingsSection>
  )
}

/** Ornate (arabesque frame, special opening pages) or Simple (thin gold lines). */
export function MushafPageDesignSection({ design, onSelect }: { design: PageDesign; onSelect: (design: PageDesign) => void }) {
  const premiumLook = usePremiumLook()
  const { t } = useTranslation()
  const { row, textAlign } = useDrawerLayout()
  const options: { id: PageDesign; icon: keyof typeof Ionicons.glyphMap; label: string; note: string }[] = [
    { id: "ornate", icon: "color-palette-outline", label: t("mushafDesignOrnate"), note: t("mushafDesignOrnateNote") },
    { id: "simple", icon: "square-outline", label: t("mushafDesignSimple"), note: t("mushafDesignSimpleNote") },
  ]
  return (
    <MushafSettingsSection title={t("mushafDesignSection")}>
      {options.map(option => {
        const selected = option.id === design
        return (
          <Pressable
            key={option.id}
            onPress={() => onSelect(option.id)}
            style={[styles.option, premiumLook && P.option, styles.modeOption, selected && styles.optionSelected, selected && premiumLook && P.optionSelected]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${option.label}, ${option.note}`}
          >
            <View style={[styles.optionTop, { flexDirection: row }]}>
              <Ionicons name={option.icon} size={20} color={GOLD} />
              <View style={styles.optionLabels}>
                <Text style={[styles.optionLabel, premiumLook && P.optionLabel, { textAlign }]}>{option.label}</Text>
                <Text style={[styles.optionNote, { textAlign }]}>{option.note}</Text>
              </View>
              <Ionicons name={selected ? "checkmark-circle" : "ellipse-outline"} size={22} color={selected ? GOLD : "rgba(255,255,255,0.3)"} />
            </View>
          </Pressable>
        )
      })}
    </MushafSettingsSection>
  )
}

/** How pages change: turn like a book page, or slide. */
export function MushafPageTurnSection({ turn, onSelect }: { turn: PageTurn; onSelect: (turn: PageTurn) => void }) {
  const { t } = useTranslation()
  const options: { id: PageTurn; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
    { id: "turn", icon: "book-outline", label: t("mushafTurnBook") },
    { id: "slide", icon: "swap-horizontal-outline", label: t("mushafTurnSlide") },
  ]
  return (
    <MushafSettingsSection title={t("mushafTurnSection")}>
      <View style={styles.themeRow}>
        {options.map(option => {
          const selected = option.id === turn
          return (
            <Pressable
              key={option.id}
              onPress={() => onSelect(option.id)}
              style={[styles.turnItem, selected && styles.turnItemOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
            >
              <Ionicons name={option.icon} size={20} color={GOLD} />
              <Text style={[styles.themeLabel, selected && { color: GOLD }]}>{option.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </MushafSettingsSection>
  )
}

/**
 * Read mode: Tajweed colours on / off, with the colour legend while on.
 * status: loading (downloading this surah's Tajweed text) / offline (couldn't download).
 */
export function TajweedSection({ on, status, onToggle }: { on: boolean; status: string; onToggle: () => void }) {
  const { t } = useTranslation()
  return (
    <MushafSettingsSection title={t("tajweedSection")}>
      <Pressable
        onPress={onToggle}
        style={[styles.tajRow, on && styles.turnItemOn]}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={t("tajweedToggle")}
      >
        <Ionicons name="color-palette-outline" size={20} color={GOLD} />
        <Text style={[styles.tajTitle, on && { color: GOLD }]}>{t("tajweedToggle")}</Text>
        <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={22} color={on ? GOLD : "rgba(255,255,255,0.5)"} />
      </Pressable>
      {on && status === "loading" ? <Text style={styles.tajNote}>{t("tajweedLoading")}</Text> : null}
      {on && status === "offline" ? <Text style={styles.tajNote}>{t("tajweedOffline")}</Text> : null}
      {on ? (
        <View style={styles.tajLegend}>
          {TAJWEED_LEGEND.map(item => (
            <View key={item.key} style={styles.tajLegendRow}>
              <View style={[styles.tajDot, { backgroundColor: tajweedColor(item.sample, true) }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.tajLegendName}>{t(`tajweed_${item.key}`)}</Text>
                <Text style={styles.tajLegendHint}>{t(`tajweed_${item.key}_hint`)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.tajNote}>{t("tajweedHint")}</Text>
      )}
    </MushafSettingsSection>
  )
}

const styles = StyleSheet.create({
  tajRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)" },
  tajTitle: { flex: 1, color: "rgba(255,255,255,0.9)", fontSize: 14.5, fontWeight: "700" },
  tajNote: { color: "rgba(255,255,255,0.6)", fontSize: 12, marginTop: 8, lineHeight: 17 },
  tajLegend: { marginTop: 10, gap: 8 },
  tajLegendRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  tajDot: { width: 14, height: 14, borderRadius: 7, marginTop: 3 },
  tajLegendName: { color: "#fff", fontSize: 13.5, fontWeight: "700" },
  tajLegendHint: { color: "rgba(255,255,255,0.65)", fontSize: 12, marginTop: 1 },
  turnItem: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)" },
  turnItemOn: { borderColor: GOLD, borderWidth: 2, backgroundColor: "rgba(201,168,76,0.12)" },
  themeRow: { flexDirection: "row", gap: 8 },
  themeItem: { flex: 1, alignItems: "center", gap: 6 },
  themeSwatch: {
    width: "100%",
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  themeSwatchOn: { borderWidth: 2.5, borderColor: GOLD },
  themeHalf: { position: "absolute", right: 0, top: 0, bottom: 0, width: "50%" },
  themeMark: { fontSize: 18 },
  themeLabel: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "600" },
  backdrop: {
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  panel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    backgroundColor: NAVY,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 16,
  },
  panelLeftEdge: {
    borderRightWidth: 1,
    borderRightColor: "rgba(201,168,76,0.35)",
  },
  panelRightEdge: {
    borderLeftWidth: 1,
    borderLeftColor: "rgba(201,168,76,0.35)",
  },
  panelHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(201,168,76,0.35)",
  },
  panelTitle: {
    flex: 1,
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  closeBtn: {
    padding: 4,
  },
  panelBody: {
    padding: 16,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: GOLD,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  sectionBody: {
    gap: 10,
  },
  option: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.05)",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  optionSelected: {
    borderColor: GOLD,
    backgroundColor: "rgba(201,168,76,0.12)",
  },
  optionPremium: {
    borderColor: "rgba(201,168,76,0.45)",
    backgroundColor: "rgba(201,168,76,0.06)",
  },
  proPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: GOLD,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  proPillText: {
    color: NAVY,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  lockedNote: {
    color: GOLD,
    fontSize: 11,
    marginTop: 1,
  },
  previewLocked: {
    opacity: 0.55,
  },
  proHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  proHeaderText: {
    color: GOLD,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  proHeaderOn: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 11,
  },
  optionTop: {
    alignItems: "center",
    gap: 10,
  },
  optionLabels: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  optionNote: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 12,
  },
  preview: {
    color: "#FAF6EE",
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 4,
  },
  modeOption: {
    paddingBottom: 12,
  },
  sizeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.05)",
    padding: 8,
  },
  sizeBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: GOLD,
    backgroundColor: "rgba(201,168,76,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  sizeBtnDisabled: {
    opacity: 0.35,
  },
  sizeValue: {
    alignItems: "center",
  },
  quickAction: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingTop: 12, paddingBottom: 12 },
  sizeMarkLatin: { color: "#fff", fontWeight: "700" },
  sizeMark: {
    color: "#FAF6EE",
    fontWeight: "700",
  },
})

// Premium look: a touch brighter blue, bolder text and solid gold buttons.
const P = StyleSheet.create({
  panel: { backgroundColor: "#24507F" },
  panelTitle: { fontSize: 18, fontWeight: "800" },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  option: { borderRadius: 14, borderColor: "rgba(255,255,255,0.16)", backgroundColor: "rgba(255,255,255,0.08)" },
  optionSelected: { borderWidth: 1.5, backgroundColor: "rgba(201,168,76,0.16)" },
  optionLabel: { fontSize: 15, fontWeight: "700" },
  sizeBtn: { width: 46, height: 46, borderRadius: 12, borderWidth: 0, backgroundColor: GOLD },
})
