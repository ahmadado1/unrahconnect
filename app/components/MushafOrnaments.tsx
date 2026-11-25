// Arabesque ornaments for the Mushaf pages (no flowers): interlaced ribbons, split-leaf (rumi)
// motifs, curling stems, 8-point star corners and cusped name labels. Drawn with react-native-svg
// in the colours of the reader theme (lib/mushafReader.ts).
import type { ReaderPalette } from "@/lib/mushafReader"
import type { ReactNode } from "react"
import { StyleSheet, Text, View } from "react-native"
import Svg, { Circle, Defs, Ellipse, G, Path, Pattern, Rect } from "react-native-svg"

const r1 = (n: number) => Math.round(n * 100) / 100

// ─── small motifs ────────────────────────────────────────────────────────────
function Ribbon({ d, p, w = 2.2 }: { d: string; p: ReaderPalette; w?: number }) {
  return (
    <>
      <Path d={d} fill="none" stroke={p.gold} strokeWidth={w} strokeLinecap="round" />
      <Path d={d} fill="none" stroke={p.band} strokeWidth={w * 0.38} strokeLinecap="round" />
    </>
  )
}

function Spiral({ x, y, r, dir, p }: { x: number; y: number; r: number; dir: 1 | -1; p: ReaderPalette }) {
  const s = dir
  const d = `M${r1(x)} ${r1(y)} q${r1(s * r)} ${r1(-r * 1.1)} ${r1(s * r * 1.8)} ${r1(-r * 0.2)} q${r1(s * r * 0.5)} ${r1(r * 0.9)} ${r1(-s * r * 0.35)} ${r1(r * 0.75)}`
  return <Path d={d} fill="none" stroke={p.gold} strokeWidth={0.8} strokeLinecap="round" />
}

/** Split palmette (rumi): pointed teardrop with two curled lobes. */
function Rumi({ x, y, r, p }: { x: number; y: number; r: number; p: ReaderPalette }) {
  const d = `M${r1(x)} ${r1(y - r * 1.5)} C${r1(x + r * 0.9)} ${r1(y - r * 0.6)},${r1(x + r * 1.1)} ${r1(y + r * 0.5)},${r1(x + r * 0.25)} ${r1(y + r * 0.9)} Q${r1(x)} ${r1(y + r * 0.55)} ${r1(x - r * 0.25)} ${r1(y + r * 0.9)} C${r1(x - r * 1.1)} ${r1(y + r * 0.5)},${r1(x - r * 0.9)} ${r1(y - r * 0.6)},${r1(x)} ${r1(y - r * 1.5)}Z`
  const inner = `M${r1(x)} ${r1(y - r * 0.8)} C${r1(x + r * 0.4)} ${r1(y - r * 0.2)},${r1(x + r * 0.35)} ${r1(y + r * 0.4)},${r1(x)} ${r1(y + r * 0.55)} C${r1(x - r * 0.35)} ${r1(y + r * 0.4)},${r1(x - r * 0.4)} ${r1(y - r * 0.2)},${r1(x)} ${r1(y - r * 0.8)}Z`
  const lobes = `M${r1(x + r * 0.25)} ${r1(y + r * 0.9)} q${r1(r * 0.55)} ${r1(r * 0.1)} ${r1(r * 0.7)} ${r1(-r * 0.45)} M${r1(x - r * 0.25)} ${r1(y + r * 0.9)} q${r1(-r * 0.55)} ${r1(r * 0.1)} ${r1(-r * 0.7)} ${r1(-r * 0.45)}`
  return (
    <>
      <Path d={d} fill={p.accent} stroke={p.gold} strokeWidth={0.9} />
      <Path d={inner} fill={p.band} stroke={p.gold} strokeWidth={0.5} />
      <Path d={lobes} fill="none" stroke={p.gold} strokeWidth={0.8} strokeLinecap="round" />
    </>
  )
}

