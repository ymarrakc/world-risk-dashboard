// US states (information only; never part of the country risk score). Types and pure helpers, unit-tested.
// The data file is fetched only when the United States is opened (or a linked commodity asks for it).
import { CONTEXT_RAMP } from './colors'

export interface StateValue { value: number; year?: number; period?: string }
export interface UsState {
  name: string; usps: string; fips: string
  values: Record<string, StateValue | null>
  series: Record<string, [number | string, number][]>
  ranks: Record<string, number>
}
export interface StateMeasure { id: string; label: string; unit: string; source: string; help: string; period: number | string | null }
export interface UsStatesFile {
  informational_only: true; built: string; note: string
  sources: Record<string, { source: string; url: string; license: string; as_of: string }>
  measures: StateMeasure[]
  commodity_link: Record<string, { measure: string; label: string }>
  shares: Record<string, { year: number | string | null; total_of_states: number; top: { id: string; share: number }[] }>
  ranking_note: string
  not_available: string[]
  states: Record<string, UsState>
}

export const US_STATES_URL = 'data/us_states.json'
let cache: Promise<UsStatesFile> | null = null
/** Lazy, single fetch (never in the main bundle or at start-up). */
export function loadUsStates(base: string, fetcher: typeof fetch = fetch): Promise<UsStatesFile> {
  if (!cache) cache = fetcher(`${base}${US_STATES_URL}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<UsStatesFile> })
    .catch((e) => { cache = null; throw e })
  return cache
}
export const resetUsStatesCache = () => { cache = null }

/** A state's value for the measure's common period (the period the map, ranks and shares use), else null. */
export function currentValue(file: UsStatesFile, st: UsState, id: string): number | null {
  const period = file.measures.find((x) => x.id === id)?.period ?? file.shares[id]?.year // map measures, or the share series (corn, …)
  const v = st.values[id]
  if (!v || period == null) return null
  return (v.year ?? v.period) === period ? v.value : null
}

/** Six quantile breaks (seven color bins) over the 50 states' values for the common period; DC is colored but not used for the breaks. */
export function stateBreaks(file: UsStatesFile, id: string): number[] {
  const vals = Object.entries(file.states).filter(([k]) => k !== 'US-DC').map(([, s]) => currentValue(file, s, id))
    .filter((v): v is number => v != null).sort((a, b) => a - b)
  if (!vals.length) return []
  return [1, 2, 3, 4, 5, 6].map((i) => vals[Math.min(vals.length - 1, Math.floor((i / 7) * vals.length))])
}
export function stateColor(v: number | null, breaks: number[], none: string): string {
  if (v == null || !breaks.length) return none
  return CONTEXT_RAMP[breaks.filter((b) => v >= b).length]
}

export function fmtStateValue(v: number | null | undefined, unit: string): string {
  if (v == null) return 'no data'
  if (unit === '%') return `${v.toFixed(1)}%`
  if (unit === 'people') return v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1000)}K`
  if (unit === 'US$ million') return v >= 1e6 ? `$${(v / 1e6).toFixed(2)}T` : v >= 1000 ? `$${(v / 1000).toFixed(1)}B` : `$${v.toFixed(0)}M`
  if (unit === 'US$') return `$${Math.round(v).toLocaleString('en-US')}`
  return `${v}`
}

/** For a commodity the app tracks (crude oil, natural gas, maize, soybeans, wheat): the top states and their share of the US. */
export function commodityStates(file: UsStatesFile, commodityId: string, n = 5) {
  const link = file.commodity_link[commodityId]
  if (!link) return null
  const sh = file.shares[link.measure]
  if (!sh) return null
  return { label: link.label, year: sh.year, rows: sh.top.slice(0, n).map((r) => ({ id: r.id, name: file.states[r.id]?.name ?? r.id, share: r.share })) }
}

/** Monthly "2026-11" -> 2026.833 for the year-based trend chart; years pass through. */
export const toYear = (p: number | string): number => {
  if (typeof p === 'number') return p
  const [y, m] = p.split('-').map(Number)
  return +(y + (m - 1) / 12).toFixed(3)
}
