import { prefetchTafsirSurah } from "@/lib/tafsir"
import VerseMenuHost, { type VerseTarget } from "@/app/components/VerseMenuHost"
// Isolated Surah Al-Mulk reader (shown on Home 10pm–3am and from the nightly reminder).
// Same as the Kahf reader, but the tick resets every night. Premium can listen instead of reading.
import MushafFittedLine, { MUSHAF_FONT, MUSHAF_FONT_BOLD, MUSHAF_INK } from "@/app/components/MushafFittedLine"
import IsolatedSurahListenCard from "@/app/components/IsolatedSurahListenCard"
import MushafFontSizer from "@/app/components/MushafFontSizer"
import { useTheme } from "@/context/themeContext"
import { MushafPaletteContext, useMushafPalette, useMushafReader, withSurahWord } from "@/lib/mushafReader"
import {
  ArabesqueFrame,
  CuspLabel,
  FRAME_BAND,
  FRAME_INSET,
  OrnateHeaderBand,
  SurahNameLabel,
} from "@/app/components/MushafOrnaments"
import { AL_MULK_SURAH_NUMBER } from "@/lib/homeQuranCard"
import { buildMushafBlocks } from "@/lib/mushafLines"
import {
  MULK_AYAH_COUNT,
  MULK_FALLBACK_END_PAGE,
  MULK_FALLBACK_START_PAGE,
  mulkProgressFraction,
  loadMulkNightlyProgress,
  markMulkNightComplete,
  resolveMulkPageRange,
  saveMulkNightlyProgress,
  type MulkNightlyProgress,
} from "@/lib/mulkNightly"
import { mushafLineHeight, toArabicIndic, useMushafFontSize } from "@/lib/mushafFontSize"
import { juzForPage } from "@/lib/mushafJuz"
import { considerStoreReview } from "@/lib/storeReviewPrompt"
import { scheduleAlMulkReminder } from "@/lib/notifications"
import {
  fetchAndCachePage,
  isUsableMushafPage,
  preloadAdjacentPages,
  type MushafPageData,
  type MushafVerse,
} from "@/lib/quranPageCache"
import { recordQuranLastRead } from "@/lib/quranLastRead"
import { getSurahMeta } from "@/lib/quranSurahMeta"
import { useFonts } from "expo-font"
import { UC_QURAN_FONTS } from "@/lib/mushafFonts"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect, useRouter } from "expo-router"
import { useKeepAwake } from "expo-keep-awake"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  ActivityIndicator,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native"
import TouchableOpacity from "@/app/components/AppPressable"
import { FlatList, Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import MushafPageTurner, { type PageTurnerHandle } from "@/app/components/MushafPageTurner"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const BISMILLAH = "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
const { width: SCREEN_WIDTH } = Dimensions.get("window")
const meta = getSurahMeta(AL_MULK_SURAH_NUMBER)

function mulkVersesOnPage(data: MushafPageData | null): MushafVerse[] {
  if (!data?.verses?.length) return []
  return data.verses.filter(v => v.verse_key.startsWith(`${AL_MULK_SURAH_NUMBER}:`))
}

function maxAyahOnPage(verses: MushafVerse[]): number {
  if (!verses.length) return 0
  return Math.max(...verses.map(v => v.verse_number))
}

function MulkPage({
  pageNumber,
  fontsLoaded,
  isLast,
  completed,
  onMaxAyah,
  onMarkComplete,
  pageHeight,
  fontSize,
  header,
  onVersePress,
}: {
  pageNumber: number
  fontsLoaded: boolean
  isLast: boolean
  completed: boolean
  onMaxAyah: (ayah: number, page: number) => void
  onMarkComplete: () => void
  pageHeight: number
  fontSize: number
  /** Shown at the top of the page and scrolls away with it (the "Listen" card) */
  header?: React.ReactNode
  /** Tap on a verse number → verse menu */
  onVersePress?: (verseKey: string) => void
}) {
  const { t } = useTranslation()
  const pal = useMushafPalette()
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [pageData, setPageData] = useState<MushafPageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const onMaxAyahRef = useRef(onMaxAyah)
  onMaxAyahRef.current = onMaxAyah

  useEffect(() => {
    let active = true
    const requested = pageNumber
    setLoading(true)
    setError(false)
    setPageData(null)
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
      const ayah = maxAyahOnPage(mulkVersesOnPage(data))
      if (ayah > 0) onMaxAyahRef.current(ayah, requested)
    })
    return () => {
      active = false
    }
  }, [pageNumber, retryCount])

  if (loading) {
    return (
      <View style={[styles.pageContainer, { backgroundColor: pal.page }]}>
        <View style={[styles.pageLoading, { backgroundColor: pal.page }]}>
          <ActivityIndicator color="#8B6914" size="large" />
        </View>
      </View>
    )
  }

  if (error || !isUsableMushafPage(pageData)) {
    return (
      <View style={[styles.pageContainer, { backgroundColor: pal.page }]}>
        <View style={[styles.pageLoading, { backgroundColor: pal.page }]}>
          <Text style={styles.pageError}>{t("quranPageLoadFailed")}</Text>
          <TouchableOpacity
            onPress={() => setRetryCount(count => count + 1)}
            style={styles.pageRetry}
            accessibilityLabel={t("quranPageRetry")}
          >
            <Text style={styles.pageRetryText}>{t("quranPageRetry")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  const verses = mulkVersesOnPage(pageData)
  const flowBlocks = buildMushafBlocks(verses)
  const juzNumber = juzForPage(pageNumber)

  const pageStyle = [styles.pageContainer, { backgroundColor: pal.page }, pageHeight > 0 && { height: pageHeight }]
  const surahLabel = withSurahWord(meta?.arabicName ?? "")
  const innerWidth = Math.max(0, box.w - 2 * FRAME_INSET)

  // Same page design as the Mushaf reader: arabesque frame, header band, page number at the foot.
  return (
    <View style={pageStyle}>
      <View
        style={styles.ornateArea}
        onLayout={e => {
          const { width, height } = e.nativeEvent.layout
          setBox(cur => (Math.abs(cur.w - width) < 1 && Math.abs(cur.h - height) < 1 ? cur : { w: width, h: height }))
        }}
      >
        <ArabesqueFrame width={box.w} height={box.h} p={pal} idKey={`i${pageNumber}`} />
        <View style={[styles.ornateInner, { top: FRAME_INSET - 1, left: FRAME_INSET, right: FRAME_INSET, bottom: FRAME_INSET }]}>
          <OrnateHeaderBand
            width={innerWidth}
            p={pal}
            juzLabel={t("quranJuz", { number: juzNumber })}
            surahLabel={surahLabel}
            surahOnLeft={pageNumber % 2 === 1}
            idKey={`ih${pageNumber}`}
          />
          <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
            style={[styles.pageScroll, { backgroundColor: "transparent" }]}
            contentContainerStyle={styles.pageScrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            directionalLockEnabled
          >
            {header}
            <View style={styles.ornateContent}>
              <View style={styles.textFlow}>
                {flowBlocks.map(block => {
                  if (block.type === "surahStart") {
                    const lineHeight = mushafLineHeight(fontSize)
                    return (
                      <View key={block.key} style={styles.flowSurahBlock}>
                        <View style={styles.surahBanner}>
                          <SurahNameLabel
                            text={withSurahWord(meta?.arabicName ?? "")}
                            p={pal}
                            fontFamily={fontsLoaded ? MUSHAF_FONT_BOLD : undefined}
                          />
                        </View>
                        <View style={[styles.bismillahRow, { borderColor: `${pal.gold}66` }]}>
                          {fontsLoaded ? (
                            <Text
                              style={[
                                styles.bismillahText,
                                { fontFamily: MUSHAF_FONT, fontSize, lineHeight, color: pal.ink },
                              ]}
                            >
                              {BISMILLAH}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    )
                  }
                  return (
                    <MushafFittedLine
                      key={block.key}
                      block={block}
                      fontsLoaded={fontsLoaded}
                      fontSize={fontSize}
                      onVersePress={onVersePress}
                    />
                  )
                })}
              </View>
            </View>

        {isLast ? (
          <View style={styles.completeWrap}>
            <Text style={styles.completeHint}>{t("alMulkMarkHint")}</Text>
            {completed ? (
              <View style={styles.completedBadge}>
                <Ionicons name="checkmark-circle" size={22} color="#2D6A4F" />
                <Text style={styles.completedBadgeText}>{t("alMulkCompletedBadge")}</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.completeBtn}
                onPress={onMarkComplete}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark-circle-outline" size={22} color="#1E3A5F" />
                <Text style={styles.completeBtnText}>{t("alKahfCompleteBtn")}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
          </ScrollView>
        </View>
        <View pointerEvents="none" style={styles.ornatePageNo}>
          <CuspLabel width={62} height={FRAME_BAND} p={pal} text={toArabicIndic(pageNumber)} />
        </View>
      </View>
    </View>
  )
}

export default function MulkReadingScreen() {
  // Tap a verse number → play it, tafsir, choose reciter
  const [verseMenu, setVerseMenu] = useState<VerseTarget | null>(null)
  useKeepAwake()
  const router = useRouter()
  const { theme, isDark } = useTheme()
  const reader = useMushafReader(isDark)
  const pal = reader.palette
  const { t, i18n } = useTranslation()
  // Save this surah's tafsir in the background, so it also opens with no internet later.
  useEffect(() => {
    const timer = setTimeout(() => void prefetchTafsirSurah(i18n.language, 67), 4000)
    return () => clearTimeout(timer)
  }, [i18n.language])
  const insets = useSafeAreaInsets()
  const [fontsLoaded] = useFonts(UC_QURAN_FONTS)
  const { fontSize, decrease, increase, canDecrease, canIncrease } = useMushafFontSize()

  const [range, setRange] = useState({
    start: MULK_FALLBACK_START_PAGE,
    end: MULK_FALLBACK_END_PAGE,
  })
  const [currentPage, setCurrentPage] = useState(MULK_FALLBACK_START_PAGE)
  const [progress, setProgress] = useState<MulkNightlyProgress | null>(null)
  const [ready, setReady] = useState(false)
  const [pageHeight, setPageHeight] = useState(0)
  const flatListRef = useRef<FlatList<number>>(null)
  const pageFromSwipeRef = useRef(false)
  const hasSyncedPagerRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const currentPageRef = useRef(currentPage)
  currentPageRef.current = currentPage

  // Full screen reading, like the Quran reader: the bars show on open, then hide.
  // Tap the middle of the page to show/hide them, tap the edges to turn the page.
  const [chrome, setChrome] = useState(true)
  const touchedRef = useRef(false)
  const turnerRef = useRef<PageTurnerHandle>(null)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!touchedRef.current) setChrome(false)
    }, 2500)
    return () => clearTimeout(timer)
  }, [])

  /**
   * Same order as the main mushaf: the first Mulk page sits at the end of the
   * pager, so a swipe to the right advances, the way a printed mushaf turns.
   */
  const pages = useMemo(() => {
    const list: number[] = []
    for (let p = range.end; p >= range.start; p--) list.push(p)
    return list
  }, [range.start, range.end])

  const pageIndex = Math.min(
    Math.max(range.end - currentPage, 0),
    Math.max(pages.length - 1, 0),
  )
  const mulkPageNumber = Math.min(
    Math.max(currentPage - range.start + 1, 1),
    Math.max(pages.length, 1),
  )
  const isLast = currentPage >= range.end
  const fraction = progress ? mulkProgressFraction(progress) : 0

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [stored, pagesRange] = await Promise.all([
        loadMulkNightlyProgress(),
        resolveMulkPageRange(i18n.language),
      ])
      if (cancelled) return
      setRange(pagesRange)
      setProgress(stored)
      const resumePage =
        stored.pageNumber >= pagesRange.start && stored.pageNumber <= pagesRange.end
          ? stored.pageNumber
          : pagesRange.start
      setCurrentPage(stored.completed ? pagesRange.start : resumePage)
      setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    preloadAdjacentPages(currentPage)
  }, [currentPage, ready])

  const persistProgress = useCallback((ayah: number, page: number) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      void saveMulkNightlyProgress({ verseNumber: ayah, pageNumber: page }).then(next => {
        setProgress(prev => {
          const becameStarted = (!prev || prev.verseNumber <= 0) && next.verseNumber > 0
          const becameDone = Boolean(next.completed && !prev?.completed)
          if (becameStarted || becameDone) {
            void scheduleAlMulkReminder().catch(() => {})
          }
          return next
        })
      })
    }, 400)
  }, [])

  const lastReadAyahRef = useRef(1)
  lastReadAyahRef.current = progress?.verseNumber || 1

  useFocusEffect(
    useCallback(() => {
      return () => {
        void recordQuranLastRead({
          surahNumber: AL_MULK_SURAH_NUMBER,
          englishName: meta?.englishName ?? "Al-Mulk",
          arabicName: meta?.arabicName ?? "الملك",
          ayah: lastReadAyahRef.current || 1,
        })
      }
    }, []),
  )

  const ayahByPageRef = useRef<Record<number, number>>({})
  const readyRef = useRef(ready)
  readyRef.current = ready
  const mulkReviewTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mulkReviewNoted = useRef(false)
  const armMulkReview = useCallback(() => {
    if (!readyRef.current || mulkReviewNoted.current || mulkReviewTimer.current) return
    mulkReviewTimer.current = setTimeout(() => {
      mulkReviewTimer.current = null
      if (!readyRef.current) return
      mulkReviewNoted.current = true
      void considerStoreReview()
    }, 2000)
  }, [])
  const onMaxAyah = useCallback(
    (ayah: number, page: number) => {
      ayahByPageRef.current[page] = ayah
      if (page === currentPageRef.current) persistProgress(ayah, page)
      if (ayah >= MULK_AYAH_COUNT) armMulkReview()
    },
    [persistProgress, armMulkReview],
  )

  useEffect(() => {
    if (!ready) return
    const ayah = ayahByPageRef.current[currentPage]
    if (ayah) persistProgress(ayah, currentPage)
    const maxAyah = Math.max(0, ...Object.values(ayahByPageRef.current))
    if (maxAyah >= MULK_AYAH_COUNT) armMulkReview()
  }, [currentPage, ready, persistProgress, armMulkReview])

  const onMarkComplete = useCallback(async () => {
    const next = await markMulkNightComplete()
    setProgress(next)
    await scheduleAlMulkReminder().catch(() => {})
    // Tapped "done": also counts for Quran goals with this surah (e.g. a daily goal).
    void import("@/lib/quranGoals").then(async m => {
      const { surahPageRange } = await import("@/lib/quranPages")
      const r = surahPageRange(67)
      const res = await m.markPagesRead(Array.from({ length: r.end - r.start + 1 }, (_, i) => r.start + i))
      // A goal for this surah just finished (or today's daily goal is done): show the goal card.
      const { showGoalDone } = await import("@/lib/goalCelebration")
      if (res.finished[0]) showGoalDone({ kind: "finished", goal: res.finished[0] })
      else if (res.doneToday[0]) showGoalDone({ kind: "today", goal: res.doneToday[0] })
      const { scheduleQuranGoalReminders } = await import("@/lib/notifications")
      await scheduleQuranGoalReminders()
    }).catch(() => {})
    if (next) void considerStoreReview()
  }, [])

  useEffect(() => {
    if (!ready) return
    if (pageFromSwipeRef.current) {
      pageFromSwipeRef.current = false
      return
    }
    const animated = hasSyncedPagerRef.current
    hasSyncedPagerRef.current = true
    const timer = setTimeout(() => {
      flatListRef.current?.scrollToIndex({ index: pageIndex, animated })
    }, 50)
    return () => clearTimeout(timer)
  }, [pageIndex, ready])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  const goToPage = (page: number) => {
    const next = Math.min(range.end, Math.max(range.start, page))
    setCurrentPage(next)
    void saveMulkNightlyProgress({ pageNumber: next }).then(setProgress)
  }
  const turnPage = (delta: 1 | -1) => {
    const next = Math.min(range.end, Math.max(range.start, currentPage + delta))
    if (next === currentPage) return
    if (reader.prefs.turn === "turn" && turnerRef.current) turnerRef.current.turn(delta)
    else goToPage(next)
  }
  const onPageTap = (x: number) => {
    touchedRef.current = true
    if (chrome) return setChrome(false)
    if (x < SCREEN_WIDTH * 0.18) turnPage(1)
    else if (x > SCREEN_WIDTH * 0.82) turnPage(-1)
    else setChrome(true)
  }
  const pageTap = Gesture.Tap()
    .runOnJS(true)
    .maxDistance(10)
    .maxDuration(400)
    .onEnd((event, success) => {
      if (success) onPageTap(event.absoluteX)
    })


  if (!ready) {
    return (
      <View style={[styles.root, { paddingTop: insets.top, backgroundColor: "#1E3A5F" }]}>
        <StatusBar style="light" />
        <View style={styles.loadingBox}>
          <ActivityIndicator color="#C9A84C" />
        </View>
      </View>
    )
  }

  const renderPage = (item: number) => (
          <MulkPage
            key={item}
            pageNumber={item}
            onVersePress={key => {
              const [s2, a2] = key.split(":").map(Number)
              if (s2 && a2) setVerseMenu({ surah: s2, ayah: a2, name: "Al-Mulk" })
            }}
            fontsLoaded={fontsLoaded}
            isLast={item === range.end}
            completed={Boolean(progress?.completed)}
            onMaxAyah={onMaxAyah}
            onMarkComplete={onMarkComplete}
            pageHeight={pageHeight}
            fontSize={fontSize}
            header={
              // Premium: listen instead of reading. Sits on top of every page and scrolls away,
              // so the page can be read full screen. Ticks the surah when the recitation ends.
              <IsolatedSurahListenCard
                surah={AL_MULK_SURAH_NUMBER}
                done={Boolean(progress?.completed)}
                onListened={onMarkComplete}
              />
            }
          />
  )

  return (
    <MushafPaletteContext.Provider value={pal}>
    <GestureHandlerRootView style={[styles.root, { backgroundColor: pal.page }]}>
      <VerseMenuHost target={verseMenu} onClose={() => setVerseMenu(null)} />
      <StatusBar hidden={!chrome} style={pal.dark ? "light" : "dark"} animated />
      {/* Pages fill the screen; the bars float on top only while shown */}
      <GestureDetector gesture={pageTap}>
        <View
          style={[styles.pager, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
          collapsable={false}
          onLayout={event => {
            const height = event.nativeEvent.layout.height - insets.top - insets.bottom
            setPageHeight(current => (Math.abs(current - height) < 1 ? current : height))
          }}
        >
          {reader.prefs.turn === "turn" ? (
            <MushafPageTurner
              ref={turnerRef}
              currentPage={currentPage}
              width={SCREEN_WIDTH}
              paper={pal.page}
              dark={pal.dark}
              minPage={range.start}
              maxPage={range.end}
              onPageChange={page => goToPage(page)}
              renderPage={renderPage}
            />
          ) : (
      <FlatList keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        ref={flatListRef}
        data={pages}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={pageIndex}
        keyExtractor={item => String(item)}
        style={styles.pager}
        windowSize={5}
        maxToRenderPerBatch={3}
        initialNumToRender={2}
        getItemLayout={(_, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        onMomentumScrollEnd={e => {
          const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH)
          const newPage = pages[index]
          if (!newPage || newPage === currentPage) return
          pageFromSwipeRef.current = true
          setCurrentPage(newPage)
          void saveMulkNightlyProgress({ pageNumber: newPage }).then(setProgress)
        }}
        renderItem={({ item }) => renderPage(item)}
        onScrollToIndexFailed={info => {
          flatListRef.current?.scrollToOffset({
            offset: SCREEN_WIDTH * info.index,
            animated: false,
          })
        }}
      />
          )}
        </View>
      </GestureDetector>

      {chrome ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={styles.chromeTop}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerBtn} hitSlop={12}>
          <Ionicons name="chevron-back" size={20} color="#fff" />
          <Text style={styles.headerBack}>{t("quran")}</Text>
        </TouchableOpacity>
        <View style={styles.headerTitles}>
          <Text
            style={[
              styles.headerArabic,
              fontsLoaded && { fontFamily: MUSHAF_FONT_BOLD },
            ]}
          >
            {fontsLoaded ? (meta?.arabicName ?? "الملك") : " "}
          </Text>
          <Text style={styles.headerEnglish}>{t("alMulkCardTitle")}</Text>
        </View>
        <MushafFontSizer
          onDecrease={decrease}
          onIncrease={increase}
          canDecrease={canDecrease}
          canIncrease={canIncrease}
        />
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.round(fraction * 100)}%` }]} />
      </View>
      <Text style={[styles.progressLabel, { color: theme.textSecondary }]}>
        {progress?.completed
          ? t("alMulkCompletedBadge")
          : t("alKahfHomeProgress", {
              read: progress?.verseNumber ?? 0,
              total: MULK_AYAH_COUNT,
            })}
      </Text>
        </Animated.View>
      ) : null}
      {chrome ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={styles.chromeBottom}>
      <View style={[styles.navBar, { paddingBottom: insets.bottom + 6 }]}>
        <TouchableOpacity
          onPress={() => goToPage(currentPage + 1)}
          style={styles.navBtnRow}
          disabled={isLast}
        >
          <Ionicons
            name="chevron-back"
            size={18}
            color={isLast ? "rgba(201,168,76,0.35)" : "#C9A84C"}
          />
          <Text style={[styles.navLabel, isLast && styles.navLabelDisabled]}>
            {t("quranNext")}
          </Text>
        </TouchableOpacity>

        <View style={styles.navCenter}>
          <Text style={styles.navPage}>
            {t("alKahfPageOf", {
              current: mulkPageNumber,
              total: pages.length,
            })}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => goToPage(currentPage - 1)}
          style={styles.navBtnRow}
          disabled={currentPage <= range.start}
        >
          <Text
            style={[
              styles.navLabel,
              currentPage <= range.start && styles.navLabelDisabled,
            ]}
          >
            {t("quranPrev")}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={currentPage <= range.start ? "rgba(201,168,76,0.35)" : "#C9A84C"}
          />
        </TouchableOpacity>
      </View>
        </Animated.View>
      ) : null}
    </GestureHandlerRootView>
    </MushafPaletteContext.Provider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FAF6EE" },
  ornateArea: { flex: 1, marginHorizontal: 4, marginVertical: 4 },
  ornateInner: { position: "absolute" },
  ornateContent: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 14 },
  ornatePageNo: { position: "absolute", bottom: 3, left: 0, right: 0, alignItems: "center" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1E3A5F",
  },
  headerBtn: { flexDirection: "row", alignItems: "center", gap: 4, minWidth: 72 },
  headerBack: { color: "#fff", fontSize: 14 },
  headerTitles: { flex: 1, alignItems: "center" },
  headerArabic: { color: "#C9A84C", fontSize: 20 },
  headerEnglish: { color: "#fff", fontSize: 13, fontWeight: "700" },
  progressTrack: {
    height: 4,
    backgroundColor: "rgba(201,168,76,0.2)",
  },
  progressFill: {
    height: 4,
    backgroundColor: "#C9A84C",
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    paddingVertical: 6,
    backgroundColor: "#FAF6EE",
  },
  pager: { flex: 1 },
  chromeTop: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: "#FAF6EE", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  chromeBottom: { position: "absolute", bottom: 0, left: 0, right: 0 },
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
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(139,105,20,0.25)",
  },
  metaText: {
    color: "#8B6914",
    fontSize: 12,
    fontWeight: "600",
  },
  metaSeparator: { color: "rgba(139,105,20,0.45)", fontSize: 12, fontWeight: "600" },
  metaSurah: { color: "#C9A84C", flex: 1, textAlign: "right", marginLeft: "auto" },
  pageScroll: { flex: 1, minHeight: 0 },
  pageScrollContent: { flexGrow: 1, paddingBottom: 8, paddingHorizontal: 4 },
  pageLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  pageError: { color: "#8B6914", fontSize: 14, textAlign: "center" },
  pageRetry: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#8B6914",
  },
  pageRetryText: { color: "#8B6914", fontSize: 14, fontWeight: "700" },
  pageFrameOuter: {
    marginHorizontal: 4,
    marginVertical: 8,
    borderWidth: 2.5,
    borderColor: "#8B6914",
    padding: 4,
    backgroundColor: "#FAF6EE",
  },
  pageFrameInner: {
    borderWidth: 1,
    borderColor: "#8B6914",
  },
  pageContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  ornamentTop: { marginBottom: 8 },
  ornamentBottom: { marginTop: 8 },
  borderLineOuter: { height: 2.5, backgroundColor: "#8B6914", borderRadius: 1 },
  borderLineInner: {
    height: 1,
    backgroundColor: "#8B6914",
    marginVertical: 4,
    borderRadius: 1,
  },
  textFlow: {
    width: "100%",
  },
  flowSurahBlock: { width: "100%" },
  surahBanner: { alignItems: "center", marginVertical: 8, width: "100%" },
  surahBannerFrame: {
    borderWidth: 1,
    borderColor: "#8B6914",
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: "#F5EDD6",
  },
  surahBannerInner: {
    borderWidth: 1,
    borderColor: "#8B6914",
    paddingHorizontal: 28,
    paddingVertical: 8,
    backgroundColor: "#FAF6EE",
  },
  surahBannerText: { fontSize: 22, color: "#5C3D00", textAlign: "center" },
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
  completeWrap: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 16,
    alignItems: "center",
    gap: 12,
  },
  completeHint: {
    fontSize: 13,
    color: "#8B6914",
    textAlign: "center",
    lineHeight: 18,
  },
  completeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#C9A84C",
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
  },
  completeBtnText: { color: "#1E3A5F", fontSize: 15, fontWeight: "800" },
  completedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: "rgba(45,106,79,0.12)",
  },
  completedBadgeText: { color: "#2D6A4F", fontSize: 14, fontWeight: "700" },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 10,
    backgroundColor: "#1E3A5F",
  },
  navBtnRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  navCenter: { alignItems: "center" },
  navLabel: { color: "#C9A84C", fontSize: 13, fontWeight: "600" },
  navLabelDisabled: { color: "rgba(201,168,76,0.35)" },
  navPage: { color: "#fff", fontSize: 14, fontWeight: "600" },
})