// ─── patterns ────────────────────────────────────────────────────────────────
/** Border band: two interlacing ribbons making a chain of pointed cells, a lozenge in each. */
function BandPattern({ id, p, s }: { id: string; p: ReaderPalette; s: number }) {
  const w = 2 * s
  const m = s / 2
  const a = `M0 ${m} C${s * 0.5} ${-s * 0.05},${s * 0.5} ${-s * 0.05},${s} ${m} S${s * 1.5} ${s * 1.05},${w} ${m}`
  const b = `M0 ${m} C${s * 0.5} ${s * 1.05},${s * 0.5} ${s * 1.05},${s} ${m} S${s * 1.5} ${-s * 0.05},${w} ${m}`
  const loz = (x: number) => {
    const r = s * 0.17
    return `M${x} ${m - r * 1.35} Q${x + r * 0.35} ${m - r * 0.35} ${x + r * 1.1} ${m} Q${x + r * 0.35} ${m + r * 0.35} ${x} ${m + r * 1.35} Q${x - r * 0.35} ${m + r * 0.35} ${x - r * 1.1} ${m} Q${x - r * 0.35} ${m - r * 0.35} ${x} ${m - r * 1.35}Z`
  }
  return (
    <>
      <Pattern id={id} patternUnits="userSpaceOnUse" x={0} y={0} width={w} height={s}>
        <Rect width={w} height={s} fill={p.band} />
        <Spiral x={s * 0.18} y={s * 0.22} r={s * 0.12} dir={1} p={p} />
        <Spiral x={s * 0.82} y={s * 0.78} r={s * 0.12} dir={-1} p={p} />
        <Spiral x={s * 1.18} y={s * 0.78} r={s * 0.12} dir={1} p={p} />
        <Spiral x={s * 1.82} y={s * 0.22} r={s * 0.12} dir={-1} p={p} />
        <Ribbon d={a} p={p} />
        <Ribbon d={b} p={p} />
        {[s * 0.5, s * 1.5].map(x => (
          <G key={x}>
            <Path d={loz(x)} fill={p.accent} stroke={p.gold} strokeWidth={0.8} />
            <Circle cx={x} cy={m} r={s * 0.035} fill={p.gold} />
          </G>
        ))}
        {[0, s, w].map(x => (
          <Circle key={x} cx={x} cy={m} r={s * 0.07} fill={p.band} stroke={p.gold} strokeWidth={0.8} />
        ))}
      </Pattern>
      <Pattern id={`${id}r`} patternUnits="userSpaceOnUse" x={0} y={0} width={8} height={6}>
        <Rect width={8} height={6} fill={p.band2} />
        <Path d="M0 3 Q2 0.5 4 3 T8 3" fill="none" stroke={p.gold} strokeWidth={0.8} />
        <Path d="M0 3 Q2 5.5 4 3 T8 3" fill="none" stroke={p.gold} strokeWidth={0.5} opacity={0.7} />
      </Pattern>
    </>
  )
}

/** Panel fill: an interlaced ogee lattice with a split-leaf in every cell. */
function PanelPattern({ id, p, s }: { id: string; p: ReaderPalette; s: number }) {
  const w = 2 * s
  const m = s / 2
  const a = `M0 0 C${s * 0.5} 0,${s * 0.5} ${s},${s} ${s} S${s * 1.5} 0,${w} 0`
  const b = `M0 ${s} C${s * 0.5} ${s},${s * 0.5} 0,${s} 0 S${s * 1.5} ${s},${w} ${s}`
  return (
    <Pattern id={id} patternUnits="userSpaceOnUse" x={0} y={0} width={w} height={s}>
      <Rect width={w} height={s} fill={p.band} />
      <Spiral x={s * 0.5} y={s * 0.18} r={s * 0.1} dir={1} p={p} />
      <Spiral x={s * 0.5} y={s * 0.9} r={s * 0.1} dir={-1} p={p} />
      <Spiral x={s * 1.5} y={s * 0.18} r={s * 0.1} dir={-1} p={p} />
      <Spiral x={s * 1.5} y={s * 0.9} r={s * 0.1} dir={1} p={p} />
      <Ribbon d={a} p={p} w={1.9} />
      <Ribbon d={b} p={p} w={1.9} />
      {[0, s, w].map(x => (
        <G key={x}>
          <Rumi x={x} y={m} r={s * 0.2} p={p} />
          <Circle cx={x} cy={m - s * 0.34} r={s * 0.03} fill={p.gold} />
        </G>
      ))}
      {[s * 0.5, s * 1.5].map(x => (
        <Circle key={x} cx={x} cy={m} r={s * 0.05} fill={p.band} stroke={p.gold} strokeWidth={0.7} />
      ))}
    </Pattern>
  )
}

