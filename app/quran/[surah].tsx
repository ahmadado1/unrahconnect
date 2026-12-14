import { prefetchTafsirSurah } from "@/lib/tafsir"
import VerseAudioDownload from "@/app/components/VerseAudioDownload"
import SurahAudioDownload from "@/app/components/SurahAudioDownload"
import SurahInfoSheet from "@/app/components/SurahInfoSheet"
import MushafVerseMenu from "@/app/components/MushafVerseMenu"
import AyahAISheet, { type AyahForAI } from "@/app/components/AyahAISheet"
import { parseTajweed, TajweedWordsContext, tajweedColor, useTajweedPage, useTajweedSurah, type TajweedSegment } from "@/lib/tajweed"
import QuranGoalSheet from "@/app/components/QuranGoalSheet"
import { goalLabel, markGoalReadUpTo, markPagesRead, recordGoalSpot } from "@/lib/quranGoals"
import { showGoalDone } from "@/lib/goalCelebration"
import TafsirSheet from "@/app/components/TafsirSheet"
import MushafFittedLine, { MUSHAF_FONT_BOLD, MUSHAF_INK } from "@/app/components/MushafFittedLine"
import QuranJumpPicker, { type QuranJumpTarget } from "@/app/components/QuranJumpPicker"
import MushafSettingsDrawer, {
  MushafPageDesignSection,
  MushafPageTurnSection,
  MushafThemeSection,
  TajweedSection,
  MushafFontSection,
  MushafReadModeSection,
  MushafTextSizeSection,
  TranslationSizeSection,
  MushafQuickActions,
} from "@/components/MushafSettingsDrawer"
import { useTheme } from "@/context/themeContext"
import i18n from "@/i18n"
import { considerStoreReview } from "@/lib/storeReviewPrompt"
import { useMushafFontSize, useTranslationFontSize } from "@/lib/mushafFontSize"
import {
  MUSHAF_FONT_ASSETS,
  mushafFontMetrics,
  QPC_HAFS_BISMILLAH,
  useMushafFont,
  UTHMANI_MUSHAF_FONT,
  verseModeFont,
  type MushafFontConfig,
} from "@/lib/mushafFonts"
import { juzForPage } from "@/lib/mushafJuz"
import {
  MushafPaletteContext,
  useMushafPalette,
  useMushafReader,
  withSurahWord,
  type PageDesign,
  type PageTurn,
  type ReaderPalette,
} from "@/lib/mushafReader"
import {
  ArabesqueFrame,
  AyahMedallion,
  CuspLabel,
  OrnateBandBackground,
  SurahNameLabel,
  FRAME_BAND,
  FRAME_INSET,
  OpeningFrame,
  OrnateHeaderBand,
  openingTextBox,
} from "@/app/components/MushafOrnaments"
import MushafReaderMenu, { MushafTapHint, type MenuAudio, type MenuGoal } from "@/app/components/MushafReaderMenu"
import MushafPageTurner, { type PageTurnerHandle } from "@/app/components/MushafPageTurner"
import { isSurahEndPage, surahForPage } from "@/lib/quranPages"
import { lastVisibleVerse, MushafLineContext, pickReadingVerse, verseOrder, type LinePos } from "@/lib/mushafSpot"
import { goalStats, loadGoals, onGoalsChange, sortGoals } from "@/lib/quranGoals"
import { toArabicIndic } from "@/lib/mushafFontSize"
import { createMushafJumpId } from "@/lib/mushafJump"
import {
  getCachedQuranReadMode,
  getQuranReadMode,
  setQuranReadMode,
  type QuranReadMode,
} from "@/lib/quranReadMode"
import { AL_KAHF_SURAH_NUMBER } from "@/lib/alKahfWindow"
import { AL_MULK_SURAH_NUMBER } from "@/lib/homeQuranCard"
import { KAHF_AYAH_COUNT, saveKahfWeeklyProgress } from "@/lib/kahfWeekly"
import { scheduleAlKahfReminder, scheduleAlMulkReminder, scheduleQuranGoalReminders } from "@/lib/notifications"
import { recordQuranLastRead } from "@/lib/quranLastRead"
import { ayahCountForSurah, getSurahMeta } from "@/lib/quranSurahMeta"
import { useFonts } from "@expo-google-fonts/scheherazade-new"
import { Ionicons } from "@expo/vector-icons"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useKeepAwake } from "expo-keep-awake"
import { useFocusEffect, useLocalSearchParams, useRouter, Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { ActivityIndicator, Alert, AppState, Dimensions, FlatList, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native"
import * as Clipboard from "expo-clipboard"
import * as Haptics from "expo-haptics"
import TouchableOpacity from "@/app/components/AppPressable"
import Reanimated, { FadeIn, ZoomIn } from "react-native-reanimated"
import { FlatList as GestureFlatList, Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { supabase } from "../../lib/supabase"
import VerseReciterPicker from "@/app/components/VerseReciterPicker"
import { usePremium } from "@/lib/premium"
import {
  getVerseReciter,
  loadVerseReciterId,
  pauseQuran,
  playVerse,
  resumeQuran,
  saveVerseReciterId,
  stopQuranAudio,
} from "@/lib/quranAudio"
import { useQuranPlayback } from "@/lib/useQuranPlayback"
import { buildMushafBlocks, type MushafBlock } from "../../lib/mushafLines"
import {
  fetchAndCachePage,
  getFirstVerseOnPage,
  isUsableMushafPage,
  pageHasQpcHafsText,
  preloadAdjacentPages,
  refreshPageFromNetwork,
  type MushafPageData,
} from "../../lib/quranPageCache"
import {
  fetchAndCacheSurah,
  ensureQpcText,
  normalizeReadLanguage,
  peekCachedSurah,
  readSurahOfflineFirst,
  hasTranslation,
} from "../../lib/quranReadCache"

function revelationLabel(type: string, t: (key: string) => string) {
  const value = type.toLowerCase()
  if (value.startsWith("med")) return t("quranMedinan")
  if (value.startsWith("mec") || value.startsWith("mak")) return t("quranMeccan")
  return type
}

// ─── TYPES ───────────────────────────────────────────────────────────────────

type Verse = {
  number: number
  numberInQuran: number
  text: string
  translation: string
  page: number
  /** KFGQPC Hafs text (same as the Mushaf mode); Read mode uses it with the KFGQPC font */
  qpc?: string
}

// MushafVerse and MushafPageData imported from lib/quranPageCache

const VERSE_VIEWABILITY = { itemVisiblePercentThreshold: 50 }
/** Quran goal: seconds a page must be on screen (added up) before it counts as read. */
/** A page counts for the Quran goal after this many seconds on screen (added up). */
const GOAL_PAGE_SECONDS = 8
/** The last page of a surah is often short: it counts sooner. */
const GOAL_LAST_PAGE_SECONDS = 3
const BISMILLAH = "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
const MUSHAF_PAGE_COUNT = 604
const { width: SCREEN_WIDTH } = Dimensions.get("window")

const MUSHAF_INSETS = {
  scrollPaddingH: 4,
  frameOuterMargin: 4,
  frameOuterBorder: 2.5,
  frameOuterPadding: 4,
  frameInnerBorder: 1,
  contentPaddingH: 12,
} as const

const MUSHAF_INNER_FRAME_WIDTH =
  SCREEN_WIDTH -
  MUSHAF_INSETS.scrollPaddingH * 2 -
  MUSHAF_INSETS.frameOuterMargin * 2 -
  MUSHAF_INSETS.frameOuterBorder * 2 -
  MUSHAF_INSETS.frameOuterPadding * 2 -
  MUSHAF_INSETS.frameInnerBorder * 2

// ─── MUSHAF HELPERS ──────────────────────────────────────────────────────────

function SurahBanner({
  name,
  fontsLoaded,
  fontSize,
}: {
  name: string
  fontsLoaded: boolean
  fontSize: number
}) {
  const pal = useMushafPalette()
  if (!name || !fontsLoaded) return null

  return (
    <View style={mStyles.surahBanner}>
      <View style={[mStyles.surahBannerFrame, { borderColor: pal.gold, backgroundColor: pal.badgeBg }]}>
        <View style={[mStyles.surahBannerInner, { borderColor: pal.gold, backgroundColor: pal.labBg }]}>
          <View style={mStyles.surahBannerSide}>
            <View style={mStyles.surahBannerDiamondOuter} />
            <View style={mStyles.surahBannerDiamondInner} />
          </View>
          <Text
            style={[
              mStyles.surahBannerText,
              { fontSize: Math.round(fontSize * 0.95), fontFamily: MUSHAF_FONT_BOLD, color: pal.label },
            ]}
          >
            {name}
          </Text>
          <View style={mStyles.surahBannerSide}>
            <View style={mStyles.surahBannerDiamondInner} />
            <View style={mStyles.surahBannerDiamondOuter} />
          </View>
        </View>
      </View>
    </View>
  )
}

function BismillahLine({
  fontsLoaded,
  fontSize,
  mushafFont,
}: {
  fontsLoaded: boolean
  fontSize: number
  mushafFont: MushafFontConfig
}) {
  const pal = useMushafPalette()
  if (!fontsLoaded) return null
  const metrics = mushafFontMetrics(mushafFont, fontSize)
  return (
    <View style={[mStyles.bismillahRow, { borderColor: pal.gold }]}>
      <Text
        style={[
          mStyles.bismillahText,
          {
            fontSize: metrics.fontSize,
            lineHeight: metrics.bismillahLineHeight,
            fontFamily: mushafFont.family,
            color: pal.ink,
          },
        ]}
      >
        {mushafFont.textField === "text_qpc_hafs" ? QPC_HAFS_BISMILLAH : BISMILLAH}
      </Text>
    </View>
  )
}

type MushafFocus = {
  id: number
  surah: number
  ayah: number
  page: number
}

function paragraphHasVerse(block: MushafBlock, verseKey: string) {
  return block.type === "paragraph" && block.pieces.some(piece => piece.key.startsWith(`${verseKey}-`))
}

function MushafTextFlow({
  blocks,
  fontsLoaded,
  surahNames,
  fontSize,
  mushafFont,
  headerSurah,
  headerHighlighted,
  headerRef,
  verseKey,
  verseHighlighted,
  verseAnchorRef,
  onParagraphSettled,
  onAnchorLayout,
  onVersePress,
  hideBanner = false,
}: {
  hideBanner?: boolean
  blocks: MushafBlock[]
  fontsLoaded: boolean
  surahNames: Record<number, string>
  fontSize: number
  mushafFont: MushafFontConfig
  headerSurah?: number
  headerHighlighted: boolean
  headerRef?: { current: View | null }
  verseKey?: string
  verseHighlighted: boolean
  verseAnchorRef?: { current: View | null }
  onParagraphSettled: (blockKey: string) => void
  onAnchorLayout?: () => void
  onVersePress?: (verseKey: string) => void
}) {
  const lineRegistry = useContext(MushafLineContext)
  const headingViews = useRef(new Map<string, View | null>())
  return (
    <View style={mStyles.textFlow}>
      {blocks.map(block => {
        if (block.type === "surahStart") {
          const { surahNumber } = block
          const isTarget = headerSurah === surahNumber
          return (
            <View
              key={block.key}
              ref={el => {
                headingViews.current.set(block.key, el)
                if (isTarget && headerRef) headerRef.current = el
              }}
              collapsable={false}
              onLayout={() => {
                if (isTarget) onAnchorLayout?.()
                lineRegistry?.report(block.key, `${surahNumber}:1`, headingViews.current.get(block.key) ?? null)
              }}
              style={mStyles.flowSurahBlock}
            >
              {isTarget && headerHighlighted ? (
                <View pointerEvents="none" style={mStyles.headerGlow} />
              ) : null}
              {hideBanner ? null : (
                <SurahBanner
                  name={surahNames[surahNumber] ?? ""}
                  fontsLoaded={fontsLoaded}
                  fontSize={fontSize}
                />
              )}
              {surahNumber !== 9 && surahNumber !== 1 && (
                <BismillahLine fontsLoaded={fontsLoaded} fontSize={fontSize} mushafFont={mushafFont} />
              )}
            </View>
          )
        }

        const isVerseAnchor = Boolean(verseKey && paragraphHasVerse(block, verseKey))
        return (
          <MushafFittedLine
            key={block.key}
            block={block}
            fontsLoaded={fontsLoaded}
            fontSize={fontSize}
            mushafFont={mushafFont}
            anchorVerseKey={isVerseAnchor ? verseKey : undefined}
            anchorRef={isVerseAnchor ? verseAnchorRef : undefined}
            highlighted={isVerseAnchor && verseHighlighted}
            onSettled={() => onParagraphSettled(block.key)}
            onAnchorLayout={isVerseAnchor ? onAnchorLayout : undefined}
            onVersePress={onVersePress}
          />
        )
      })}
    </View>
  )
}

function MushafPageContent({
  pageNumber,
  fontsLoaded,
  surahNames,
  targetSurah,
  focus,
  pageHeight,
  fontSize,
  mushafFont,
  surahEndKey,
  onSurahEndReady,
  onVersePress,
  design = "ornate",
  pal,
  topInset = 0,
  bottomInset = 0,
  onSpot,
  tajweed = false,
}: {
  /** Tajweed colours on (Aa → Tajweed): words are coloured by rule. */
  tajweed?: boolean
  /** Current page only: the ayah being read, and the last ayah on screen ("surah:ayah"). */
  onSpot?: (verseKey: string, lastSeenKey: string | null) => void
  design?: PageDesign
  pal: ReaderPalette
  topInset?: number
  bottomInset?: number
  pageNumber: number
  fontsLoaded: boolean
  surahNames: Record<number, string>
  targetSurah?: number
  /** Set only for the page opened from a surah, ayah, or jump. Swiping does not set this. */
  focus: MushafFocus | null
  pageHeight: number
  fontSize: number
  mushafFont: MushafFontConfig
  /** `surah:ayah` of the last ayah. Set only on the page currently on screen. */
  surahEndKey?: string
  onSurahEndReady?: () => void
  onVersePress?: (verseKey: string) => void
}) {
  const { t } = useTranslation()
  const [pageData, setPageData] = useState<MushafPageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [highlighted, setHighlighted] = useState(false)
  const [qpcSettled, setQpcSettled] = useState(mushafFont.textField !== "text_qpc_hafs")
  const [settledIds, setSettledIds] = useState<Record<string, true>>({})
  const scrollRef = useRef<ScrollView>(null)
  const contentRef = useRef<View>(null)
  const portRef = useRef<View>(null)
  const anchorRef = useRef<View>(null)
  const alignRef = useRef<() => void>(() => {})
  const alignedKey = useRef("")
  // Size of the framed area, and the text size used inside the oval of the opening pages.
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [openingFont, setOpeningFont] = useState(() => Math.min(fontSize, 26))
  const openingHeight = useRef(0)
  const openingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    setOpeningFont(Math.min(fontSize, 26))
  }, [fontSize, box.w, box.h])
  useEffect(() => () => {
    if (openingTimer.current) clearTimeout(openingTimer.current)
  }, [])

  // ── Where in this page is the reader? (see lib/mushafSpot.ts) ──
  const linePos = useRef(new Map<string, LinePos>())
  const scrollState = useRef({ y: 0, viewH: 0, contentH: 0, moved: false })
  const onSpotRef = useRef(onSpot)
  onSpotRef.current = onSpot
  const spotTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSpot = useRef("")
  const emitSpot = useCallback((delay = 350) => {
    if (spotTimer.current) clearTimeout(spotTimer.current)
    spotTimer.current = setTimeout(() => {
      if (!onSpotRef.current) return
      const st = scrollState.current
      // Opened at a given ayah and not scrolled yet: that ayah is the spot.
      const opened = focus && focus.page === pageNumber && !st.moved ? `${focus.surah}:${Math.max(1, focus.ayah)}` : null
      const lines = [...linePos.current.values()]
      const verse = opened ?? pickReadingVerse(lines, st.y, st.viewH, st.contentH)
      const seen = lastVisibleVerse(lines, st.y, st.viewH)
      const sig = `${verse}|${seen}`
      if (verse && sig !== lastSpot.current) {
        lastSpot.current = sig
        onSpotRef.current(verse, seen)
      }
    }, delay)
  }, [focus, pageNumber])
  useEffect(() => () => {
    if (spotTimer.current) clearTimeout(spotTimer.current)
  }, [])
  // This page just became the current one: report its spot.
  useEffect(() => {
    if (onSpot) {
      lastSpot.current = ""
      emitSpot(500)
    }
  }, [Boolean(onSpot), emitSpot])
  const lineRegistry = useMemo(
    () => ({
      report: (key: string, verseKey: string, view: View | null, lastVerseKey?: string) => {
        const content = contentRef.current
        if (!view || !content) return
        try {
          view.measureLayout(
            content as any,
            (_x: number, y: number, _w: number, h: number) => {
              linePos.current.set(key, { y, h, verse: verseKey, last: lastVerseKey })
              emitSpot(600)
            },
            () => {},
          )
        } catch {}
      },
    }),
    [emitSpot],
  )
  // A new layout (font size, page data): forget old line positions.
  useEffect(() => {
    linePos.current.clear()
  }, [pageNumber, fontSize, mushafFont.id])

  useEffect(() => {
    let active = true
    const requested = pageNumber
    setLoading(true)
    setError(false)
    setPageData(null)
    setHighlighted(false)

    fetchAndCachePage(requested).then(data => {
      if (!active || requested !== pageNumber) return
      if (!isUsableMushafPage(data)) {
        setPageData(null)
        setError(true)
        setLoading(false)
        return
      }
      setPageData(data)
      setError(false)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [pageNumber, retryCount])

  const needsQpcText = mushafFont.textField === "text_qpc_hafs"
  const hasQpcText = pageHasQpcHafsText(pageData)

  // Pages cached before text_qpc_hafs was requested: fetch once, keep showing Scheherazade New until then.
  useEffect(() => {
    if (!isUsableMushafPage(pageData)) {
      setQpcSettled(false)
      return
    }
    if (!needsQpcText || hasQpcText) {
      setQpcSettled(true)
      return
    }
    let active = true
    setQpcSettled(false)
    refreshPageFromNetwork(pageNumber).then(fresh => {
      if (!active) return
      if (pageHasQpcHafsText(fresh)) setPageData(fresh)
      else setQpcSettled(true)
    })
    return () => {
      active = false
    }
  }, [needsQpcText, hasQpcText, pageData, pageNumber])

  // Tajweed colours: the Tajweed text is in the standard Uthmani spelling, so the Madinah (KFGQPC)
  // font is swapped for Amiri Quran while they are on (same as Read mode).
  const tajweedPage = useTajweedPage(pageNumber, tajweed)
  const tajweedValue = useMemo(
    () => (tajweedPage.words ? { words: tajweedPage.words, dark: pal.dark } : null),
    [tajweedPage.words, pal.dark],
  )
  const pageFont = tajweedValue
    ? verseModeFont(mushafFont)
    : needsQpcText && !hasQpcText
      ? UTHMANI_MUSHAF_FONT
      : mushafFont
  const flowBlocks = isUsableMushafPage(pageData) ? buildMushafBlocks(pageData.verses) : []
  const paragraphCount = flowBlocks.filter(block => block.type === "paragraph").length
  const focusKey = focus ? `${focus.id}:${focus.page}:${focus.surah}:${focus.ayah}` : ""
  const layoutKey = `${pageNumber}:${pageFont.id}:${fontSize}:${hasQpcText}:${pageData?.verses.length ?? 0}`
  const toHeader = !focus || focus.ayah <= 1
  const verseKey = focus && focus.ayah > 1 ? `${focus.surah}:${focus.ayah}` : undefined
  const startsAtTop =
    flowBlocks[0]?.type === "surahStart" && flowBlocks[0].surahNumber === focus?.surah

  const paragraphsSettled =
    paragraphCount === 0 ||
    flowBlocks.every(block => block.type !== "paragraph" || settledIds[`${layoutKey}:${block.key}`])

  const onParagraphSettled = useCallback((blockKey: string) => {
    const id = `${layoutKey}:${blockKey}`
    setSettledIds(prev => (prev[id] ? prev : { ...prev, [id]: true }))
  }, [layoutKey])

  alignRef.current = () => {
    if (!focus || focus.page !== pageNumber || !focusKey) return
    if (alignedKey.current === focusKey) return
    if (toHeader && startsAtTop && flowBlocks.length > 0) {
      alignedKey.current = focusKey
      return
    }
    const anchor = anchorRef.current
    const content = contentRef.current
    const port = portRef.current
    const scroll = scrollRef.current
    if (!anchor || !content || !port || !scroll) return
    anchor.measureInWindow((_ax, anchorY, _aw, anchorH) => {
      if (alignedKey.current === focusKey || anchorH < 2) return
      content.measureInWindow((_cx, contentY) => {
        const yInContent = anchorY - contentY
        if (!Number.isFinite(yInContent) || yInContent < 1) return
        port.measureInWindow((_px, portY) => {
          if (alignedKey.current === focusKey) return
          const delta = anchorY - portY
          if (delta < 40 && delta > -16) {
            if (!paragraphsSettled) return
            alignedKey.current = focusKey
            setHighlighted(true)
            return
          }
          scroll.scrollTo({ y: Math.max(0, yInContent - 12), animated: false })
        })
      })
    })
  }

  useEffect(() => {
    if (!focus || focus.page !== pageNumber || !focusKey) return
    if (toHeader && startsAtTop && flowBlocks.length > 0) return
    alignedKey.current = ""
    const started = Date.now()
    let frame = 0
    let alive = true
    const tick = () => {
      if (!alive) return
      alignRef.current()
      if (alignedKey.current === focusKey) return
      if (Date.now() - started < 4000) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      alive = false
      cancelAnimationFrame(frame)
    }
  }, [focus, focusKey, pageNumber, pageData, fontsLoaded, qpcSettled, startsAtTop, toHeader, flowBlocks.length, layoutKey])

  useEffect(() => {
    if (!highlighted) return
    const timer = setTimeout(() => setHighlighted(false), 1500)
    return () => clearTimeout(timer)
  }, [highlighted])

  useEffect(() => {
    if (!onSurahEndReady || !surahEndKey || loading || error || !isUsableMushafPage(pageData)) return
    if (!pageData.verses.some(verse => verse.verse_key === surahEndKey)) return
    onSurahEndReady()
  }, [onSurahEndReady, surahEndKey, loading, error, pageData])

  if (loading) {
    return (
      <View style={[mStyles.pageContainer, { backgroundColor: pal.page }]}>
        <View style={[mStyles.pageLoading, { backgroundColor: pal.page }]}>
          <ActivityIndicator color={pal.gold} size="large" />
        </View>
      </View>
    )
  }

  if (error || !isUsableMushafPage(pageData)) {
    return (
      <View style={[mStyles.pageContainer, { backgroundColor: pal.page }]}>
        <View style={[mStyles.pageLoading, { backgroundColor: pal.page }]}>
          <Text style={mStyles.pageError}>{t("quranPageLoadFailed")}</Text>
          <TouchableOpacity
            onPress={() => setRetryCount(count => count + 1)}
            style={mStyles.pageRetry}
            accessibilityLabel={t("quranPageRetry")}
          >
            <Text style={mStyles.pageRetryText}>{t("quranPageRetry")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  const primarySurah = parseInt(pageData.verses[0]?.verse_key.split(":")[0] ?? "1", 10)
  // The surah at the top of this page (not the one the reader was opened for).
  const primarySurahName = surahNames[primarySurah] ?? ""
  // Prefer API juz; always clamp via Madani page→juz so layout never glues juz+page (e.g. "Juz 350")
  const juzNumber = juzForPage(pageNumber)

  const juzLabel = t("quranJuz", { number: juzNumber })
  const pageLabel = t("quranPage", { number: pageNumber })
  const surahTitle = withSurahWord(primarySurahName)
  const containerStyle = [
    mStyles.pageContainer,
    { backgroundColor: pal.page, paddingTop: topInset, paddingBottom: bottomInset },
    pageHeight > 0 && { height: pageHeight },
  ]
  const measureBox = (event: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = event.nativeEvent.layout
    setBox(current => (Math.abs(current.w - width) < 1 && Math.abs(current.h - height) < 1 ? current : { w: width, h: height }))
  }

  const flow = (size: number, hideBanner = false) => (
    <TajweedWordsContext.Provider value={tajweedValue}>
      <MushafTextFlow
        blocks={flowBlocks}
        fontsLoaded={fontsLoaded}
        surahNames={surahNames}
        fontSize={size}
        mushafFont={pageFont}
        hideBanner={hideBanner}
        headerSurah={focus && toHeader ? focus.surah : undefined}
        headerHighlighted={highlighted && toHeader}
        headerRef={toHeader ? anchorRef : undefined}
        verseKey={verseKey}
        verseHighlighted={highlighted && !toHeader}
        verseAnchorRef={verseKey ? anchorRef : undefined}
        onParagraphSettled={onParagraphSettled}
        onAnchorLayout={() => alignRef.current()}
        onVersePress={onVersePress}
      />
    </TajweedWordsContext.Provider>
  )

  // The page text scrolls inside the frame when a large text size does not fit.
  const scroll = (children: ReactNode) => (
    <View ref={portRef} style={[mStyles.pageScroll, mStyles.clear]} collapsable={false}>
      <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        ref={scrollRef}
        style={[mStyles.pageScroll, mStyles.clear]}
        contentContainerStyle={mStyles.pageScrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        directionalLockEnabled
        scrollEventThrottle={16}
        onLayout={e => {
          scrollState.current.viewH = e.nativeEvent.layout.height
        }}
        onContentSizeChange={(_w, h) => {
          scrollState.current.contentH = h
          alignRef.current()
        }}
        onScroll={e => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent
          const st = scrollState.current
          // Ignore the small automatic scroll that lines the page up with an ayah on opening.
          if (Math.abs(contentOffset.y - st.y) > 2 && alignedKey.current) st.moved = true
          st.y = contentOffset.y
          st.viewH = layoutMeasurement.height
          st.contentH = contentSize.height
          emitSpot(150)
        }}
      >
        <View ref={contentRef} collapsable={false} onLayout={() => alignRef.current()}>
          {/* Every page measures its lines (also the ones rendered next to the current page), so the
              spot is ready the moment the page is turned to. Only the current page reports it. */}
          <MushafLineContext.Provider value={lineRegistry}>{children}</MushafLineContext.Provider>
        </View>
      </ScrollView>
    </View>
  )

  // Opening pages (Al-Fatiha, start of Al-Baqarah): the text sits in a decorated oval.
  if (design === "ornate" && pageNumber <= 2) {
    const textBox = box.w > 0 ? openingTextBox(box.w, box.h) : null
    return (
      <View style={containerStyle}>
        <View style={mStyles.ornateArea} onLayout={measureBox}>
          <OpeningFrame
            width={box.w}
            height={box.h}
            p={pal}
            title={surahTitle}
            pageLabel={toArabicIndic(pageNumber)}
            idKey={`o${pageNumber}`}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              contentContainerStyle={mStyles.openingScroll}
              onContentSizeChange={(_w, h) => {
                // Make the text smaller until it fits the oval (waits for the lines to settle).
                openingHeight.current = h
                if (openingTimer.current) clearTimeout(openingTimer.current)
                openingTimer.current = setTimeout(() => {
                  if (textBox && openingHeight.current > textBox.h + 1) {
                    setOpeningFont(size => (size > 16 ? size - 2 : size))
                  }
                }, 250)
              }}
            >
              {flow(openingFont, true)}
            </ScrollView>
          </OpeningFrame>
        </View>
      </View>
    )
  }

  // Ornate page: arabesque border, header band (Juz · surah · page), page number at the foot.
  if (design === "ornate") {
    const innerWidth = Math.max(0, box.w - 2 * FRAME_INSET)
    return (
      <View style={containerStyle}>
        <View style={mStyles.ornateArea} onLayout={measureBox}>
          <ArabesqueFrame width={box.w} height={box.h} p={pal} idKey={`f${pageNumber}`} />
          <View style={[mStyles.ornateInner, { top: FRAME_INSET - 1, left: FRAME_INSET, right: FRAME_INSET, bottom: FRAME_INSET }]}>
            <OrnateHeaderBand
              width={innerWidth}
              p={pal}
              juzLabel={juzLabel}
              surahLabel={surahTitle}
              surahOnLeft={pageNumber % 2 === 1}
              idKey={`h${pageNumber}`}
            />
            {scroll(<View style={mStyles.ornateContent}>{flow(fontSize)}</View>)}
          </View>
          <View pointerEvents="none" style={mStyles.ornatePageNo}>
            <CuspLabel width={62} height={FRAME_BAND} p={pal} text={toArabicIndic(pageNumber)} />
          </View>
        </View>
      </View>
    )
  }

  // Simple page: thin gold lines (the earlier design), in the chosen colours.
  return (
    <View style={containerStyle}>
      <View style={[mStyles.pageMetaBar, { backgroundColor: pal.page, borderBottomColor: `${pal.gold}55` }]}>
        <Text style={[mStyles.metaText, { color: pal.meta }]}>{juzLabel}</Text>
        <Text style={[mStyles.metaSeparator, { color: pal.meta }]}>·</Text>
        <Text style={[mStyles.metaText, { color: pal.meta }]}>{pageLabel}</Text>
        <Text style={[mStyles.metaText, mStyles.metaSurah, { color: pal.gold }]} numberOfLines={1}>
          {primarySurahName}
        </Text>
      </View>
      {scroll(
        <View style={[mStyles.pageFrameOuter, { borderColor: pal.meta, backgroundColor: pal.page }]}>
          <View style={[mStyles.pageFrameInner, { borderColor: pal.meta, backgroundColor: pal.page }]}>
            <View style={mStyles.pageContent}>
              <View style={mStyles.ornamentTop}>
                <View style={[mStyles.borderLineOuter, { backgroundColor: pal.meta }]} />
                <View style={[mStyles.borderLineInner, { backgroundColor: pal.meta }]} />
              </View>
              {flow(fontSize)}
              <View style={mStyles.ornamentBottom}>
                <View style={[mStyles.borderLineInner, { backgroundColor: pal.meta }]} />
                <View style={[mStyles.borderLineOuter, { backgroundColor: pal.meta }]} />
              </View>
            </View>
          </View>
        </View>,
      )}
    </View>
  )
}

function MushafView({
  currentPage,
  setCurrentPage,
  insets,
  router,
  fontsLoaded,
  targetSurah,
  targetAyah,
  mushafFocus,
  onJump,
  onOpenSettings,
  fontSize,
  mushafFont,
  surahEndKey,
  onSurahEndReady,
  onVersePress,
  onOpenGoal,
  design,
  pal,
  onListen,
  onOpenInfo,
  turnMode,
  tajweed = false,
  audio,
  onToggleAudio,
  onStopAudio,
  onSpot,
}: {
  /** The ayah being read on the current page, and the last ayah on screen */
  onSpot?: (page: number, surah: number, ayah: number, seen: { surah: number; ayah: number } | null) => void
  turnMode: PageTurn
  /** Tajweed colours on the Mushaf pages (Aa → Tajweed) */
  tajweed?: boolean
  /** Recitation playing or paused (shown in the menu instead of the page slider). */
  audio: MenuAudio | null
  onToggleAudio: () => void
  onStopAudio: () => void
  design: PageDesign
  pal: ReaderPalette
  /** Listen from the first ayah of this page. */
  onListen: (page: number) => void
  /** About the surah of this page. */
  onOpenInfo: (surah: number) => void
  currentPage: number
  setCurrentPage: (p: number) => void
  insets: any
  router: any
  fontsLoaded: boolean
  targetSurah?: number
  targetAyah?: number
  mushafFocus: MushafFocus | null
  onJump: (target: QuranJumpTarget) => void
  onOpenSettings: () => void
  fontSize: number
  mushafFont: MushafFontConfig
  surahEndKey?: string
  onSurahEndReady?: () => void
  /** Tap on a verse number: surah, ayah and the surah's name. */
  onVersePress?: (surah: number, ayah: number, surahName: string) => void
  onOpenGoal?: () => void
}) {
  const { t } = useTranslation()
  const flatListRef = useRef<GestureFlatList<number>>(null)
  /**
   * RTL mushaf order: index 0 = page 604 … last = page 1.
   * Swipe right (lower index) → higher page number, as in a printed Arabic mushaf.
   */
  const pages = useRef(
    Array.from({ length: MUSHAF_PAGE_COUNT }, (_, i) => MUSHAF_PAGE_COUNT - i),
  ).current
  const pageToIndex = (page: number) => MUSHAF_PAGE_COUNT - page
  const indexToPage = (index: number) => MUSHAF_PAGE_COUNT - index

  const [surahNames, setSurahNames] = useState<Record<number, string>>({})
  const [jumpOpen, setJumpOpen] = useState(false)
  const [pageHeight, setPageHeight] = useState(0)
  const pageIndex = pageToIndex(
    Math.min(Math.max(currentPage, 1), MUSHAF_PAGE_COUNT),
  )
  const pageFromSwipeRef = useRef(false)
  const hasSyncedPagerRef = useRef(false)
  /** Next page change comes from the page slider: jump there without animating through pages. */
  const instantRef = useRef(false)

  // ── Reader menu (Apple Books style): shown on open, then hidden; tap the middle to toggle. ──
  const [menuVisible, setMenuVisible] = useState(true)
  const [hintVisible, setHintVisible] = useState(false)
  const touchedRef = useRef(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!touchedRef.current) setMenuVisible(false)
    }, 2500)
    let hintTimer: ReturnType<typeof setTimeout> | null = null
    AsyncStorage.getItem("mushaf_tap_hint_v1")
      .then(seen => {
        if (seen) return
        AsyncStorage.setItem("mushaf_tap_hint_v1", "1").catch(() => {})
        hintTimer = setTimeout(() => {
          setHintVisible(true)
          hintTimer = setTimeout(() => setHintVisible(false), 5000)
        }, 2800)
      })
      .catch(() => {})
    return () => {
      clearTimeout(timer)
      if (hintTimer) clearTimeout(hintTimer)
    }
  }, [])

  const turnerRef = useRef<PageTurnerHandle>(null)
  const turnPage = (delta: 1 | -1) => {
    const next = Math.min(MUSHAF_PAGE_COUNT, Math.max(1, currentPage + delta))
    if (next === currentPage) return
    Haptics.selectionAsync().catch(() => {})
    if (turnMode === "turn" && turnerRef.current) turnerRef.current.turn(delta)
    else setCurrentPage(next)
  }
  const onPageTap = (x: number) => {
    touchedRef.current = true
    setHintVisible(false)
    if (menuVisible) {
      setMenuVisible(false)
      return
    }
    // Printed Arabic Mushaf: the next page is on the left.
    if (x < SCREEN_WIDTH * 0.18) turnPage(1)
    else if (x > SCREEN_WIDTH * 0.82) turnPage(-1)
    else setMenuVisible(true)
  }
  const pageTap = Gesture.Tap()
    .runOnJS(true)
    .maxDistance(10)
    .maxDuration(400)
    .onEnd((event, success) => {
      if (success) onPageTap(event.absoluteX)
    })

  // Today's progress of the most urgent Quran goal (for the ring in the menu).
  const [goal, setGoal] = useState<MenuGoal>(null)
  useEffect(() => {
    const apply = (goals: Awaited<ReturnType<typeof loadGoals>>) => {
      const first = sortGoals(goals)[0]
      if (!first) return setGoal(null)
      const stats = goalStats(first)
      setGoal({ read: stats.todayRead, target: stats.todayTarget })
    }
    loadGoals().then(apply).catch(() => {})
    return onGoalsChange(apply)
  }, [])

  const surahOfPage = (page: number) => surahNames[surahForPage(page)] ?? ""

  useEffect(() => {
    const loadSurahNames = async () => {
      try {
        const cached = await AsyncStorage.getItem("quran_surahs")
        if (cached) {
          const map: Record<number, string> = {}
          JSON.parse(cached).forEach((s: { number: number; name: string }) => {
            map[s.number] = s.name
          })
          setSurahNames(map)
          return
        }
      } catch {}

      try {
        const res = await fetch("https://api.quran.com/api/v4/chapters?language=ar")
        const json = await res.json()
        const map: Record<number, string> = {}
        json.chapters?.forEach((c: { id: number; name_arabic: string }) => {
          map[c.id] = c.name_arabic
        })
        setSurahNames(map)
      } catch {}
    }

    loadSurahNames()
  }, [])

  // Prefetch current ±1 so swipe doesn't hit a loading spinner
  useEffect(() => {
    preloadAdjacentPages(currentPage)
  }, [currentPage])

  // Sync pager when page changes via Prev/Next / jump (not from swipe itself).
  // A new jump shows the page immediately so the inner scroll can measure it.
  useEffect(() => {
    if (pageFromSwipeRef.current) {
      pageFromSwipeRef.current = false
      return
    }
    const jumping = mushafFocus?.page === indexToPage(pageIndex)
    const animated = hasSyncedPagerRef.current && !jumping && !instantRef.current
    instantRef.current = false
    hasSyncedPagerRef.current = true
    const timer = setTimeout(() => {
      flatListRef.current?.scrollToIndex({
        index: pageIndex,
        animated,
      })
    }, jumping ? 0 : 50)
    return () => clearTimeout(timer)
  }, [pageIndex, targetSurah, mushafFocus?.id])

  const renderPage = (item: number) => (
    <MushafPageContent
      key={item}
      pageNumber={item}
      design={design}
      pal={pal}
      tajweed={tajweed}
      topInset={insets.top}
      bottomInset={insets.bottom}
      fontsLoaded={fontsLoaded}
      surahNames={surahNames}
      targetSurah={targetSurah}
      focus={mushafFocus && item === mushafFocus.page ? mushafFocus : null}
      pageHeight={pageHeight}
      fontSize={fontSize}
      mushafFont={mushafFont}
      surahEndKey={item === currentPage ? surahEndKey : undefined}
      onSurahEndReady={item === currentPage ? onSurahEndReady : undefined}
      onSpot={
        item === currentPage && onSpot
          ? (verseKey, seenKey) => {
              const [s2, a2] = verseKey.split(":").map(Number)
              const [s3, a3] = (seenKey ?? "").split(":").map(Number)
              if (s2 && a2) onSpot(item, s2, a2, s3 && a3 ? { surah: s3, ayah: a3 } : null)
            }
          : undefined
      }
      onVersePress={
        onVersePress
          ? key => {
              const [s2, a2] = key.split(":").map(Number)
              if (s2 && a2) onVersePress(s2, a2, surahNames[s2] ?? "")
            }
          : undefined
      }
    />
  )

  return (
    <MushafPaletteContext.Provider value={pal}>
    <GestureHandlerRootView style={[mStyles.mushafRoot, { backgroundColor: pal.page }]}>
      <StatusBar hidden={!menuVisible} style={pal.dark ? "light" : "dark"} animated />

      <QuranJumpPicker
        visible={jumpOpen}
        onClose={() => setJumpOpen(false)}
        onJump={onJump}
        initialSurah={targetSurah}
        initialAyah={targetAyah}
      />

      {turnMode === "turn" ? (
        // Book-style page turn (default)
        <View
          style={mStyles.mushafPager}
          onLayout={event => {
            const height = event.nativeEvent.layout.height
            setPageHeight(current => (Math.abs(current - height) < 1 ? current : height))
          }}
        >
          <MushafPageTurner
            ref={turnerRef}
            currentPage={currentPage}
            width={SCREEN_WIDTH}
            paper={pal.page}
            dark={pal.dark}
            onPageChange={page => {
              Haptics.selectionAsync().catch(() => {})
              setCurrentPage(page)
            }}
            renderPage={renderPage}
            tapGesture={pageTap}
          />
        </View>
      ) : (
      <GestureDetector gesture={pageTap}>
      <View style={mStyles.mushafPager} collapsable={false}>
      <GestureFlatList
        ref={flatListRef}
        data={pages}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={pageIndex}
        keyExtractor={item => item.toString()}
        extraData={`${currentPage}:${design}:${pal.page}:${mushafFont.id}:${fontSize}:${mushafFocus?.id ?? 0}:${mushafFocus?.page ?? 0}:${mushafFocus?.surah ?? 0}:${mushafFocus?.ayah ?? 0}`}
        style={mStyles.mushafPager}
        onLayout={event => {
          const height = event.nativeEvent.layout.height
          setPageHeight(current => (Math.abs(current - height) < 1 ? current : height))
        }}
        windowSize={5}
        maxToRenderPerBatch={3}
        initialNumToRender={3}
        getItemLayout={(_, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        onMomentumScrollEnd={e => {
          const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH)
          const newPage = indexToPage(index)
          if (newPage < 1 || newPage > MUSHAF_PAGE_COUNT || newPage === currentPage) return
          pageFromSwipeRef.current = true
          setCurrentPage(newPage)
        }}
        renderItem={({ item }) => renderPage(item)}
        onScrollToIndexFailed={info => {
          flatListRef.current?.scrollToOffset({
            offset: SCREEN_WIDTH * info.index,
            animated: false,
          })
        }}
      />
      </View>
      </GestureDetector>
      )}

      <MushafReaderMenu
        visible={menuVisible}
        topInset={insets.top}
        bottomInset={insets.bottom}
        p={pal}
        page={currentPage}
        surahLabel={withSurahWord(surahOfPage(currentPage))}
        goal={goal}
        audio={audio}
        onToggleAudio={onToggleAudio}
        onStopAudio={onStopAudio}
        onClose={() => router.back()}
        onBookmarks={() => router.push("/quran/bookmark")}
        onGoTo={() => setJumpOpen(true)}
        onListen={() => onListen(currentPage)}
        onThemes={onOpenSettings}
        onGoal={() => onOpenGoal?.()}
        onInfo={() => onOpenInfo(surahForPage(currentPage))}
      />
      <MushafTapHint visible={hintVisible && !menuVisible} p={pal} bottomInset={insets.bottom} />
    </GestureHandlerRootView>
    </MushafPaletteContext.Provider>
  )
}

  

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────

// One verse card in Read (verse) mode. memo() keeps the long list smooth: a card only
// re-renders when its own data changes (playing, bookmark, font), not on every scroll.
type VerseRowProps = {
  verse: Verse
  isCurrent: boolean
  isLoading: boolean
  isPlaying: boolean
  isBookmarked: boolean
  arabicStyle: any
  /** Text to show (KFGQPC text when the Mushaf font is on, else the normal text) */
  arabicText: string
  cardColor: string
  borderColor: string
  gold: string
  translationColor: string
  /** Translation text size (user setting) */
  translationSize: number
  playLabel: string
  onPlay: (ayah: number) => void
  onBookmark: (verse: Verse) => void
  onTafsir: (ayah: number) => void
  tafsirLabel: string
  /** Copy the ayah (Arabic + translation + reference) */
  onCopy: (verse: Verse) => void
  copyLabel: string
  /** First ayah of a new Mushaf page: show "Page N" above it. */
  newPage: number | null
  pageLabel: string
  /** Reader colours (same as the Mushaf) */
  pal: ReaderPalette
  /** Tajweed colours on: the ayah as coloured pieces (else null) */
  tajweed?: TajweedSegment[] | null
  /** Long-press or "…": the ayah menu (Ask AI, share, reciter…) */
  onMore: (verse: Verse) => void
  moreLabel: string
}

const VerseRow = memo(function VerseRow({
  verse,
  isCurrent,
  isLoading,
  isPlaying,
  isBookmarked,
  arabicStyle,
  arabicText,
  cardColor,
  borderColor,
  gold,
  translationColor,
  translationSize,
  playLabel,
  onPlay,
  onBookmark,
  onTafsir,
  tafsirLabel,
  onCopy,
  copyLabel,
  newPage,
  pageLabel,
  pal,
  tajweed,
  onMore,
  moreLabel,
}: VerseRowProps) {
  return (
    <>
    {newPage ? (
      <View style={styles.pageDivider}>
        <View style={[styles.pageDividerLine, { backgroundColor: borderColor }]} />
        <CuspLabel width={96} height={24} p={pal} text={pageLabel} />
        <View style={[styles.pageDividerLine, { backgroundColor: borderColor }]} />
      </View>
    ) : null}
    <Pressable
      onLongPress={() => onMore(verse)}
      delayLongPress={350}
      style={[styles.verseCard, { backgroundColor: cardColor, borderColor }, isCurrent && styles.verseCardPlaying]}
    >
      {/* Thin inner gold line, like the frame of a Mushaf page */}
      <View pointerEvents="none" style={[styles.verseInnerLine, { borderColor }]} />
      <View style={styles.verseTop}>
        <AyahMedallion n={verse.number} p={pal} />
        <View style={styles.verseActions}>
          {/* ▶ Listen to this ayah */}
          <TouchableOpacity onPress={() => onPlay(verse.number)} hitSlop={8} accessibilityLabel={playLabel}>
            {isCurrent && isLoading ? (
              <ActivityIndicator size="small" color={gold} />
            ) : (
              <Ionicons name={isCurrent && isPlaying ? "pause-circle" : "play-circle-outline"} size={22} color={gold} />
            )}
          </TouchableOpacity>
          {/* Tafsir: short explanation of this verse */}
          <TouchableOpacity onPress={() => onTafsir(verse.number)} hitSlop={8} accessibilityLabel={tafsirLabel}>
            <Ionicons name="book-outline" size={19} color={gold} />
          </TouchableOpacity>
          {/* Copy this ayah */}
          <TouchableOpacity onPress={() => onCopy(verse)} hitSlop={8} accessibilityLabel={copyLabel}>
            <Ionicons name="copy-outline" size={18} color={gold} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onBookmark(verse)}>
            <Ionicons name={isBookmarked ? "bookmark" : "bookmark-outline"} size={18} color={gold} />
          </TouchableOpacity>
          {/* More: Ask AI, share, reciter… (same as a long-press on the card) */}
          <TouchableOpacity onPress={() => onMore(verse)} hitSlop={8} accessibilityLabel={moreLabel}>
            <Ionicons name="ellipsis-horizontal-circle-outline" size={20} color={gold} />
          </TouchableOpacity>
        </View>
      </View>
      {tajweed ? (
        // One Text with coloured pieces inside, so Arabic letters stay joined across colours.
        <Text style={arabicStyle}>
          {tajweed.map((seg, i) =>
            seg.rule ? (
              <Text key={i} style={{ color: tajweedColor(seg.rule, pal.dark) }}>{seg.text}</Text>
            ) : (
              seg.text
            ),
          )}
        </Text>
      ) : (
        <Text style={arabicStyle}>{arabicText}</Text>
      )}
      {verse.translation ? (
        <>
          <View style={styles.verseDividerRow}>
            <View style={[styles.verseDividerLine, { backgroundColor: borderColor }]} />
            <View style={[styles.verseDividerDot, { backgroundColor: gold }]} />
            <View style={[styles.verseDividerLine, { backgroundColor: borderColor }]} />
          </View>
          <Text style={[styles.verseTranslation, { color: translationColor, fontSize: translationSize, lineHeight: Math.round(translationSize * 1.65) }]}>{verse.translation}</Text>
        </>
      ) : null}
    </Pressable>
    </>
  )
})

export default function SurahScreen() {
  useKeepAwake()
  const router = useRouter()
  const { theme, isDark } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const [scrollToVerseIndex, setScrollToVerseIndex] = useState<number | null>(null)
  const listRef = useRef<FlatList>(null)
  const didScrollForSurahRef = useRef<string | null>(null)
  const { surah, name, arabicName, verses, type, resume, ayah, mode, expand, jump, page: pageParam } = useLocalSearchParams<{
    surah: string
    name: string
    arabicName: string
    verses: string
    type: string
    resume?: string
    ayah?: string
    mode?: string
    expand?: string
    jump?: string
    /** Open at this Mushaf page (from the Quran goal: next unread page) */
    page?: string
  }>()
  const shouldResume = resume === "1"
  const requestedAyah = ayah ? Number(ayah) : NaN
  const expandFromCard = expand === "1"

  const resolveInitialMode = (): QuranReadMode => {
    if (mode === "mushaf" || mode === "verses") return mode
    if (mode === "text") return "verses" // legacy param
    return getCachedQuranReadMode() ?? "verses"
  }

  const [viewMode, setViewMode] = useState<QuranReadMode>(resolveInitialMode)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const { fontSize, decrease, increase, canDecrease, canIncrease } = useMushafFontSize()
  const { translationSize, smallerTranslation, largerTranslation, canShrinkTranslation, canGrowTranslation } = useTranslationFontSize()
  const { font: mushafFont, setFontId } = useMushafFont()
  // Read (verse) mode uses the same font as the Mushaf (Madinah font → Amiri Quran, see verseModeFont)
  // and the same text size setting.
  const verseFont = verseModeFont(mushafFont)
  // Reader colours (Classic / Sepia / Night / Auto): shared by Mushaf and verse-by-verse mode.
  const reader = useMushafReader(isDark)
  const rp = reader.palette
  const verseMetrics = mushafFontMetrics(verseFont, fontSize - 2)
  // Same ink as the Mushaf page (soft navy-black, not pure black). Dark mode uses the light theme text.
  const verseTextStyle = {
    color: rp.ink,
    fontFamily: verseFont.family,
    fontSize: verseMetrics.fontSize,
    lineHeight: Math.round(verseMetrics.fontSize * Math.max(1.9, verseFont.lineHeight)),
  }
  const [visibleVerseNumber, setVisibleVerseNumber] = useState(1)
  // Tafsir sheet (verse number) and "About this surah" sheet
  // Tafsir sheet: which verse (can be another surah when opened from a Mushaf page).
  const [tafsirTarget, setTafsirTarget] = useState<{ surah: number; ayah: number; name: string } | null>(null)
  // Menu after tapping a verse number in Mushaf mode.
  const [verseMenu, setVerseMenu] = useState<{ surah: number; ayah: number; name: string } | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)

  // ─── Quran goal: count the pages read (Mushaf pages; verses know their page) ───
  const goalQueueRef = useRef<Set<number>>(new Set())
  /** The furthest ayah seen on screen in this visit: a goal's last page only counts once its last ayah was seen. */
  const goalSeenRef = useRef<{ surah: number; ayah: number } | null>(null)
  /** Goals already asked about ("finish with missing pages?") in this visit. */
  const goalAskedRef = useRef<Set<string>>(new Set())
  const goalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const queueGoalPages = useCallback((pages: number[]) => {
    for (const p of pages) if (Number.isInteger(p) && p > 0) goalQueueRef.current.add(p)
    if (goalTimerRef.current) clearTimeout(goalTimerRef.current)
    goalTimerRef.current = setTimeout(() => {
      const batch = [...goalQueueRef.current]
      goalQueueRef.current.clear()
      if (!batch.length) return
      void markPagesRead(batch, goalSeenRef.current).then(({ goals, finished, doneToday, endMissing }) => {
        if (!goals.length) return
        void scheduleQuranGoalReminders()
        if (finished.length) showGoalDone({ kind: "finished", goal: finished[0], onNewGoal: () => setGoalOpen(true) })
        else if (doneToday.length) showGoalDone({ kind: "today", goal: doneToday[0] })
        else {
          // Reached the goal's last ayah, but several pages were never counted: ask once per visit.
          const miss = endMissing.find(m => !goalAskedRef.current.has(m.goal.id))
          if (!miss) return
          goalAskedRef.current.add(miss.goal.id)
          Alert.alert(t("qgEndMissTitle", { goal: goalLabel(miss.goal, t) }), t("qgEndMissBody", { count: miss.missing }), [
            { text: t("qgEndMissLater"), style: "cancel" },
            {
              text: t("qgEndMissFinish"),
              onPress: () =>
                void markGoalReadUpTo(miss.goal.id, miss.goal.endPage).then(r => {
                  void scheduleQuranGoalReminders()
                  const done = r.finished[0] ?? r.doneToday[0]
                  if (done) showGoalDone({ kind: r.finished.length ? "finished" : "today", goal: done, onNewGoal: () => setGoalOpen(true) })
                }),
            },
          ])
        }
      })
    }, 1500)
  }, [t])

  // A page counts once it was on screen for GOAL_PAGE_SECONDS (added up), so flicking past
  // pages or jumping to the end of a surah never marks them as read. Pages that were really
  // opened on the way (at least one tick) between two counted pages count too: someone who
  // reads quickly page after page still gets every page.
  const goalVisibleRef = useRef<Set<number>>(new Set())
  const goalDwellRef = useRef<Map<number, number>>(new Map())
  const goalCountedRef = useRef<Set<number>>(new Set())
  const setGoalVisiblePages = useCallback((pages: number[]) => {
    goalVisibleRef.current = new Set(pages.filter(p => Number.isInteger(p) && p > 0))
  }, [])
  // Reached a further ayah: pages already counted on screen are sent again, so a goal whose
  // last ayah was just reached can finish (the library ignores pages already counted).
  const noteVerseSeen = useCallback(
    (surahNo: number, ayahNo: number) => {
      const prev = goalSeenRef.current
      if (prev && verseOrder(prev.surah, prev.ayah) >= verseOrder(surahNo, ayahNo)) return
      goalSeenRef.current = { surah: surahNo, ayah: ayahNo }
      const again = [...goalVisibleRef.current].filter(p => goalCountedRef.current.has(p))
      if (again.length) queueGoalPages(again)
    },
    [queueGoalPages],
  )
  useEffect(() => {
    const TICK = 1000
    const needed = (page: number) =>
      isSurahEndPage(page) ? GOAL_LAST_PAGE_SECONDS * 1000 : GOAL_PAGE_SECONDS * 1000
    const timer = setInterval(() => {
      if (AppState.currentState !== "active") return
      const fresh: number[] = []
      for (const page of goalVisibleRef.current) {
        if (goalCountedRef.current.has(page)) continue
        const after = (goalDwellRef.current.get(page) ?? 0) + TICK
        goalDwellRef.current.set(page, after)
        if (after >= needed(page)) {
          goalCountedRef.current.add(page)
          fresh.push(page)
        }
      }
      if (!fresh.length) return
      // Fill the gaps: opened pages between the first and last counted page of this visit.
      const counted = [...goalCountedRef.current]
      const lo = Math.min(...counted)
      const hi = Math.max(...counted)
      for (const [page, ms] of goalDwellRef.current) {
        if (page > lo && page < hi && ms >= TICK && !goalCountedRef.current.has(page)) {
          goalCountedRef.current.add(page)
          fresh.push(page)
        }
      }
      queueGoalPages(fresh)
    }, TICK)
    return () => clearInterval(timer)
  }, [queueGoalPages])
  const [surahInfoOpen, setSurahInfoOpen] = useState(false)
  /** Surah shown in "About this surah" (the reader can be on another surah's page). */
  const [infoSurah, setInfoSurah] = useState<number | null>(null)
  const [headerSize, setHeaderSize] = useState({ w: 0, h: 0 })
  /** Mushaf mode: the ayah being read on the page (from the scroll position) */
  const [mushafSpot, setMushafSpot] = useState<{ page: number; surah: number; ayah: number } | null>(null)
  const mushafSpotRef = useRef(mushafSpot)
  mushafSpotRef.current = mushafSpot

  const initialLang = normalizeReadLanguage(i18n.language)

  // Save this surah's tafsir in the background, so it also opens with no internet later.
  useEffect(() => {
    const timer = setTimeout(() => void prefetchTafsirSurah(i18n.language, Number(surah)), 4000)
    return () => clearTimeout(timer)
  }, [surah])
  const initialSurahNum = surah ? Number(surah) : 0
  const initialCached = initialSurahNum > 0 ? peekCachedSurah(initialSurahNum, initialLang) : null
  const initialAyahVerse =
    Number.isFinite(requestedAyah) && initialCached
      ? initialCached.find(v => v.number === requestedAyah)
      : undefined

  const [currentPage, setCurrentPage] = useState(
    () => initialAyahVerse?.page || initialCached?.[0]?.page || 1,
  )
  const [mushafFocus, setMushafFocus] = useState<MushafFocus>(() => ({
    id: createMushafJumpId(),
    page: initialAyahVerse?.page || initialCached?.[0]?.page || 1,
    surah: initialSurahNum,
    ayah: Number.isFinite(requestedAyah) ? requestedAyah : 1,
  }))
  const [verseList, setVerseList] = useState<Verse[]>(() => initialCached ?? [])
  const [loading, setLoading] = useState(() => !initialCached?.length)
  const [bookmarked, setBookmarked] = useState<Set<number>>(new Set())

  // ─── Verse audio (EveryAyah) ───────────────────────────────────────────────
  const playback = useQuranPlayback()
  const { isPremium } = usePremium()
  const [reciterId, setReciterId] = useState("alafasy")
  const [reciterPickerOpen, setReciterPickerOpen] = useState(false)
  const surahNumber = Number(surah)
  const playingHere = playback.kind === "verse" && playback.surah === surahNumber

  useEffect(() => {
    loadVerseReciterId().then(id => {
      const saved = getVerseReciter(id)
      // A Premium reciter saved earlier falls back to a free one if Premium ended.
      setReciterId(!saved.free && !isPremium ? "alafasy" : saved.id)
    })
  }, [isPremium])

  const onVersePlay = (ayahNumber: number) => {
    if (playingHere && playback.ayah === ayahNumber) {
      if (playback.playing) pauseQuran()
      else resumeQuran()
      return
    }
    void playVerse({
      surah: surahNumber,
      ayah: ayahNumber,
      lastAyah: Number(verses) || ayahNumber,
      reciter: getVerseReciter(reciterId),
      continuous: false, // play only this verse, then stop
      title: String(name || ""),
    })
  }
  const saveTimer = useRef<any>(null)
  const loadRequestRef = useRef(0)
  const switchingRef = useRef(false)
  const lastAyahRef = useRef(1)
  const reviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reviewNotedRef = useRef(false)

  const disarmSurahReview = useCallback(() => {
    if (!reviewTimerRef.current) return
    clearTimeout(reviewTimerRef.current)
    reviewTimerRef.current = null
  }, [])

  const armSurahReview = useCallback(() => {
    if (reviewNotedRef.current || reviewTimerRef.current || loading) return
    reviewTimerRef.current = setTimeout(() => {
      reviewTimerRef.current = null
      reviewNotedRef.current = true
      void considerStoreReview()
    }, 2000)
  }, [loading])

  useEffect(() => {
    if (viewMode !== "mushaf" || loading) return
    const ayahCount = Number(verses)
    const last = verseList.find(verse => verse.number === ayahCount)
    if (!last || last.page !== currentPage) disarmSurahReview()
  }, [viewMode, loading, verses, verseList, currentPage, disarmSurahReview])

  useEffect(() => {
    if (viewMode === "mushaf") {
      const onPage = verseList.filter(v => v.page === currentPage)
      if (onPage.length) {
        lastAyahRef.current = onPage[0].number
        return
      }
    }
    lastAyahRef.current = visibleVerseNumber || 1
  }, [viewMode, currentPage, verseList, visibleVerseNumber])

  // Save the exact spot WHILE reading (page in Mushaf mode, verse in Verses mode),
  // so Last Read is right even if the app is closed without pressing back.
  const lastPageRef = useRef(currentPage)
  lastPageRef.current = currentPage
  const viewModeRef = useRef(viewMode)
  viewModeRef.current = viewMode
  // Last Read must name the surah actually on screen: in the Mushaf the reader can turn from
  // Al-Baqarah into Al-Imran without leaving this screen, so the page decides the surah and ayah.
  const lastReadEntry = useCallback(
    async (mode: QuranReadMode, page: number, routeSurah: number, routeName: string, routeArabic: string) => {
      if (mode === "mushaf" && page > 0) {
        const spot = mushafSpotRef.current
        const first =
          spot && spot.page === page ? { surah: spot.surah, ayah: spot.ayah } : await getFirstVerseOnPage(page).catch(() => null)
        if (first && first.surah !== routeSurah) {
          const meta = getSurahMeta(first.surah)
          return {
            surahNumber: first.surah,
            englishName: meta?.englishName ?? "",
            arabicName: meta?.arabicName ?? "",
            ayah: first.ayah,
            page,
            mode,
          }
        }
        if (first) return { surahNumber: routeSurah, englishName: routeName, arabicName: routeArabic, ayah: first.ayah, page, mode }
      }
      return {
        surahNumber: routeSurah,
        englishName: routeName,
        arabicName: routeArabic,
        ayah: lastAyahRef.current || 1,
        page: mode === "mushaf" ? page : undefined,
        mode,
      }
    },
    [],
  )

  useEffect(() => {
    if (loading || !Number(surah)) return
    const timer = setTimeout(() => {
      void lastReadEntry(viewMode, currentPage, Number(surah), String(name ?? ""), String(arabicName ?? "")).then(recordQuranLastRead)
    }, 1500)
    return () => clearTimeout(timer)
  }, [loading, surah, name, arabicName, viewMode, currentPage, visibleVerseNumber, mushafSpot])

  useEffect(() => {
    const sub = AppState.addEventListener("change", next => {
      if (next !== "background" || !Number(surah)) return
      void lastReadEntry(viewModeRef.current, lastPageRef.current, Number(surah), String(name ?? ""), String(arabicName ?? "")).then(
        recordQuranLastRead,
      )
    })
    return () => sub.remove()
  }, [surah, name, arabicName])

  // Register Last Read on exit (back, tab change, or jump to another Surah) — not on enter.
  useFocusEffect(
    useCallback(() => {
      const capturedSurah = Number(surah)
      const capturedName = String(name ?? "")
      const capturedArabic = String(arabicName ?? "")
      return () => {
        if (!capturedSurah) return
        void lastReadEntry(viewModeRef.current, lastPageRef.current, capturedSurah, capturedName, capturedArabic).then(
          recordQuranLastRead,
        )
        const ayah = lastAyahRef.current || 1
        if (capturedSurah === AL_KAHF_SURAH_NUMBER) {
          void saveKahfWeeklyProgress({
            verseNumber: ayah,
            completed: ayah >= KAHF_AYAH_COUNT,
          }).then(() => scheduleAlKahfReminder().catch(() => {}))
        }
        if (capturedSurah === AL_MULK_SURAH_NUMBER) {
          void scheduleAlMulkReminder().catch(() => {})
        }
      }
    }, [surah, name, arabicName]),
  )

  // Keep view mode from jump / navigation params
  useEffect(() => {
    if (mode === "mushaf" || mode === "verses") setViewMode(mode)
    else if (mode === "text") setViewMode("verses")
  }, [mode, surah])

  const [fontsLoaded] = useFonts(MUSHAF_FONT_ASSETS)

  useFocusEffect(
    useCallback(() => {
      let active = true
      getQuranReadMode().then(storedMode => {
        // Don't override an explicit navigation param mid-session
        if (!active || !storedMode) return
        if (!mode) setViewMode(storedMode)
      })
      return () => {
        active = false
      }
    }, [mode]),
  )

  const persistViewMode = async (next: QuranReadMode) => {
    setViewMode(next)
    await setQuranReadMode(next)
  }

  const focusMushaf = (page: number, ayahNumber: number) => {
    setMushafFocus({
      id: createMushafJumpId(),
      page,
      surah: Number(surah),
      ayah: ayahNumber,
    })
  }

  const appliedJump = useRef(typeof jump === "string" ? jump : undefined)
  useEffect(() => {
    const jumpId = Array.isArray(jump) ? jump[0] : jump
    if (!jumpId || appliedJump.current === jumpId) return
    const ayahNum = Number.isFinite(requestedAyah) && requestedAyah >= 1 ? requestedAyah : 1
    const cached = peekCachedSurah(Number(surah), normalizeReadLanguage(i18n.language))
    const page = cached?.find(verse => verse.number === ayahNum)?.page || cached?.[0]?.page
    if (!page) return
    appliedJump.current = jumpId
    focusMushaf(page, ayahNum)
  }, [jump, surah, requestedAyah])

  /** Mushaf → Verse: land on the first ayah of the current page (may change surah). */
  const switchToVerses = async () => {
    if (switchingRef.current) return
    switchingRef.current = true
    try {
      // The ayah being read on this page (e.g. Az-Zumar half way down), else the page's first ayah.
      const spot = mushafSpotRef.current
      const first = spot && spot.page === currentPage ? { surah: spot.surah, ayah: spot.ayah } : await getFirstVerseOnPage(currentPage)
      await persistViewMode("verses")

      if (!first) {
        didScrollForSurahRef.current = null
        setScrollToVerseIndex(0)
        return
      }

      if (first.surah === Number(surah)) {
        const idx = verseList.findIndex(v => v.number === first.ayah)
        didScrollForSurahRef.current = null
        setScrollToVerseIndex(idx >= 0 ? idx : 0)
        setVisibleVerseNumber(first.ayah)
        return
      }

      const meta = getSurahMeta(first.surah)
      if (!meta) return
      router.replace({
        pathname: "/quran/[surah]",
        params: {
          surah: String(meta.number),
          name: meta.englishName,
          arabicName: meta.arabicName,
          verses: String(meta.ayahCount),
          type: meta.revelationType,
          resume: "0",
          ayah: String(first.ayah),
          mode: "verses",
        },
      })
    } finally {
      switchingRef.current = false
    }
  }

  /** Verse → Mushaf: open the page containing the verse currently on screen. */
  const switchToMushaf = async () => {
    if (switchingRef.current) return
    switchingRef.current = true
    try {
      const ayahNum =
        visibleVerseNumber ||
        (scrollToVerseIndex != null ? verseList[scrollToVerseIndex]?.number : undefined) ||
        verseList[0]?.number ||
        1
      const page =
        verseList.find(v => v.number === ayahNum)?.page ||
        verseList[0]?.page ||
        currentPage ||
        1
      setCurrentPage(page)
      focusMushaf(page, ayahNum)
      await persistViewMode("mushaf")
    } finally {
      switchingRef.current = false
    }
  }

  const resolveScrollTarget = async (loaded: Verse[]): Promise<number> => {
    // Explicit jump / deep-link to a specific ayah
    if (Number.isFinite(requestedAyah) && requestedAyah >= 1) {
      const idx = loaded.findIndex(v => v.number === requestedAyah)
      if (idx >= 0) return idx
    }

    // Surah list → always open at the first ayah of that surah
    if (!shouldResume) return 0

    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return 0

      const { data: progress } = await supabase
        .from("quran_progress")
        .select("verse_number")
        .eq("user_id", session.user.id)
        .eq("surah_number", Number(surah))
        .maybeSingle()

      if (progress?.verse_number) {
        const idx = loaded.findIndex(v => v.number === progress.verse_number)
        if (idx >= 0) return idx
      }
    } catch {
      // fall through to ayah 1
    }
    return 0
  }

  const handleJump = (target: QuranJumpTarget) => {
    const sameSurah = Number(surah) === target.surah.number

    if (sameSurah) {
      setCurrentPage(target.page)
      focusMushaf(target.page, target.ayah)
      const idx = verseList.findIndex(v => v.number === target.ayah)
      didScrollForSurahRef.current = null
      setScrollToVerseIndex(idx >= 0 ? idx : 0)
      return
    }

    router.replace({
      pathname: "/quran/[surah]",
      params: {
        surah: String(target.surah.number),
        name: target.surah.englishName,
        arabicName: target.surah.arabicName,
        verses: String(target.surah.ayahCount),
        type: target.surah.revelationType,
        resume: "0",
        ayah: String(target.ayah),
        mode: viewMode === "mushaf" ? "mushaf" : "verses",
        jump: String(createMushafJumpId()),
      },
    })
  }

  const fetchBookmarks = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const { data } = await supabase
        .from("quran_bookmarks")
        .select("verse_number")
        .eq("user_id", session.user.id)
        .eq("surah_number", Number(surah))
      if (data) setBookmarked(new Set(data.map((b: any) => b.verse_number)))
    } catch (e) {
      console.log("Bookmark fetch error:", e)
    }
  }

  const applyLoadedVerses = async (loaded: Verse[], requestId: number) => {
    setVerseList(loaded)
    // Add the Mushaf (KFGQPC) text in the background if this surah doesn't have it yet.
    if (loaded.length && !loaded.every(v => v.qpc)) {
      void ensureQpcText(Number(surah), normalizeReadLanguage(i18n.language), loaded).then(withQpc => {
        if (loadRequestRef.current === requestId && withQpc !== loaded) setVerseList(withQpc)
      })
    }
    setLoading(false)
    void fetchBookmarks()

    let target = await resolveScrollTarget(loaded)
    // Opened from a Quran goal: start at the first verse of that page.
    const wantPage = Number(pageParam)
    // An exact ayah (the spot saved by the goal) wins over the page.
    if (Number.isFinite(wantPage) && wantPage > 0 && !(Number.isFinite(requestedAyah) && requestedAyah >= 1)) {
      const idx = loaded.findIndex(v => v.page >= wantPage)
      if (idx >= 0) target = idx
    }
    if (loadRequestRef.current !== requestId) return
    const page = loaded[target]?.page || loaded[0]?.page || 1
    setCurrentPage(page)
    setScrollToVerseIndex(target)
    focusMushaf(page, loaded[target]?.number || 1)
  }

  useEffect(() => {
    if (!surah) return

    const requestId = ++loadRequestRef.current
    const surahNum = Number(surah)
    const lang = normalizeReadLanguage(i18n.language)
    didScrollForSurahRef.current = null
    setScrollToVerseIndex(null)

    const load = async () => {
      const instant = peekCachedSurah(surahNum, lang)
      if (instant?.length) {
        if (loadRequestRef.current !== requestId) return
        await applyLoadedVerses(instant, requestId)
        if (!hasTranslation(instant, lang)) {
          void fetchAndCacheSurah(surahNum, lang).then(fresh => {
            if (loadRequestRef.current !== requestId || !fresh?.length) return
            if (normalizeReadLanguage(i18n.language) === lang && hasTranslation(fresh, lang)) setVerseList(fresh)
          })
        }
        return
      }

      // Prefer disk cache (any language) so read mode works offline after download.
      const cached = await readSurahOfflineFirst(surahNum, lang)
      if (loadRequestRef.current !== requestId) return

      if (cached?.length) {
        await applyLoadedVerses(cached, requestId)
        // Soft-refresh preferred language in background (don't re-trigger scroll)
        void fetchAndCacheSurah(surahNum, lang).then(fresh => {
          if (loadRequestRef.current !== requestId || !fresh?.length) return
          if (normalizeReadLanguage(i18n.language) === lang) {
            setVerseList(fresh)
          }
        })
        return
      }

      // Only show loading spinner when we truly have nothing offline.
      setVerseList([])
      setLoading(true)

      try {
        const combined = await fetchAndCacheSurah(surahNum, lang)
        if (loadRequestRef.current !== requestId) return

        if (combined?.length) {
          await applyLoadedVerses(combined, requestId)
        } else {
          setLoading(false)
        }
      } catch (e) {
        console.log("Quran API error:", e)
        if (loadRequestRef.current === requestId) {
          setLoading(false)
        }
      }
    }

    load()
  }, [surah, i18n.language, shouldResume, requestedAyah])

  // Jump to the selected surah's ayah once verses are ready (index 0 = first ayah)
  useEffect(() => {
    if (loading || scrollToVerseIndex === null || verseList.length === 0) return
    if (viewMode !== "verses") return

    const surahKey = `${surah}:${scrollToVerseIndex}`
    if (didScrollForSurahRef.current === surahKey) return

    const index = Math.min(Math.max(scrollToVerseIndex, 0), verseList.length - 1)

    const timer = setTimeout(() => {
      if (index <= 0) {
        listRef.current?.scrollToOffset({ offset: 0, animated: false })
      } else {
        listRef.current?.scrollToIndex({
          index,
          animated: false,
          viewPosition: 0,
        })
      }
      didScrollForSurahRef.current = surahKey
      const verseNum = verseList[index]?.number
      if (verseNum) setVisibleVerseNumber(verseNum)
    }, 50)

    return () => clearTimeout(timer)
  }, [loading, scrollToVerseIndex, verseList.length, surah, viewMode])


  // ─── FETCH WITH RETRY ──────────────────────────────────────────────────────

