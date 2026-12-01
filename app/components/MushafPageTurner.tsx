"use no memo"
// Book page turn for the Mushaf, like Apple Books (works on iPhone and Android, no native code).
//
// The page folds along a vertical line that follows the finger: the part beyond the fold flips
// over and lies on the page as the back of the paper (light, with a rounded shadow at the
// crease), the next page shows in the space it left, and soft shadows fall on both sides.
//
// Arabic order, spine on the right: dragging to the right turns to the NEXT page (the page
// lifts at its left edge and folds over to the right). Dragging to the left brings the
// PREVIOUS page back. Previous, current and next pages are kept ready; lower page numbers sit
// on top. On the UI thread, `cur` is the page on show and `turning` the page that is moving,
// so finishing a turn never flashes the wrong page.
import { LinearGradient } from "expo-linear-gradient"
import { forwardRef, useEffect, useImperativeHandle, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { Gesture, GestureDetector, type GestureType } from "react-native-gesture-handler"
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"

const TOTAL = 604
const TURN_MS = 520
/** How far the fold moves for each point the finger moves. */
const FOLD_SPEED = 0.7

export type PageTurnerHandle = {
  /** Animated turn: +1 = next page, -1 = previous page. */
  turn: (delta: 1 | -1) => void
}

/** x of the fold line (0 = left edge, width = right edge / spine). */
function foldX(progress: number, dir: number, width: number) {
  "worklet"
  return dir > 0 ? progress * width : (1 - progress) * width
}

function PageLayer({
  page,
  width,
  cur,
  turning,
  progress,
  dir,
  children,
}: {
  page: number
  width: number
  cur: SharedValue<number>
  turning: SharedValue<number>
  progress: SharedValue<number>
  dir: SharedValue<number>
  children: ReactNode
}) {
  // Only the part of the turning page that is still flat (right of the folded flap) shows.
  const clip = useAnimatedStyle(() => {
    let x = 0
    if (page === turning.value) x = Math.min(width, 2 * foldX(progress.value, dir.value, width))
    else if (page < cur.value) x = width
    return { transform: [{ translateX: x }], opacity: x >= width ? 0 : 1 }
  })
  const inner = useAnimatedStyle(() => {
    let x = 0
    if (page === turning.value) x = Math.min(width, 2 * foldX(progress.value, dir.value, width))
    else if (page < cur.value) x = width
    return { transform: [{ translateX: -x }] }
  })
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.clip, clip]}>
      <Animated.View style={[StyleSheet.absoluteFill, inner]}>{children}</Animated.View>
    </Animated.View>
  )
}

type Props = {
  currentPage: number
  width: number
  /** Paper colour for the back of the turning page. */
  paper: string
  dark: boolean
  onPageChange: (page: number) => void
  renderPage: (page: number) => ReactNode
  /** The tap that shows the menu (runs alongside the drag). */
  tapGesture?: GestureType
  /** Pages that can be reached (Al-Mulk / Al-Kahf readers only turn inside their surah). */
  minPage?: number
  maxPage?: number
}