/** 8-point star (two squares) for the corners. */
function Khatam({ cx, cy, r, p }: { cx: number; cy: number; r: number; p: ReaderPalette }) {
  const sq = (rot: number, fill: string, stroke: string, sw: number) => (
    <Rect
      x={cx - r * 0.62}
      y={cy - r * 0.62}
      width={r * 1.24}
      height={r * 1.24}
      fill={fill}
      stroke={stroke}
      strokeWidth={sw}
      transform={`rotate(${rot} ${cx} ${cy})`}
    />
  )
  return (
    <G>
      <Rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} fill={p.band2} stroke={p.gold} strokeWidth={1} />
      {sq(0, p.accent, p.gold, 1)}
      {sq(45, p.accent, p.gold, 1)}
      {sq(0, "none", p.band2, 0.7)}
      {sq(45, "none", p.band2, 0.7)}
      <Circle cx={cx} cy={cy} r={r * 0.28} fill={p.band2} stroke={p.gold} strokeWidth={0.8} />
      <Circle cx={cx} cy={cy} r={r * 0.1} fill={p.gold} />
    </G>
  )
}

/** Label with scalloped (cusped) ends. */
export function cuspPath(x: number, y: number, w: number, hh: number) {
  const e = hh * 0.45
  const k = hh * 0.18
  return (
    `M${x + e} ${y} H${x + w - e} C${x + w - e + k} ${y},${x + w - e * 0.55} ${y + hh * 0.12},${x + w - e * 0.6} ${y + hh * 0.3} ` +
    `C${x + w - k * 0.4} ${y + hh * 0.3},${x + w} ${y + hh * 0.42},${x + w} ${y + hh / 2} ` +
    `C${x + w} ${y + hh * 0.58},${x + w - k * 0.4} ${y + hh * 0.7},${x + w - e * 0.6} ${y + hh * 0.7} ` +
    `C${x + w - e * 0.55} ${y + hh * 0.88},${x + w - e + k} ${y + hh},${x + w - e} ${y + hh} H${x + e} ` +
    `C${x + e - k} ${y + hh},${x + e * 0.55} ${y + hh * 0.88},${x + e * 0.6} ${y + hh * 0.7} ` +
    `C${x + k * 0.4} ${y + hh * 0.7},${x} ${y + hh * 0.58},${x} ${y + hh / 2} ` +
    `C${x} ${y + hh * 0.42},${x + k * 0.4} ${y + hh * 0.3},${x + e * 0.6} ${y + hh * 0.3} ` +
    `C${x + e * 0.55} ${y + hh * 0.12},${x + e - k} ${y},${x + e} ${y}Z`
  )
}