const fetchWithRetry = async (url: string, retries = 3): Promise<Response> => {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
    } catch (e) {
      if (i === retries - 1) throw e
      await new Promise(r => setTimeout(r, 1000 * (i + 1)))
    }
  }
  throw new Error("HTTP Error")
}

  // ─── TOGGLE BOOKMARK ───────────────────────────────────────────────────────

  const toggleBookmark = async (verse: Verse) => {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      console.log("No session, user not logged in")
      return
    }

    if (bookmarked.has(verse.number)) {
      const { error } = await supabase.from("quran_bookmarks").delete()
        .eq("user_id", session.user.id)
        .eq("surah_number", Number(surah))
        .eq("verse_number", verse.number)
      console.log("Delete error:", error)
      setBookmarked(prev => { const next = new Set(prev); next.delete(verse.number); return next })
    } else {
      const { error } = await supabase.from("quran_bookmarks").insert({
        user_id: session.user.id,
        surah_number: Number(surah),
        surah_name: name,
        surah_arabic: arabicName,
        verse_number: verse.number,
        verse_text: verse.text,
        verse_translation: verse.translation,
      })
      console.log("Insert error:", error)
      if (!error) {
        setBookmarked(prev => new Set([...prev, verse.number]))
      }
    }
  } catch (e) {
    console.log("Bookmark toggle error:", e)
  }
}

  // ─── SAVE PROGRESS ─────────────────────────────────────────────────────────

  const saveProgress = (verseNumber: number) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return
        await supabase.from("quran_progress").upsert({
          user_id: session.user.id,
          surah_number: Number(surah),
          surah_name: name,
          surah_arabic: arabicName,
          verse_number: verseNumber,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id,surah_number" })
      } catch (e) {
        console.log("Progress save error:", e)
      }
    }, 2000)
  }

  // Follow the recitation: keep the ayah being read on screen.
  useEffect(() => {
    if (!playingHere || viewMode !== "verses" || !playback.ayah) return
    const index = verseList.findIndex(v => v.number === playback.ayah)
    if (index < 0) return
    listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.25 })
  }, [playingHere, playback.ayah, viewMode, verseList])

  // ─── RENDER VERSE ──────────────────────────────────────────────────────────

  // Stable handlers for the verse cards (they always call the latest version).
  const versePlayRef = useRef(onVersePlay)
  const bookmarkRef = useRef(toggleBookmark)
  useEffect(() => {
    versePlayRef.current = onVersePlay
    bookmarkRef.current = toggleBookmark
  })
  const handleVersePlay = useCallback((ayah: number) => versePlayRef.current(ayah), [])
  const handleBookmark = useCallback((verse: Verse) => {
    void bookmarkRef.current(verse)
  }, [])

  const verseArabicStyle = useMemo(
    () => [styles.verseArabic, { color: verseTextStyle.color }, fontsLoaded && verseTextStyle],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fontsLoaded, verseTextStyle.color, verseTextStyle.fontFamily, verseTextStyle.fontSize, verseTextStyle.lineHeight]
  )
  const playLabel = t("qaPlayVerse")
  const tafsirLabel = t("tafsirTitle")

  // Read mode with the Madinah (KFGQPC) Mushaf font: use the same text and font as the Mushaf
  // page, so letters and marks look exactly the same. Other fonts keep the normal text.
  const useQpcHere = mushafFont.textField === "text_qpc_hafs"
  const qpcMetrics = mushafFontMetrics(mushafFont, fontSize - 2)
  const qpcArabicStyle = useMemo(
    () => [
      styles.verseArabic,
      { color: verseTextStyle.color },
      fontsLoaded && {
        fontFamily: mushafFont.family,
        fontSize: qpcMetrics.fontSize,
        lineHeight: Math.round(qpcMetrics.fontSize * Math.max(1.9, mushafFont.lineHeight)),
      },
    ],
    [fontsLoaded, verseTextStyle.color, mushafFont.family, mushafFont.lineHeight, qpcMetrics.fontSize]
  )

  // Which verses are on screen (stable function: FlatList must not get a new one each render).
  const viewableRef = useRef<(items: any[]) => void>(() => {})
  useEffect(() => {
    viewableRef.current = viewableItems => {
      if (viewableItems.length === 0) return
      const first = viewableItems[0]?.item
      const last = viewableItems[viewableItems.length - 1]?.item
      if (first?.number) setVisibleVerseNumber(prev => (prev === first.number ? prev : first.number))
      if (last?.number) saveProgress(last.number)
      // Quran goal: the furthest ayah seen (the goal's last ayah must be seen to finish it).
      if (last?.number) noteVerseSeen(Number(surah), last.number)
      // Quran goal: the pages of the verses on screen start counting (see GOAL_PAGE_SECONDS).
      setGoalVisiblePages(viewableItems.map(v => Number(v.item?.page)))
      const ayahCount = Number(verses)
      if (Number.isFinite(ayahCount) && ayahCount > 0 && (last?.number ?? 0) >= ayahCount) armSurahReview()
      else disarmSurahReview()
    }
  })
  const handleViewableItems = useCallback(({ viewableItems }: { viewableItems: any[] }) => viewableRef.current(viewableItems), [])

  // Stable (VerseRow is memoized): open the tafsir of a verse of this surah.
  const openTafsirHere = useCallback(
    (ayahNumber: number) => setTafsirTarget({ surah: Number(surah), ayah: ayahNumber, name: String(name || "") }),
    [surah, name]
  )

  // Quran goal in Mushaf mode: the page on screen counts after GOAL_PAGE_SECONDS.
  useEffect(() => {
    if (viewMode !== "mushaf" || !currentPage) return
    setGoalVisiblePages([currentPage])
    return () => setGoalVisiblePages([])
  }, [viewMode, currentPage, setGoalVisiblePages])

  // Quran goal: remember exactly where the user is (page, and the ayah in Read mode), so
  // "Continue" opens here next time. Saved after 3 seconds on the same spot.
  // The latest spot is also saved straight away when leaving the reader or closing the app,
  // so a quick last page is never lost.
  const goalSpotRef = useRef<{ page: number; surah: number; ayah?: number } | null>(null)
  // Right after opening, the list is still scrolling to the saved verse: don't save ayah 1 by mistake.
  const spotReadyAtRef = useRef(0)
  useEffect(() => {
    if (!loading) spotReadyAtRef.current = Date.now() + 2500
  }, [loading, surah])
  useEffect(() => {
    if (loading) return
    const verse = viewMode === "verses" ? verseList.find(v => v.number === visibleVerseNumber) : undefined
    const page = viewMode === "verses" ? verse?.page : currentPage
    if (!page) return
    const onPage = mushafSpot && mushafSpot.page === page ? mushafSpot : null
    const spot =
      viewMode === "verses"
        ? { page, surah: surahNumber, ayah: visibleVerseNumber }
        : onPage
          ? { page, surah: onPage.surah, ayah: onPage.ayah }
          : { page, surah: surahForPage(page) }
    if (Date.now() >= spotReadyAtRef.current) goalSpotRef.current = spot
    const wait = Math.max(1500, spotReadyAtRef.current - Date.now() + 200)
    const timer = setTimeout(() => {
      goalSpotRef.current = spot
      void recordGoalSpot(spot)
    }, wait)
    return () => clearTimeout(timer)
  }, [loading, viewMode, currentPage, visibleVerseNumber, verseList, surahNumber, mushafSpot])
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener("change", next => {
        if (next !== "active" && goalSpotRef.current) void recordGoalSpot(goalSpotRef.current)
      })
      return () => {
        sub.remove()
        if (goalSpotRef.current) void recordGoalSpot(goalSpotRef.current)
      }
    }, []),
  )

  // ─── Tajweed colours (Read mode, Aa → Tajweed) ───
  const tajweedOn = reader.prefs.tajweed && viewMode === "verses"
  const tajweed = useTajweedSurah(surahNumber, tajweedOn)
  const tajweedParsed = useMemo(() => {
    if (!tajweedOn || !tajweed.data) return null
    const map = new Map<number, TajweedSegment[]>()
    for (const [k, html] of Object.entries(tajweed.data)) map.set(Number(k), parseTajweed(html))
    return map
  }, [tajweedOn, tajweed.data])

  // ─── Ayah menu (Read mode: long-press or "…"; Mushaf mode: tap the verse number) ───
  const openVerseMenu = useCallback(
    (verse: Verse) => setVerseMenu({ surah: surahNumber, ayah: verse.number, name: String(name || "") }),
    [surahNumber, name],
  )
  const [ayahAI, setAyahAI] = useState<AyahForAI | null>(null)
  /** Arabic + translation of any ayah (another surah's too, when tapped on a shared Mushaf page). */
  const ayahText = useCallback(
    async (v: { surah: number; ayah: number }) => {
      const here = v.surah === surahNumber ? verseList.find(x => x.number === v.ayah) : undefined
      if (here) return { arabic: here.text, translation: here.translation }
      const other = await readSurahOfflineFirst(v.surah, normalizeReadLanguage(i18n.language)).catch(() => null)
      const found = other?.find(x => x.number === v.ayah)
      return found ? { arabic: found.text, translation: found.translation } : null
    },
    [surahNumber, verseList],
  )
  const ayahRef = (v: { surah: number; ayah: number; name: string }) =>
    `${v.name || getSurahMeta(v.surah)?.englishName || ""} ${v.surah}:${v.ayah}`.trim()

  const renderVerse = ({ item, index }: { item: Verse; index: number }) => {
    const isCurrent = playingHere && playback.ayah === item.number
    // "Page N" divider when this ayah starts a new Mushaf page (not above the very first ayah).
    const prev = index > 0 ? verseList[index - 1] : null
    const newPage = prev && item.page && prev.page && item.page !== prev.page ? item.page : null
    return (
      <VerseRow
        verse={item}
        isCurrent={isCurrent}
        isLoading={isCurrent && playback.loading}
        isPlaying={isCurrent && playback.playing}
        isBookmarked={bookmarked.has(item.number)}
        arabicStyle={tajweedParsed?.has(item.number) ? verseArabicStyle : useQpcHere && item.qpc ? qpcArabicStyle : verseArabicStyle}
        arabicText={useQpcHere && item.qpc ? item.qpc : item.text}
        tajweed={tajweedParsed?.get(item.number) ?? null}
        onMore={openVerseMenu}
        moreLabel={t("ayahMore")}
        cardColor={rp.labBg}
        borderColor={`${rp.gold}66`}
        gold={rp.gold}
        translationColor={rp.dark ? "rgba(243,237,223,0.78)" : "#4A4A4A"}
        pal={rp}
        translationSize={translationSize}
        playLabel={playLabel}
        onPlay={handleVersePlay}
        onBookmark={handleBookmark}
        onTafsir={openTafsirHere}
        tafsirLabel={tafsirLabel}
        onCopy={handleCopyVerse}
        copyLabel={t("copyAyah", { defaultValue: "Copy ayah" })}
        newPage={newPage}
        pageLabel={toArabicIndic(newPage ?? 0)}
      />
    )
  }

  // Copy: Arabic text, translation, and "Al-Baqara 2:5" (with UmrahConnect at the end).
  const handleCopyVerse = useCallback(
    async (verse: Verse) => {
      const ref = `${getSurahMeta(Number(surah))?.englishName ?? name ?? ""} ${surah}:${verse.number}`
      const text = [verse.text, verse.translation, `(${ref}) · UmrahConnect`].filter(Boolean).join("\n\n")
      await Clipboard.setStringAsync(text)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      Alert.alert(t("copyAyahDone", { defaultValue: "Ayah copied" }))
    },
    [surah, name, t]
  )

  // ─── RENDER ────────────────────────────────────────────────────────────────

  const selectReadMode = (next: QuranReadMode) => {
    if (next === viewMode) return
    setSettingsOpen(false)
    if (next === "verses") void switchToVerses()
    else void switchToMushaf()
  }

  return (
  <GestureHandlerRootView style={styles.screen}>
  <Reanimated.View
    style={[styles.screen, { backgroundColor: viewMode === "mushaf" ? theme.background : rp.page }]}
    entering={expandFromCard ? ZoomIn.duration(380) : FadeIn.duration(160)}
  >
    <Stack.Screen
      options={
        expandFromCard
          ? { animation: "fade", animationDuration: 280 }
          : { animation: "slide_from_right" }
      }
    />
    <StatusBar style="light" />

    {viewMode === "mushaf" ? (
      <MushafView
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        insets={insets}
        router={router}
        fontsLoaded={fontsLoaded}
        targetSurah={Number(surah) || undefined}
        targetAyah={Number.isFinite(requestedAyah) ? requestedAyah : scrollToVerseIndex != null ? verseList[scrollToVerseIndex]?.number : 1}
        mushafFocus={mushafFocus}
        onJump={handleJump}
        onOpenSettings={() => setSettingsOpen(true)}
        fontSize={fontSize}
        mushafFont={mushafFont}
        surahEndKey={Number(verses) > 0 ? `${surah}:${verses}` : undefined}
        onSurahEndReady={armSurahReview}
        onOpenGoal={() => setGoalOpen(true)}
        design={reader.prefs.design}
        pal={reader.palette}
        turnMode={reader.prefs.turn}
        tajweed={reader.prefs.tajweed}
        onSpot={(page, s2, a2, seen) => {
          setMushafSpot(prev => (prev && prev.page === page && prev.surah === s2 && prev.ayah === a2 ? prev : { page, surah: s2, ayah: a2 }))
          if (seen) noteVerseSeen(seen.surah, seen.ayah)
        }}
        audio={
          playback.kind === "verse" && playback.ayah
            ? {
                playing: playback.playing,
                title: `${getSurahMeta(playback.surah ?? surahNumber)?.arabicName ?? ""} · ${toArabicIndic(playback.ayah)}`,
                subtitle: playback.error ? t("qaError") : playback.reciterName ?? "",
              }
            : null
        }
        onToggleAudio={() => (playback.playing ? pauseQuran() : resumeQuran())}
        onStopAudio={() => void stopQuranAudio()}
        onOpenInfo={s2 => {
          setInfoSurah(s2)
          setSurahInfoOpen(true)
        }}
        onListen={async page => {
          // Listen: play from the first ayah on this page to the end of its surah (tap again to pause).
          if (playback.playing) {
            pauseQuran()
            return
          }
          const first = await getFirstVerseOnPage(page)
          if (!first) return
          void playVerse({
            surah: first.surah,
            ayah: first.ayah,
            lastAyah: ayahCountForSurah(first.surah) || first.ayah,
            reciter: getVerseReciter(reciterId),
            continuous: true,
            title: getSurahMeta(first.surah)?.arabicName ?? "",
          })
        }}
        onVersePress={(s2, a2, n2) => {
          // The ayah the reader tapped is where they are: use it for verse mode, Last Read and goals.
          setMushafSpot({ page: currentPage, surah: s2, ayah: a2 })
          setVerseMenu({ surah: s2, ayah: a2, name: n2 || (s2 === surahNumber ? String(name || "") : "") })
        }}
      />
    ) : (
      <>
        <View
          style={[styles.header, { paddingTop: insets.top, backgroundColor: rp.band, paddingBottom: 30 }]}
          onLayout={e => {
            const { width: w, height: h } = e.nativeEvent.layout
            setHeaderSize(prev => (Math.abs(prev.w - w) < 1 && Math.abs(prev.h - h) < 1 ? prev : { w, h }))
          }}
        >
          <OrnateBandBackground width={headerSize.w} height={headerSize.h} p={rp} idKey={`v${surah}`} />
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
              <Text style={styles.backText}>{t("quran")}</Text>
            </TouchableOpacity>
            <View style={styles.headerTopActions}>
              <TouchableOpacity
                onPress={() => setSurahInfoOpen(true)}
                style={styles.jumpBtn}
                accessibilityLabel={t("surahInfoTitle")}
              >
                <Ionicons name="information-circle-outline" size={19} color="#C9A84C" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setJumpOpen(true)}
                style={[styles.jumpBtn, styles.goToBtn]}
                accessibilityLabel={t("quranGoToA11y")}
              >
                <Ionicons name="search" size={20} color="#1E3A5F" />
                <Text style={styles.goToLabel}>{t("quranGoTo")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSettingsOpen(true)}
                style={styles.jumpBtn}
                accessibilityLabel={t("mushafSettingsOpen")}
              >
                <Ionicons name="menu" size={18} color="#C9A84C" />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.headerLabelWrap}>
            <SurahNameLabel
              text={String(arabicName || "")}
              p={rp}
              fontFamily={fontsLoaded ? "ScheherazadeNew_700Bold" : undefined}
            />
          </View>
          <Text style={styles.headerEnglish}>{name}</Text>
          <Text style={styles.headerMeta}>
            {t("quranSurahMeta", {
              count: verses,
              type: revelationLabel(String(type ?? ""), t),
            })}
          </Text>
          {/* Goal and reciter: kept visible under the title (also in the ≡ menu) */}
          <View style={styles.headerChips}>
            <TouchableOpacity onPress={() => setGoalOpen(true)} style={styles.headerChip} accessibilityLabel={t("qgTitle")}>
              <Ionicons name="flag-outline" size={15} color="#C9A84C" />
              <Text style={styles.headerChipText}>{t("qgTitle")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setReciterPickerOpen(true)} style={styles.headerChip} accessibilityLabel={t("qaChooseReciter")}>
              <Ionicons name="headset-outline" size={15} color="#C9A84C" />
              <Text style={styles.headerChipText}>{t("qaChooseReciter")}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <QuranJumpPicker
          visible={jumpOpen}
          onClose={() => setJumpOpen(false)}
          onJump={handleJump}
          initialSurah={Number(surah) || 1}
          initialAyah={
            Number.isFinite(requestedAyah)
              ? requestedAyah
              : scrollToVerseIndex != null
                ? verseList[scrollToVerseIndex]?.number ?? 1
                : 1
          }
        />

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color="#C9A84C" size="large" />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              {t("quranLoadingSurah", { name })}
            </Text>
          </View>
        ) : verseList.length === 0 ? (
          <View style={styles.loadingContainer}>
            <Ionicons name="cloud-offline-outline" size={40} color={theme.textSecondary} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              {t("unableToLoadVerses")}
            </Text>
          </View>
        ) : (
          <FlatList keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
            ref={listRef}
            key={`surah-verses-${surah}`}
            data={verseList}
            keyExtractor={item => `${surah}-${item.number}`}
            renderItem={renderVerse}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.readList}
            initialNumToRender={Math.min(verseList.length, 12)}
            onScrollToIndexFailed={info => {
              listRef.current?.scrollToOffset({
                offset: Math.max(0, info.averageItemLength * info.index),
                animated: false,
              })
              setTimeout(() => {
                listRef.current?.scrollToIndex({
                  index: info.index,
                  animated: false,
                  viewPosition: 0,
                })
              }, 250)
            }}
            onViewableItemsChanged={handleViewableItems}
            viewabilityConfig={VERSE_VIEWABILITY}
            windowSize={7}
            maxToRenderPerBatch={6}
            updateCellsBatchingPeriod={60}
            removeClippedSubviews={Platform.OS === "android"}
            ListHeaderComponent={
              <>
              {/* Download this surah's audio to listen with no internet */}
              <SurahAudioDownload surah={surahNumber} variant="card" />
              {/* Download the verse-by-verse audio (play button next to each verse) */}
              <VerseAudioDownload
                surah={surahNumber}
                ayahCount={Number(verses) || getSurahMeta(surahNumber)?.ayahCount || 0}
                reciter={getVerseReciter(reciterId)}
              />
              {Number(surah) === 9 ? null : (
                <View style={[styles.bismillahCard, { backgroundColor: rp.labBg, borderColor: rp.gold }]}>
                  <View pointerEvents="none" style={[styles.verseInnerLine, { borderColor: `${rp.gold}88` }]} />
                  <Text style={[styles.bismillahText, fontsLoaded && { fontFamily: verseFont.family }, { color: rp.ink }]}>
                    بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                  </Text>
                  <Text style={[styles.bismillahTranslation, { color: rp.dark ? "rgba(243,237,223,0.7)" : "#6B6B6B" }]}>
                    {t("bismillahMeaning", { defaultValue: "In the name of Allah, the Most Gracious, the Most Merciful" })}
                  </Text>
                </View>
              )}
              </>
            }
            ListFooterComponent={
              <View style={styles.footer}>
                <View style={styles.footerLine} />
                <Text style={[styles.footerText, { color: rp.meta }]}>{t("quranEndOfSurah", { name })}</Text>
                <View style={styles.footerLine} />
              </View>
            }
          />
        )}
      </>
    )}

    {/* ─── Mini player while an ayah of this surah is playing (Mushaf mode: in the menu) ─── */}
    {playingHere && viewMode !== "mushaf" ? (
      <View style={[styles.playerBar, { bottom: insets.bottom + 12 }]}>
        <Ionicons name="headset" size={18} color="#C9A84C" />
        <View style={{ flex: 1 }}>
          <Text style={styles.playerTitle} numberOfLines={1}>
            {t("qaNowAyah", { surah: name, ayah: playback.ayah ?? "" })}
          </Text>
          <Text style={styles.playerSub} numberOfLines={1}>
            {playback.error ? t("qaError") : playback.reciterName}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setReciterPickerOpen(true)} hitSlop={8}>
          <Ionicons name="people-outline" size={20} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => (playback.playing ? pauseQuran() : resumeQuran())} hitSlop={8}>
          <Ionicons name={playback.playing ? "pause" : "play"} size={22} color="#C9A84C" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => void stopQuranAudio()} hitSlop={8}>
          <Ionicons name="close" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    ) : null}
  </Reanimated.View>
  <TafsirSheet
    visible={tafsirTarget !== null}
    surah={tafsirTarget?.surah ?? surahNumber}
    ayah={tafsirTarget?.ayah ?? 1}
    surahName={tafsirTarget?.name ?? String(name || "")}
    onClose={() => setTafsirTarget(null)}
  />
  <QuranGoalSheet
    visible={goalOpen}
    onClose={() => setGoalOpen(false)}
    surah={viewMode === "mushaf" ? surahForPage(currentPage) : surahNumber}
    page={
      viewMode === "verses"
        ? verseList.find(v => v.number === visibleVerseNumber)?.page ?? currentPage
        : currentPage
    }
    ayah={viewMode === "verses" ? visibleVerseNumber : undefined}
  />
  <MushafVerseMenu
    target={verseMenu}
    onClose={() => setVerseMenu(null)}
    isPlayingThis={Boolean(
      verseMenu && playback.kind === "verse" && playback.surah === verseMenu.surah && playback.ayah === verseMenu.ayah && playback.playing
    )}
    isBookmarked={Boolean(verseMenu && verseMenu.surah === surahNumber && bookmarked.has(verseMenu.ayah))}
    canBookmark={Boolean(verseMenu && verseMenu.surah === surahNumber)}
    onPlay={() => {
      const v = verseMenu
      if (!v) return
      setVerseMenu(null)
      if (playback.kind === "verse" && playback.surah === v.surah && playback.ayah === v.ayah) {
        if (playback.playing) pauseQuran()
        else resumeQuran()
        return
      }
      void playVerse({
        surah: v.surah,
        ayah: v.ayah,
        lastAyah: v.surah === surahNumber ? Number(verses) || v.ayah : v.ayah,
        reciter: getVerseReciter(reciterId),
        continuous: false,
        title: v.name || String(name || ""),
      })
    }}
    onTafsir={() => {
      const v = verseMenu
      setVerseMenu(null)
      if (v) setTimeout(() => setTafsirTarget(v), 250)
    }}
    onBookmark={() => {
      const v = verseMenu
      setVerseMenu(null)
      const verse = v ? verseList.find(item => item.number === v.ayah) : undefined
      if (verse) void toggleBookmark(verse)
    }}
    onReciter={() => {
      setVerseMenu(null)
      setTimeout(() => setReciterPickerOpen(true), 250)
    }}
    onAskAI={() => {
      const v = verseMenu
      setVerseMenu(null)
      if (!v) return
      void ayahText(v).then(txt => {
        if (!txt) {
          Alert.alert(t("networkError"))
          return
        }
        setTimeout(() => setAyahAI({ ...v, name: v.name || getSurahMeta(v.surah)?.englishName || "", ...txt }), 250)
      })
    }}
    onCopy={() => {
      const v = verseMenu
      setVerseMenu(null)
      if (!v) return
      void ayahText(v).then(async txt => {
        if (!txt) return
        await Clipboard.setStringAsync([txt.arabic, txt.translation, `(${ayahRef(v)}) · UmrahConnect`].filter(Boolean).join("\n\n"))
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        Alert.alert(t("copyAyahDone", { defaultValue: "Ayah copied" }))
      })
    }}
    onShare={() => {
      const v = verseMenu
      setVerseMenu(null)
      if (!v) return
      void ayahText(v).then(txt => {
        if (!txt) return
        const message = [txt.arabic, txt.translation, `(${ayahRef(v)})`, t("ayahShareFooter")].filter(Boolean).join("\n\n")
        setTimeout(() => void Share.share({ message }).catch(() => {}), 300)
      })
    }}
  />
  <AyahAISheet target={ayahAI} onClose={() => setAyahAI(null)} />
  <SurahInfoSheet
    visible={surahInfoOpen}
    surah={infoSurah ?? surahNumber}
    onClose={() => {
      setSurahInfoOpen(false)
      setInfoSurah(null)
    }}
  />
  <VerseReciterPicker
    visible={reciterPickerOpen}
    selectedId={reciterId}
    onClose={() => setReciterPickerOpen(false)}
    onSelect={reciter => {
      setReciterId(reciter.id)
      void saveVerseReciterId(reciter.id)
      setReciterPickerOpen(false)
      // Switch voice straight away if something is playing.
      if (playingHere && playback.ayah) {
        void playVerse({
          surah: surahNumber,
          ayah: playback.ayah,
          lastAyah: Number(verses) || playback.ayah,
          reciter,
          continuous: false,
          title: String(name || ""),
        })
      }
    }}
  />
  <MushafSettingsDrawer visible={settingsOpen} onClose={closeSettings}>
    <MushafThemeSection theme={reader.prefs.theme} onSelect={reader.setTheme} />
    <TajweedSection
      on={reader.prefs.tajweed}
      status={viewMode === "verses" ? tajweed.status : "ready"}
      onToggle={() => reader.setTajweed(!reader.prefs.tajweed)}
    />
    {viewMode === "mushaf" ? (
      <>
        <MushafPageDesignSection design={reader.prefs.design} onSelect={reader.setDesign} />
        <MushafPageTurnSection turn={reader.prefs.turn} onSelect={reader.setTurn} />
      </>
    ) : null}
    <MushafQuickActions
      items={[
        { icon: "flag-outline", label: t("qgTitle"), onPress: () => { closeSettings(); setTimeout(() => setGoalOpen(true), 250) } },
        { icon: "headset-outline", label: t("qaChooseReciter"), onPress: () => { closeSettings(); setTimeout(() => setReciterPickerOpen(true), 250) } },
        { icon: "information-circle-outline", label: t("surahInfoTitle"), onPress: () => { closeSettings(); setTimeout(() => setSurahInfoOpen(true), 250) } },
      ]}
    />
    <MushafReadModeSection mode={viewMode} onSelect={selectReadMode} />
    <MushafTextSizeSection
      fontSize={fontSize}
      onDecrease={decrease}
      onIncrease={increase}
      canDecrease={canDecrease}
      canIncrease={canIncrease}
    />
    {viewMode === "verses" ? (
      <TranslationSizeSection
        fontSize={translationSize}
        onDecrease={smallerTranslation}
        onIncrease={largerTranslation}
        canDecrease={canShrinkTranslation}
        canIncrease={canGrowTranslation}
      />
    ) : null}
    <MushafFontSection selectedId={mushafFont.id} onSelect={setFontId} fontsLoaded={fontsLoaded} />
  </MushafSettingsDrawer>
  </GestureHandlerRootView>
)
}