const MushafPageTurner = forwardRef<PageTurnerHandle, Props>(function MushafPageTurner(
  { currentPage, width, paper, dark, onPageChange, renderPage, tapGesture, minPage = 1, maxPage = TOTAL },
  ref,
) {
  const cur = useSharedValue(currentPage)
  const turning = useSharedValue(-1)
  const progress = useSharedValue(0)
  const dir = useSharedValue(0)
  const turnRequest = useSharedValue(0)
  /** 1 while the finger is the one moving the page (not an edge-tap animation). */
  const dragging = useSharedValue(0)

  // A jump (Go to, goal, bookmark) changes the page from outside: no animation.
  useEffect(() => {
    if (cur.value !== currentPage && turning.value < 0) cur.value = currentPage
  }, [currentPage, cur, turning])

  const finish = (target: number) => {
    "worklet"
    cur.value = target
    turning.value = -1
    progress.value = 0
    dir.value = 0
    runOnJS(onPageChange)(target)
  }
  const cancel = () => {
    "worklet"
    turning.value = -1
    progress.value = 0
    dir.value = 0
  }
  const start = (d: number) => {
    "worklet"
    if (d > 0 && cur.value >= maxPage) return false
    if (d < 0 && cur.value <= minPage) return false
    dir.value = d
    turning.value = d > 0 ? cur.value : cur.value - 1
    return true
  }
  const turnTo = (d: number) => {
    "worklet"
    if (turning.value > 0 || !start(d)) return
    const target = cur.value + d
    progress.value = withTiming(1, { duration: TURN_MS, easing: Easing.inOut(Easing.quad) }, done => {
      if (done) finish(target)
    })
  }

  // Edge taps ask for an animated turn; it runs on the UI thread.
  useImperativeHandle(ref, () => ({
    turn: (d: 1 | -1) => {
      turnRequest.value = d
    },
  }))
  useAnimatedReaction(
    () => turnRequest.value,
    d => {
      if (d !== 0) {
        turnRequest.value = 0
        turnTo(d)
      }
    },
  )

  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate(e => {
      // Pick the direction from the first real movement. (On Android the drag can start with
      // translation 0, which used to always pick "previous", so forward turns never started.)
      if (turning.value < 0 && dir.value === 0) {
        const tx = Math.abs(e.translationX) > 2 ? e.translationX : e.velocityX
        if (Math.abs(tx) < 1) return
        if (!start(tx > 0 ? 1 : -1)) return
        dragging.value = 1
      }
      if (dragging.value !== 1 || turning.value < 0 || dir.value === 0) return
      const moved = (dir.value > 0 ? e.translationX : -e.translationX) * FOLD_SPEED
      progress.value = Math.min(1, Math.max(0, moved / width))
    })
    .onEnd(e => {
      if (dragging.value !== 1 || turning.value < 0 || dir.value === 0) return
      dragging.value = 0
      const v = dir.value > 0 ? e.velocityX : -e.velocityX
      const target = cur.value + dir.value
      if (progress.value > 0.3 || v > 500) {
        progress.value = withTiming(1, { duration: Math.max(140, TURN_MS * (1 - progress.value)), easing: Easing.out(Easing.quad) }, done => {
          if (done) finish(target)
        })
      } else {
        progress.value = withTiming(0, { duration: Math.max(140, TURN_MS * progress.value) }, done => {
          if (done) cancel()
        })
      }
    })
    .onFinalize(() => {
      // Interrupted (another gesture took over): put the page back.
      if (dragging.value !== 1) return
      dragging.value = 0
      progress.value = withTiming(0, { duration: 160 }, done => {
        if (done) cancel()
      })
    })

  // ── The folded flap (back of the paper) and the shadows, placed at the fold line ──
  const flapBox = useAnimatedStyle(() => {
    const f = foldX(progress.value, dir.value, width)
    const on = turning.value > 0 && f > 0.5 && f < width - 0.5
    return { opacity: on ? 1 : 0, transform: [{ translateX: f }] }
  })
  // The paper's free edge sits at 2 × fold: the flap is the part between the fold and that edge.
  const flapPaper = useAnimatedStyle(() => {
    const f = foldX(progress.value, dir.value, width)
    return { transform: [{ translateX: f - width }] }
  })
  // The crease sits at the fold, measured inside the paper (whose right end is the free edge).
  const creaseAt = useAnimatedStyle(() => {
    const f = foldX(progress.value, dir.value, width)
    return { transform: [{ translateX: width - f }] }
  })
  const underShadow = useAnimatedStyle(() => {
    const f = foldX(progress.value, dir.value, width)
    const on = turning.value > 0 && f > 0.5 && f < width - 0.5
    // Stronger while the flap still covers a lot of the page.
    const strength = 0.35 + 0.65 * Math.min(1, f / (width * 0.5))
    return { opacity: on ? strength : 0, transform: [{ translateX: f - 56 }] }
  })
  const castShadow = useAnimatedStyle(() => {
    const f = foldX(progress.value, dir.value, width)
    const edge = 2 * f
    const on = turning.value > 0 && edge < width
    return { opacity: on ? 1 : 0, transform: [{ translateX: edge }] }
  })

  const gesture = tapGesture ? Gesture.Race(pan, tapGesture) : pan
  const pages = [currentPage + 1, currentPage, currentPage - 1].filter(p => p >= minPage && p <= maxPage)
  const back = dark ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.45)"

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.root} collapsable={false}>
        {pages.map(page => (
          <PageLayer key={page} page={page} width={width} cur={cur} turning={turning} progress={progress} dir={dir}>
            {renderPage(page)}
          </PageLayer>
        ))}

        {/* Shadow on the page underneath, just left of the fold */}
        <Animated.View pointerEvents="none" style={[styles.strip, { width: 56 }, underShadow]}>
          <LinearGradient
            colors={["rgba(0,0,0,0)", dark ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.28)"]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        {/* Shadow the flap casts on the flat part of the page */}
        <Animated.View pointerEvents="none" style={[styles.strip, { width: 34 }, castShadow]}>
          <LinearGradient
            colors={[dark ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.22)", "rgba(0,0,0,0)"]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        {/* The flap: back of the paper, rounded at the crease */}
        <Animated.View pointerEvents="none" style={[styles.flapBox, { width }, flapBox]}>
          <Animated.View style={[styles.flapPaper, { width, backgroundColor: paper }, flapPaper]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: back }]} />
            {/* Free edge: a thin shadow line */}
            <LinearGradient
              colors={["rgba(0,0,0,0)", dark ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.16)"]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.edgeShade}
            />
          {/* Crease: dark at the fold, then a soft highlight, like curved paper */}
            <Animated.View style={[styles.crease, creaseAt]}>
            <LinearGradient
            colors={[
              dark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.30)",
              dark ? "rgba(0,0,0,0.15)" : "rgba(0,0,0,0.06)",
              "rgba(255,255,255,0.35)",
              "rgba(255,255,255,0)",
            ]}
            locations={[0, 0.25, 0.55, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </View>
    </GestureDetector>
  )
})

export default MushafPageTurner

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
  clip: { overflow: "hidden" },
  strip: { position: "absolute", top: 0, bottom: 0, left: 0 },
  flapBox: { position: "absolute", top: 0, bottom: 0, left: 0, overflow: "hidden" },
  flapPaper: { position: "absolute", top: 0, bottom: 0, left: 0, overflow: "hidden" },
  edgeShade: { position: "absolute", top: 0, bottom: 0, right: 0, width: 22 },
  crease: { position: "absolute", top: 0, bottom: 0, left: 0, width: 60 },
})