/** Small pointed arches with a spike and dot, around the outside of the opening pages. */
function Arches({ length, p, size = 22, h = 10, fin = 8 }: { length: number; p: ReaderPalette; size?: number; h?: number; fin?: number }) {
  const n = Math.max(1, Math.round(length / size))
  const a = length / n
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const x0 = i * a
        const xm = x0 + a / 2
        const x1 = x0 + a
        return (
          <G key={i}>
            <Path
              d={`M${r1(x0)} 0 C${r1(x0)} ${-h * 0.7},${r1(xm - a * 0.25)} ${-h * 0.55},${r1(xm)} ${-h} C${r1(xm + a * 0.25)} ${-h * 0.55},${r1(x1)} ${-h * 0.7},${r1(x1)} 0Z`}
              fill={p.band2}
              stroke={p.gold}
              strokeWidth={0.9}
            />
            <Path d={`M${r1(xm)} ${-h * 0.75} L${r1(xm + a * 0.1)} ${-h * 0.35} L${r1(xm)} ${-h * 0.05} L${r1(xm - a * 0.1)} ${-h * 0.35}Z`} fill={p.accent} />
            <Path d={`M${r1(xm)} ${-h} V${-h - fin}`} stroke={p.gold} strokeWidth={0.8} />
            <Circle cx={xm} cy={-h - fin * 0.45} r={1} fill={p.gold} />
            <Circle cx={xm} cy={-h - fin} r={1.7} fill={p.accent} stroke={p.gold} strokeWidth={0.5} />
          </G>
        )
      })}
    </>
  )
}


/** Text centred in a box (labels on top of the drawn shapes). */
function Label({ left, top = 0, width, height, color, size = 12, bold = false, children }: {
  left: number; top?: number; width: number; height: number; color: string; size?: number; bold?: boolean; children: ReactNode
}) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left, top, width, height, alignItems: "center", justifyContent: "center", paddingBottom: 2 }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color, fontSize: size, fontWeight: bold ? "700" : "600", textAlign: "center" }}>
        {children}
      </Text>
    </View>
  )
}

// ─── the border around a normal page ─────────────────────────────────────────
export const FRAME_BAND = 18
export const FRAME_ROPE = 5
/** Space from the outer edge of the frame to the inside of the inner gold line. */
export const FRAME_INSET = 3 + FRAME_BAND + FRAME_ROPE + 4

function bandBox(W: number, H: number, id: string, p: ReaderPalette, b: number, rope: number, o = 3) {
  const i = o + b
  return (
    <>
      <Rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="none" stroke={p.gold} strokeWidth={1} />
      <Rect x={o} y={o} width={W - 2 * o} height={b} fill={`url(#${id})`} />
      <Rect x={o} y={H - o - b} width={W - 2 * o} height={b} fill={`url(#${id})`} />
      <G transform={`translate(${o + b} ${o}) rotate(90)`}>
        <Rect width={H - 2 * o} height={b} fill={`url(#${id})`} />
      </G>
      <G transform={`translate(${W - o} ${o}) rotate(90)`}>
        <Rect width={H - 2 * o} height={b} fill={`url(#${id})`} />
      </G>
      <Rect x={i} y={i} width={W - 2 * i} height={H - 2 * i} fill="none" stroke={p.gold} strokeWidth={1} />
      <Path
        d={`M${i} ${i}H${W - i}V${H - i}H${i}Z M${i + rope} ${i + rope}V${H - i - rope}H${W - i - rope}V${i + rope}Z`}
        fill={`url(#${id}r)`}
        fillRule="evenodd"
      />
      {[
        [o + b / 2, o + b / 2],
        [W - o - b / 2, o + b / 2],
        [o + b / 2, H - o - b / 2],
        [W - o - b / 2, H - o - b / 2],
      ].map(([cx, cy]) => (
        <Khatam key={`${cx}-${cy}`} cx={cx} cy={cy} r={b / 2 + 2} p={p} />
      ))}
    </>
  )
}

