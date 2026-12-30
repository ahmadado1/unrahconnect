// 2-second animated opening that matches the 2027 app icon.
//
// Timeline (about 2.2 s):
//   0.0 s  Same picture as the phone's own splash screen (navy + logo), so there is no jump.
//   0.1 s  Gold light rays fade in and slowly turn behind the moon; small stars twinkle.
//   0.3 s  The logo lifts up a little and pops; the gold "2027" badge slides up into place.
//   1.8 s  Everything fades out and the app shows.
// Tapping anywhere skips it. It only plays once per app start.
import { useEffect, useMemo, useState } from "react"
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native"
import * as SplashScreen from "expo-splash-screen"
import { LinearGradient } from "expo-linear-gradient"
import Svg, { Defs, RadialGradient, Rect, Stop, Path } from "react-native-svg"

const NAVY = "#1E3A5F"
const GOLD = "#C9A84C"

// Keep the phone's own splash until this one is on screen (so the two line up).
SplashScreen.preventAutoHideAsync().catch(() => {})

/** Gold rays from the centre (drawn once). */
function Rays({ size }: { size: number }) {
  const rays = useMemo(() => {
    const c = size / 2
    const out: string[] = []
    for (let i = 0; i < 24; i++) {
      const a1 = (i / 24) * Math.PI * 2
      const a2 = a1 + Math.PI / 60
      out.push(`M${c} ${c} L${c + Math.cos(a1) * c} ${c + Math.sin(a1) * c} L${c + Math.cos(a2) * c} ${c + Math.sin(a2) * c} Z`)
    }
    return out
  }, [size])
  return (
    <Svg width={size} height={size}>
      {rays.map((d, i) => (
        <Path key={i} d={d} fill="rgba(201,168,76,0.16)" />
      ))}
    </Svg>
  )
}

export default function AnimatedSplash() {
  const { width, height } = useWindowDimensions()
  const [done, setDone] = useState(false)

  const native = useState(() => new Animated.Value(1))[0] // the plain splash picture
  const rays = useState(() => new Animated.Value(0))[0]
  const spin = useState(() => new Animated.Value(0))[0]
  const logo = useState(() => new Animated.Value(0))[0] // 0 → 1: lift + pop
  const badge = useState(() => new Animated.Value(0))[0]
  const stars = useState(() => new Animated.Value(0))[0]
  const all = useState(() => new Animated.Value(1))[0] // whole screen (fade out at the end)

  const finish = () => {
    Animated.timing(all, { toValue: 0, duration: 350, useNativeDriver: true }).start(() => setDone(true))
  }

  useEffect(() => {
    // The phone's own splash can go now: this screen looks the same.
    SplashScreen.hideAsync().catch(() => {})
    Animated.loop(Animated.timing(spin, { toValue: 1, duration: 16000, easing: Easing.linear, useNativeDriver: true })).start()
    Animated.loop(
      Animated.sequence([
        Animated.timing(stars, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(stars, { toValue: 0.35, duration: 600, useNativeDriver: true }),
      ]),
    ).start()
    Animated.sequence([
      Animated.delay(100),
      Animated.parallel([
        Animated.timing(rays, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(native, { toValue: 0, duration: 350, delay: 150, useNativeDriver: true }),
        Animated.spring(logo, { toValue: 1, friction: 6, tension: 60, delay: 150, useNativeDriver: true }),
        Animated.spring(badge, { toValue: 1, friction: 7, tension: 70, delay: 450, useNativeDriver: true }),
      ]),
      Animated.delay(900),
    ]).start(finish)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (done) return null

  const raySize = Math.max(width, height) * 1.3
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] })
  const logoScale = logo.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] })
  const logoLift = logo.interpolate({ inputRange: [0, 1], outputRange: [40, 0] })
  const badgeY = badge.interpolate({ inputRange: [0, 1], outputRange: [30, 0] })
  const badgeScale = badge.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] })

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { opacity: all }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish}>
        {/* Soft glow behind the moon, like the icon */}
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="42%" r="60%">
              <Stop offset="0" stopColor="#2B5A93" />
              <Stop offset="0.55" stopColor="#143159" />
              <Stop offset="1" stopColor="#061A33" />
            </RadialGradient>
          </Defs>
          <Rect width={width} height={height} fill="url(#glow)" />
        </Svg>

        {/* Turning gold rays */}
        <Animated.View
          style={{ position: "absolute", left: (width - raySize) / 2, top: height * 0.42 - raySize / 2, opacity: rays, transform: [{ rotate }] }}
        >
          <Rays size={raySize} />
        </Animated.View>

        {/* Twinkling stars */}
        {[
          [0.18, 0.28, 22],
          [0.8, 0.24, 16],
          [0.14, 0.52, 14],
          [0.84, 0.55, 18],
          [0.66, 0.16, 12],
        ].map(([x, y, s], i) => (
          <Animated.Text key={i} style={[styles.star, { left: width * x, top: height * y, fontSize: s, opacity: stars }]}>
            ✦
          </Animated.Text>
        ))}

        {/* 2027 version: moon, badge, name */}
        <Animated.View style={[styles.center, { opacity: rays, transform: [{ translateY: logoLift }, { scale: logoScale }] }]}>
          <Image source={require("@/assets/images/logo-mark.png")} style={{ width: 190, height: 190 }} resizeMode="contain" />
          <Animated.View style={{ marginTop: 18, transform: [{ translateY: badgeY }, { scale: badgeScale }], opacity: badge }}>
            <LinearGradient colors={["#F6DC8E", GOLD, "#A9812F"]} style={styles.badge}>
              <Text style={styles.badgeText}>2027</Text>
            </LinearGradient>
          </Animated.View>
          <Text style={styles.name}>Umrah Connect</Text>
        </Animated.View>

        {/* First frame: exactly the phone's own splash, then it fades away */}
        <Animated.View style={[StyleSheet.absoluteFill, styles.nativeLook, { opacity: native }]} pointerEvents="none">
          <Image source={require("@/assets/images/logo-transparent.png")} style={{ width: 220, height: 220 }} resizeMode="contain" />
        </Animated.View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  screen: { zIndex: 500, elevation: 500, backgroundColor: NAVY },
  nativeLook: { backgroundColor: NAVY, alignItems: "center", justifyContent: "center" },
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  star: { position: "absolute", color: "#F3DFA0" },
  badge: { borderRadius: 16, paddingHorizontal: 26, paddingVertical: 6 },
  badgeText: { color: "#0B2445", fontSize: 40, fontWeight: "900", letterSpacing: 1 },
  name: { color: "#fff", fontSize: 30, marginTop: 18, fontWeight: "400" },
})
