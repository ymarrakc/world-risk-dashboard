// Color scales (dark theme). No party or national colors anywhere.
//  - RISK_RAMP (yellow -> orange -> red -> dark red) for everything risk-oriented: the
//    least risky countries are the brightest, so they stay clearly visible on the dark globe.
//  - CONTEXT_RAMP (blue -> teal) for context-only measures, so a reader can tell at a glance
//    that the map is not showing risk.
// Both are checked in colors.test.ts: lightness strictly monotonic, and every adjacent pair
// separated in OKLab under normal vision and simulated protan/deutan/tritan vision
// (risk >= 8, context >= 7 ΔE×100; values on hover + legend ticks are the secondary encoding).

export const SURFACE = '#0b0f17'
export const GLOBE = '#0f1a2b'

// 7-step sequential ramps, low -> high
export const RISK_RAMP = ['#fff5b8', '#fdd863', '#fdae3b', '#f6772a', '#e3411f', '#c01a1f', '#8f0a1e']
export const CONTEXT_RAMP = ['#534a9c', '#4d6ab7', '#458bcb', '#42abd8', '#52cae0', '#74e7e4', '#a0ffe7']
/** @deprecated kept as an alias: the risk ramp */
export const RAMP = RISK_RAMP
export type RampId = 'risk' | 'risk_reversed' | 'context'

export function rampOf(id: RampId): string[] {
  if (id === 'context') return CONTEXT_RAMP
  if (id === 'risk_reversed') return [...RISK_RAMP].reverse()
  return RISK_RAMP
}

export const NO_DATA = '#2a3140'
export const INSUFFICIENT = '#5b6270'
export const NOT_SCORED = '#161b24'

// Relations view (Phase 5): one categorical hue per relation type, checked all-pairs (with the
// "none" grey and the selected-country white) under normal and simulated color-blind vision.
// Direction: full color = imposed / brought BY the selected country; darker shade = ON it.
export const RELATION_COLORS: Record<string, string> = {
  armed_conflict: '#e8384f',
  sanction: '#fdb022',
  embargo: '#8b7cf6',
  trade_dispute: '#14b8c4',
}
export const RELATION_NONE = '#3a4252'
export const RELATION_SELF = '#f2f2f2'
/** fill under the relation stripes (Stage 1.4): neutral, slightly lighter than "none recorded" */
export const RELATION_RELATED = '#4a5468'
export function relationShade(kind: string, dir: 'by' | 'on' | 'both' | 'mutual'): string {
  const c = RELATION_COLORS[kind] ?? RELATION_NONE
  return dir === 'on' ? mix(c, SURFACE, 0.5) : c
}
// Magenta: distinct from every step of both ramps for all tested color visions (colors.test.ts).
export const CONFLICT_COLOR = '#e040fb'

export interface Bins {
  /** upper-exclusive thresholds between bins; length RAMP.length - 1 */
  breaks: number[]
  min: number
  max: number
  kind: 'linear' | 'quantile'
}

/** Equal-width bins on a fixed domain (used for 0–100 scores). */
export function linearBins(min: number, max: number, n = RAMP.length): Bins {
  const step = (max - min) / n
  return { breaks: Array.from({ length: n - 1 }, (_, i) => min + step * (i + 1)), min, max, kind: 'linear' }
}

/** Quantile bins: each color holds ~the same number of countries, so outliers
 *  (hyperinflation, war-time growth swings) cannot wash the map into one color. */
export function quantileBins(values: number[], n = RAMP.length): Bins {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return { breaks: [], min: 0, max: 0, kind: 'quantile' }
  const breaks: number[] = []
  for (let i = 1; i < n; i++) {
    const pos = (v.length - 1) * (i / n)
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    breaks.push(v[lo] + (v[hi] - v[lo]) * (pos - lo))
  }
  return { breaks, min: v[0], max: v[v.length - 1], kind: 'quantile' }
}

export function binIndex(value: number, bins: Bins): number {
  let i = 0
  while (i < bins.breaks.length && value >= bins.breaks[i]) i++
  return i
}

export function colorFor(value: number | null | undefined, bins: Bins, ramp: string[] = RISK_RAMP): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA
  return ramp[Math.min(binIndex(value, bins), ramp.length - 1)]
}

// ---- color interpolation for smooth recoloring ----
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0')
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`
}

// ---------- Phase 3: regional population density (people per km²) ----------
// Fixed log-like breaks, so the US and Canada are read on the same scale. Uses the context
// ramp: density is context, not risk.
export const DENSITY_BREAKS = [1, 5, 10, 25, 50, 100]
export const DENSITY_BINS: Bins = { breaks: DENSITY_BREAKS, min: 0, max: Infinity, kind: 'linear' }
export function densityColor(value: number | null | undefined): string {
  return colorFor(value, DENSITY_BINS, CONTEXT_RAMP)
}
/** Plain mode: regions keep the country's color, alternating a slight shade so borders read. */
export function plainRegionColor(base: string, i: number): string {
  return i % 2 ? mix(base, '#000000', 0.12) : base
}

/** '#rrggbb' + alpha -> 'rgba(r,g,b,a)' (fade-in of the focus layers). */
export function withAlpha(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a.toFixed(3)})`
}