export function ArabesqueFrame({ width, height, p, idKey }: { width: number; height: number; p: ReaderPalette; idKey: string }) {
  if (width <= 0 || height <= 0) return null
  const id = `fb${idKey}`
  const j = 3 + FRAME_BAND + FRAME_ROPE
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <BandPattern id={id} p={p} s={FRAME_BAND} />
      </Defs>
      {bandBox(width, height, id, p, FRAME_BAND, FRAME_ROPE)}
      <Rect x={j} y={j} width={width - 2 * j} height={height - 2 * j} fill={p.page} stroke={p.gold} strokeWidth={1} />
      <Rect x={j + 3} y={j + 3} width={width - 2 * j - 6} height={height - 2 * j - 6} fill="none" stroke={p.gold} strokeWidth={0.5} />
    </Svg>
  )
}

// ─── header band of a normal page: surah and Juz in the two corners ─────────
// As in a printed Madinah Mushaf: on odd pages the surah name is on the left and the Juz on
// the right; on even pages the other way round. The page number is at the foot of the page.
export function OrnateHeaderBand({
  width,
  p,
  juzLabel,
  surahLabel,
  surahOnLeft,
  idKey,
  height = 42,
}: {
  width: number
  p: ReaderPalette
  juzLabel: string
  surahLabel: string
  surahOnLeft: boolean
  idKey: string
  height?: number
}) {
  if (width <= 0) return <View style={{ height }} />
  const side = Math.min(170, width * 0.42)
  const id = `hb${idKey}`
  const left = surahOnLeft ? surahLabel : juzLabel
  const right = surahOnLeft ? juzLabel : surahLabel
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <PanelPattern id={id} p={p} s={20} />
        </Defs>
        <Rect x={0.5} y={0.5} width={width - 1} height={height - 1} fill={`url(#${id})`} stroke={p.gold} strokeWidth={1} />
        <Rect x={2.5} y={2.5} width={width - 5} height={height - 5} fill="none" stroke={p.gold} strokeWidth={0.5} />
        <Path d={cuspPath(5, 4, side, height - 8)} fill={p.labBg} stroke={p.gold} strokeWidth={1.4} />
        <Path d={cuspPath(width - 5 - side, 4, side, height - 8)} fill={p.labBg} stroke={p.gold} strokeWidth={1.4} />
      </Svg>
      <Label left={18} width={side - 26} height={height} color={p.label} size={surahOnLeft ? 16 : 13} bold={surahOnLeft}>{left}</Label>
      <Label left={width - side + 8} width={side - 26} height={height} color={p.label} size={surahOnLeft ? 13 : 16} bold={!surahOnLeft}>{right}</Label>
    </View>
  )
}

/** Small cusped label (page number at the foot of the page). */
export function CuspLabel({ width, height, p, text }: { width: number; height: number; p: ReaderPalette; text: string }) {
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Path d={cuspPath(1, 1, width - 2, height - 2)} fill={p.labBg} stroke={p.gold} strokeWidth={1.3} />
      </Svg>
      <Label left={0} width={width} height={height} color={p.label}>{text}</Label>
    </View>
  )
}

// ─── opening pages (Al-Fatiha, start of Al-Baqarah) ──────────────────────────
export type OpeningGeometry = { x: number; y: number; w: number; h: number }

/** Inside of the oval where the text goes (a little narrower and shorter than the oval). */
export function openingTextBox(W: number, H: number): OpeningGeometry {
  const g = openingLayout(W, H)
  // Narrower and shorter than the oval: at the top and bottom lines the oval is still wider
  // than the text (ellipse width at 62% height ≈ 78% of its full width).
  const w = g.rx * 2 * 0.72
  const h = g.ry * 2 * 0.62
  return { x: g.ecx - w / 2, y: g.ecy - h / 2, w, h }
}

function openingLayout(W: number, H: number) {
  const m = 19
  const B = 22
  const rope = 6
  const x0 = m
  const y0 = m
  const x1 = W - m
  const y1 = H - m
  const i = 1 + B
  const ax0 = x0 + i + rope
  const ay0 = y0 + i + rope
  const ax1 = x1 - i - rope
  const ay1 = y1 - i - rope
  const aw = ax1 - ax0
  const hh = 52
  const fb = 38
  const py0 = ay0 + 3 + hh + 4
  const py1 = ay1 - 3 - fb - 4
  const ph = py1 - py0
  const ecx = W / 2
  const ecy = py0 + ph / 2
  const rx = aw / 2 - 14
  const ry = ph / 2 - 16
  return { m, B, rope, x0, y0, x1, y1, ax0, ay0, ax1, ay1, aw, hh, fb, py0, py1, ph, ecx, ecy, rx, ry }
}