// ─── STYLES ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { backgroundColor: "#1E3A5F", padding: 20, paddingBottom: 16 },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerTopActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  jumpBtn: {
    minHeight: 36,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "rgba(201,168,76,0.15)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  goToBtn: { backgroundColor: "#C9A84C", minHeight: 40, paddingHorizontal: 14, borderRadius: 14 },
  goToLabel: { color: "#1E3A5F", fontSize: 14, fontWeight: "800" },
  headerChips: { flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 14 },
  headerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(201,168,76,0.45)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  headerChipText: { color: "#E8D5A3", fontSize: 12.5, fontWeight: "700" },
  jumpBtnLabel: {
    color: "#C9A84C",
    fontSize: 12,
    fontWeight: "700",
  },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: "rgba(255,255,255,0.6)", fontSize: 14 },
  headerArabic: { fontSize: 32, color: "#C9A84C", textAlign: "center", marginBottom: 4 },
  headerEnglish: { fontSize: 18, fontWeight: "bold", color: "#fff", textAlign: "center", marginBottom: 4 },
  headerMeta: { fontSize: 12, color: "rgba(255,255,255,0.75)", textAlign: "center" },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  loadingText: { fontSize: 14 },
  readList: { padding: 16, paddingBottom: 100, gap: 12 },
  bismillahCard: { borderRadius: 16, padding: 20, alignItems: "center", borderWidth: 1.2, marginBottom: 4 },
  verseInnerLine: { position: "absolute", top: 4, left: 4, right: 4, bottom: 4, borderWidth: 0.6, borderRadius: 12 },
  verseDividerRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  verseDividerLine: { flex: 1, height: 1 },
  verseDividerDot: { width: 6, height: 6, transform: [{ rotate: "45deg" }] },
  headerLabelWrap: { alignItems: "center", marginBottom: 6 },
  bismillahText: { fontSize: 26, textAlign: "center", marginBottom: 8 },
  bismillahTranslation: { fontSize: 14, textAlign: "center", lineHeight: 21 },
  verseCard: { borderRadius: 16, padding: 18, borderWidth: 1 },
  verseCardPlaying: { borderColor: "#C9A84C", borderWidth: 1.5, backgroundColor: "rgba(201,168,76,0.08)" },
  verseActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  playerBar: { position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#1E3A5F", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  playerTitle: { color: "#fff", fontSize: 13, fontWeight: "700" },
  playerSub: { color: "#E8D5A3", fontSize: 11, marginTop: 1 },
  verseTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  verseBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#F5EDD6", borderWidth: 1, borderColor: "#8B6914", alignItems: "center", justifyContent: "center" },
  verseBadgeText: { color: "#1A1A1A", fontSize: 12, fontWeight: "700" },
  verseArabic: { fontSize: 26, textAlign: "justify", writingDirection: "rtl", lineHeight: 50, marginBottom: 14, fontWeight: "400" } as any,
  verseDivider: { height: 0.5, backgroundColor: "rgba(201,168,76,0.3)", marginBottom: 12 },
  verseTranslation: { fontSize: 18, lineHeight: 30 },
  pageDivider: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, marginBottom: 14, paddingHorizontal: 4 },
  pageDividerLine: { flex: 1, height: 1 },
  pageDividerText: { fontSize: 12, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
  footer: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, paddingBottom: 40 },
  footerLine: { flex: 1, height: 0.5, backgroundColor: "#C9A84C" },
  footerText: { fontSize: 12, fontWeight: "600" },

  verseEndBadge: {
    width: 28,
    height: 28,
    borderRadius: 16,
    borderWidth: 1.25,
    borderColor: "#8B6914",
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 2,
    backgroundColor: "#F5EDD6",
  },
  verseEndText: {
    fontSize: 11,
    color: "#1A1A1A",
    fontWeight: "700",
    textAlign: "center",
  },

})

