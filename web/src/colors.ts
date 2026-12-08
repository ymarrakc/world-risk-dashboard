// Color scales. Dark theme: a single-hue blue ramp where brighter = higher value
// (the dark end recedes into the dark surface). Values come from the validated
// reference palette in the dataviz guidelines. No party or national colors anywhere.

export const SURFACE = '#0b0f17'

// 7-step sequential ramp, low -> high
export const RAMP = ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd']

export const NO_DATA = '#2a3140'
export const INSUFFICIENT = '#5b6270'
export const NOT_SCORED = '#161b24'

// Relation arcs: categorical, validated all-pairs on the dark surface (CVD + normal-vision).
export const RELATION_COLORS: Record<string, string> = {
  sanction: '#e76624',
  embargo: '#9887ef',
  trade_dispute: '#00a888',
}
export const CONFLICT_COLOR = '#d28e05'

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

export function colorFor(value: number | null | undefined, bins: Bins): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_DATA
  return RAMP[Math.min(binIndex(value, bins), RAMP.length - 1)]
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