export function OpeningFrame({
  width: W,
  height: H,
  p,
  title,
  pageLabel,
  idKey,
  children,
}: {
  width: number
  height: number
  p: ReaderPalette
  title: string
  pageLabel: string
  idKey: string
  children?: ReactNode
}) {
  if (W <= 0 || H <= 0) return null
  const g = openingLayout(W, H)
  const fw = g.x1 - g.x0
  const fh = g.y1 - g.y0
  const id = `ob${idKey}`
  const pid = `op${idKey}`
  const B = g.B
  const box = openingTextBox(W, H)
  return (
    <View style={{ width: W, height: H }}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <BandPattern id={id} p={p} s={B} />
          <PanelPattern id={pid} p={p} s={26} />
        </Defs>
        <G transform={`translate(${g.x0} ${g.y0})`}><Arches length={fw} p={p} /></G>
        <G transform={`translate(${g.x1} ${g.y1}) rotate(180)`}><Arches length={fw} p={p} /></G>
        <G transform={`translate(${g.x0} ${g.y1}) rotate(-90)`}><Arches length={fh} p={p} /></G>
        <G transform={`translate(${g.x1} ${g.y0}) rotate(90)`}><Arches length={fh} p={p} /></G>
        <G transform={`translate(${g.x0} ${g.y0})`}>{bandBox(fw, fh, id, p, B, g.rope, 1)}</G>
        <Rect x={g.ax0} y={g.ay0} width={g.aw} height={g.ay1 - g.ay0} fill={p.gold} />
        <Rect x={g.ax0 + 3} y={g.ay0 + 3} width={g.aw - 6} height={g.hh} fill={`url(#${pid})`} stroke={p.gold} />
        <Path d={cuspPath(g.ax0 + g.aw * 0.18, g.ay0 + 10, g.aw * 0.64, g.hh - 14)} fill={p.labBg} stroke={p.gold} strokeWidth={1.5} />
        <Rect x={g.ax0 + 3} y={g.ay1 - 3 - g.fb} width={g.aw - 6} height={g.fb} fill={`url(#${pid})`} stroke={p.gold} />
        <Path d={cuspPath(W / 2 - 34, g.ay1 - 3 - g.fb + 7, 68, g.fb - 14)} fill={p.labBg} stroke={p.gold} strokeWidth={1.5} />
        <Rect x={g.ax0 + 3} y={g.py0} width={g.aw - 6} height={g.ph} fill={`url(#${pid})`} stroke={p.gold} />
        <Rect x={g.ax0 + 7} y={g.py0 + 4} width={g.aw - 14} height={g.ph - 8} fill="none" stroke={p.gold} strokeWidth={0.6} />
        {[-1, 1].map(sgn => {
          const py = g.ecy + sgn * (g.ry + 4)
          return (
            <G key={sgn}>
              <Path
                d={`M${g.ecx} ${py + sgn * 14} C${g.ecx + 9} ${py + sgn * 6},${g.ecx + 7} ${py},${g.ecx} ${py} C${g.ecx - 7} ${py},${g.ecx - 9} ${py + sgn * 6},${g.ecx} ${py + sgn * 14}Z`}
                fill={p.accent}
                stroke={p.gold}
              />
              <Circle cx={g.ecx} cy={py + sgn * 17} r={2} fill={p.gold} />
            </G>
          )
        })}
        <Ellipse cx={g.ecx} cy={g.ecy} rx={g.rx + 5} ry={g.ry + 5} fill="none" stroke={p.gold} strokeWidth={8} />
        <Ellipse cx={g.ecx} cy={g.ecy} rx={g.rx + 5} ry={g.ry + 5} fill="none" stroke={p.band} strokeWidth={5} strokeDasharray="2.2 2.6" />
        <Ellipse cx={g.ecx} cy={g.ecy} rx={g.rx} ry={g.ry} fill={p.page} stroke={p.gold} strokeWidth={1.2} />
        <Ellipse cx={g.ecx} cy={g.ecy} rx={g.rx - 4} ry={g.ry - 4} fill="none" stroke={p.gold} strokeWidth={0.5} opacity={0.7} />
      </Svg>
      <Label left={g.ax0 + g.aw * 0.18 + 14} width={g.aw * 0.64 - 28} top={g.ay0 + 10} height={g.hh - 14} color={p.label} size={20} bold>{title}</Label>
      <Label left={W / 2 - 34} width={68} top={g.ay1 - 3 - g.fb + 7} height={g.fb - 14} color={p.label}>{pageLabel}</Label>
      <View style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h }}>{children}</View>
    </View>
  )
}