const mStyles = StyleSheet.create({
  mushafRoot: {
    flex: 1,
    backgroundColor: "#FAF6EE",
  },
  mushafHeader: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#1E3A5F",
  },
  mushafHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mushafHeaderBackText: {
    color: "#fff",
    fontSize: 14,
  },
  mushafToggleBtn: {
    backgroundColor: "rgba(201,168,76,0.15)",
    borderWidth: 1,
    borderColor: "#C9A84C",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mushafToggleText: {
    color: "#C9A84C",
    fontSize: 12,
  },
  mushafMenuBtn: {
    paddingHorizontal: 7,
  },
  mushafPager: {
    flex: 1,
  },
  clear: { backgroundColor: "transparent" },
  ornateArea: { flex: 1, marginHorizontal: 4, marginVertical: 4 },
  ornateInner: { position: "absolute" },
  ornateContent: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 14 },
  ornatePageNo: { position: "absolute", bottom: 3, left: 0, right: 0, alignItems: "center" },
  openingScroll: { flexGrow: 1, justifyContent: "center", paddingVertical: 4 },
  pageContainer: {
    flex: 1,
    width: SCREEN_WIDTH,
    backgroundColor: "#FAF6EE",
  },
  pageMetaBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#FAF6EE",
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(139,105,20,0.25)",
  },
  metaSeparator: {
    color: "rgba(139,105,20,0.45)",
    fontSize: 12,
    fontWeight: "600",
  },
  mushafHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pageScroll: {
    flex: 1,
    minHeight: 0,
    backgroundColor: "#FAF6EE",
  },
  pageScrollContent: {
    flexGrow: 1,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  pageLoading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAF6EE",
  },
  pageError: {
    color: "#8B6914",
    fontSize: 14,
    textAlign: "center",
  },
  pageRetry: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#8B6914",
  },
  pageRetryText: {
    color: "#8B6914",
    fontSize: 14,
    fontWeight: "700",
  },
  pageFrameOuter: {
    marginHorizontal: 4,
    marginVertical: 8,
    borderWidth: 2.5,
    borderColor: "#8B6914",
    padding: 4,
    backgroundColor: "#FAF6EE",
    alignSelf: "stretch",
  },
  pageFrameInner: {
    borderWidth: 1,
    borderColor: "#8B6914",
    backgroundColor: "#FAF6EE",
  },
  pageContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    width: "100%",
  },
  metaText: {
    color: "#8B6914",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  metaSurah: {
    color: "#C9A84C",
    flex: 1,
    textAlign: "right",
    marginLeft: "auto",
  },
  ornamentTop: { marginBottom: 8 },
  ornamentBottom: { marginTop: 8 },
  borderLineOuter: {
    height: 2.5,
    backgroundColor: "#8B6914",
    borderRadius: 1,
  },
  borderLineInner: {
    height: 1,
    backgroundColor: "#8B6914",
    marginVertical: 4,
    borderRadius: 1,
  },
  surahBanner: {
    alignItems: "center",
    marginVertical: 8,
    width: "100%",
  },
  surahBannerFrame: {
    borderWidth: 1,
    borderColor: "#8B6914",
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: "#F5EDD6",
    maxWidth: "100%",
  },
  surahBannerInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#8B6914",
    paddingHorizontal: 28,
    paddingVertical: 8,
    gap: 16,
    backgroundColor: "#FAF6EE",
  },
  surahBannerSide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  surahBannerDiamondOuter: {
    width: 10,
    height: 10,
    borderWidth: 1,
    borderColor: "#8B6914",
    backgroundColor: "#F5EDD6",
    transform: [{ rotate: "45deg" }],
  },
  surahBannerDiamondInner: {
    width: 6,
    height: 6,
    backgroundColor: "#8B6914",
    transform: [{ rotate: "45deg" }],
  },
  surahBannerText: {
    fontSize: 22,
    color: "#5C3D00",
    textAlign: "center",
    flexShrink: 1,
  },
  bismillahRow: {
    alignItems: "center",
    paddingVertical: 8,
    borderTopWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "rgba(139,105,20,0.3)",
    marginBottom: 6,
    width: "100%",
  },
  bismillahText: {
    fontSize: 28,
    textAlign: "center",
    lineHeight: 64,
    ...MUSHAF_INK,
  },
  textFlow: {
    width: "100%",
  },
  flowSurahBlock: {
    width: "100%",
  },
  headerGlow: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(201,168,76,0.28)",
    borderRadius: 8,
    shadowColor: "#C9A84C",
    shadowOpacity: 0.95,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 10,
    backgroundColor: "#1E3A5F",
  },
  navBtnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  navCenter: {
    alignItems: "center",
  },
  navLabel: { color: "#C9A84C", fontSize: 13, fontWeight: "600" },
  navPage: { color: "#fff", fontSize: 18, fontWeight: "600" },
  navTotal: { color: "rgba(255,255,255,0.4)", fontSize: 10 },
})