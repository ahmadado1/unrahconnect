"use no memo"
// Book-style page turn for the Mushaf (works on iPhone and Android, no native code).
// The page lifts at its free edge and turns around the spine, following the finger, with
// shading on the turning page and the page underneath, like turning a printed Mushaf.
//
// Arabic order: the spine is on the right. Dragging to the right turns to the NEXT page
// (the current page lifts and turns over, the next page is underneath). Dragging to the left
// brings the PREVIOUS page back over the current one.
//
// Three pages are kept ready (previous, current, next) so a turn never waits for loading.
// Lower page numbers sit on top. On the UI thread, `cur` is the page on show and `turning` is
// the page that is moving, so finishing a turn never flashes the wrong page.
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
const TURN_MS = 420

export type PageTurnerHandle = {
  /** Animated turn: +1 = next page, -1 = previous page. */
  turn: (delta: 1 | -1) => void
}

function TurnLayer({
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
  const style = useAnimatedStyle(() => {
    let angle = 0
    if (page === turning.value) {
      angle = dir.value > 0 ? progress.value * 90 : (1 - progress.value) * 90
    } else if (page < cur.value) {
      angle = 90
    }
    return {
      opacity: angle >= 89.5 ? 0 : 1,
      transform: [
        { perspective: width * 2.2 },
        // Turn around the right edge (the spine).
        { translateX: width / 2 },
        { rotateY: `${angle}deg` },
        { translateX: -width / 2 },
      ],
    }
  })
  // Shade: the turning page darkens as it lifts; the page underneath is shadowed at first.
  const shade = useAnimatedStyle(() => {
    let o = 0
    if (page === turning.value) {
      const lift = dir.value > 0 ? progress.value : 1 - progress.value
      o = lift * 0.35
    } else if (turning.value > 0) {
      const under = dir.value > 0 ? page === cur.value + 1 : page === cur.value
      if (under) {
        const cover = dir.value > 0 ? 1 - progress.value : progress.value
        o = cover * 0.22
      }
    }
    return { opacity: o }
  })
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layer, style]}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade, shade]} />
    </Animated.View>
  )
}

type Props = {
  currentPage: number
  width: number
  onPageChange: (page: number) => void
  renderPage: (page: number) => ReactNode
  /** Extra gesture that may run at the same time (the tap that shows the menu). */
  tapGesture?: GestureType
}

const MushafPageTurner = forwardRef<PageTurnerHandle, Props>(function MushafPageTurner(
  { currentPage, width, onPageChange, renderPage, tapGesture },
  ref,
) {
  const cur = useSharedValue(currentPage)
  const turning = useSharedValue(-1)
  const progress = useSharedValue(0)
  const dir = useSharedValue(0)

  // A jump (slider, Go to, goal) changes the page from outside: no animation.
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
    if (d > 0 && cur.value >= TOTAL) return false
    if (d < 0 && cur.value <= 1) return false
    dir.value = d
    turning.value = d > 0 ? cur.value : cur.value - 1
    return true
  }

  const turnTo = (d: number) => {
    "worklet"
    if (turning.value > 0) return
    if (!start(d)) return
    const target = cur.value + d
    progress.value = withTiming(1, { duration: TURN_MS, easing: Easing.inOut(Easing.cubic) }, done => {
      if (done) finish(target)
    })
  }

  // Edge taps ask for an animated turn; it runs on the UI thread.
  const turnRequest = useSharedValue(0)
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
    .onStart(e => {
      if (turning.value > 0) return
      start(e.translationX > 0 ? 1 : -1)
    })
    .onUpdate(e => {
      if (turning.value < 0 || dir.value === 0) return
      const moved = dir.value > 0 ? e.translationX : -e.translationX
      progress.value = Math.min(1, Math.max(0, moved / width))
    })
    .onEnd(e => {
      if (turning.value < 0 || dir.value === 0) return
      const v = dir.value > 0 ? e.velocityX : -e.velocityX
      const go = progress.value > 0.33 || v > 600
      const target = cur.value + dir.value
      if (go) {
        const left = 1 - progress.value
        progress.value = withTiming(1, { duration: Math.max(120, TURN_MS * left) }, done => {
          if (done) finish(target)
        })
      } else {
        progress.value = withTiming(0, { duration: Math.max(120, TURN_MS * progress.value) }, done => {
          if (done) cancel()
        })
      }
    })

  const gesture = tapGesture ? Gesture.Race(pan, tapGesture) : pan
  const pages = [currentPage + 1, currentPage, currentPage - 1].filter(p => p >= 1 && p <= TOTAL)

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.root} collapsable={false}>
        {pages.map(page => (
          <TurnLayer key={page} page={page} width={width} cur={cur} turning={turning} progress={progress} dir={dir}>
            {renderPage(page)}
          </TurnLayer>
        ))}
      </View>
    </GestureDetector>
  )
})

export default MushafPageTurner

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
  layer: { backfaceVisibility: "hidden" },
  shade: { backgroundColor: "#000" },
})