// ─── verse-by-verse mode ────────────────────────────────────────────────────
/** Ayah number in a gold ring with small rays, like the Mushaf markers. */
export function AyahMedallion({ n, p, size = 34 }: { n: number; p: ReaderPalette; size?: number }) {
  const c = size / 2
  const rays = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI * 2) / 16
    const outer = c - 1.5
    const inner = c - 4.5
    return `M${r1(c + Math.cos(a) * outer)} ${r1(c + Math.sin(a) * outer)} L${r1(c + Math.cos(a) * inner)} ${r1(c + Math.sin(a) * inner)}`
  }).join(" ")
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={c - 1} fill={p.badgeBg} stroke={p.gold} strokeWidth={1.4} />
        <Path d={rays} stroke={p.gold} strokeWidth={1} />
        <Circle cx={c} cy={c} r={c - 6} fill="none" stroke={p.gold} strokeWidth={1.1} />
      </Svg>
      <Text style={{ color: p.badgeText, fontSize: n > 99 ? 10 : 12, fontWeight: "700" }}>{n}</Text>
    </View>
  )
}

/** Arabesque band used behind the surah header in verse-by-verse mode. */
export function OrnateBandBackground({ width, height, p, idKey }: { width: number; height: number; p: ReaderPalette; idKey: string }) {
  if (width <= 0 || height <= 0) return null
  const id = `vb${idKey}`
  const rid = `vr${idKey}`
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <PanelPattern id={id} p={p} s={26} />
        <BandPattern id={rid} p={p} s={14} />
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill={`url(#${id})`} />
      {/* Calm the pattern so the text and buttons stay easy to read */}
      <Rect x={0} y={0} width={width} height={height} fill={p.band} opacity={0.72} />
      <Rect x={0} y={height - 16} width={width} height={14} fill={`url(#${rid})`} />
      <Path d={`M0 ${height - 17} H${width}`} stroke={p.gold} strokeWidth={1.2} />
      <Path d={`M0 ${height - 1} H${width}`} stroke={p.gold} strokeWidth={1.2} />
    </Svg>
  )
}

/** Surah name in a cusped gold-edged label. */
export function SurahNameLabel({ text, p, width = 230, height = 52, fontFamily }: { text: string; p: ReaderPalette; width?: number; height?: number; fontFamily?: string }) {
  return (
    <View style={{ width, height, alignItems: "center", justifyContent: "center" }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Path d={cuspPath(1, 1, width - 2, height - 2)} fill={p.labBg} stroke={p.gold} strokeWidth={1.6} />
        <Path d={cuspPath(6, 5, width - 12, height - 10)} fill="none" stroke={p.gold} strokeWidth={0.6} />
      </Svg>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: p.label, fontSize: 24, fontFamily, paddingHorizontal: 34 }}>{text}</Text>
    </View>
  )
}
