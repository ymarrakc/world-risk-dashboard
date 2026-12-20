// Currencies panel (information only: never part of the risk score, the pillars, the weights or any color measure).
// Types and pure helpers, unit-tested in fx.test.ts. The data file is fetched only when the Currencies panel is opened
// or a country is opened (for the one-line ECB rate); it is never in the main bundle.
import { createContext } from 'react'
import { CONTEXT_RAMP } from './colors'

export type Base = 'USD' | 'EUR'
export type ChangeKey = 'd1' | 'm1' | 'ytd' | 'y1'
export type FxChanges = Record<ChangeKey, number | null>
export const CHANGE_KEYS: { key: ChangeKey; label: string; long: string }[] = [
  { key: 'd1', label: '1D', long: 'since the previous ECB business day' },
  { key: 'm1', label: '1M', long: 'over one calendar month' },
  { key: 'ytd', label: 'YTD', long: 'since the last ECB rate of the previous year' },
  { key: 'y1', label: '1Y', long: 'over one calendar year' },
]

export interface FxRow {
  code: string; name: string
  countries: string[]; main: string | null; other_users?: string[]
  rate_usd: number; rate_eur: number
  changes_usd: FxChanges; changes_eur: FxChanges
  na_usd: Partial<Record<ChangeKey, string>>; na_eur: Partial<Record<ChangeKey, string>>
  spark_dates: string[]; spark_usd: number[]; spark_eur: number[]
  as_of: string; source: string; stale: boolean
}
export interface ReerEconomy { economy: string; ref_area: string; value: number; month: string; change_1y_pct: number | null; base_month: string; na_reason: string | null }
export interface FxFile {
  as_of: string; fetched_at: string; provider: string; source: string; source_url: string; terms_url: string; note: string
  eur_usd: number; stale: boolean
  currencies: FxRow[]
  bis_reer: { economies: Record<string, ReerEconomy>; unmapped: Record<string, string>; source: string; source_url: string; terms_url: string; as_of: string; stale: boolean; meaning: string }
  cofer: { quarter: string; shares: Record<string, number>; unallocated: { quarter: string; value: number } | null; source: string; source_url: string; as_of: string; stale: boolean; meaning: string }
}

export const FX_URL = 'data/fx/fx.json'
let cache: Promise<FxFile> | null = null
/** Lazy, single fetch (never in the main bundle or at start-up). */
export function loadFx(base: string, fetcher: typeof fetch = fetch): Promise<FxFile> {
  if (!cache) cache = fetcher(`${base}${FX_URL}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<FxFile> })
    .catch((e) => { cache = null; throw e })
  return cache
}
export const resetFxCache = () => { cache = null }

/** The loaded file, for the country panel's one-line ECB rate (null until loaded). */
export const FxContext = createContext<FxFile | null>(null)

// ---- the table ------------------------------------------------------------------------------------------------------
/** The base currency is the reference, so it has no row of its own. */
export const rowsForBase = (doc: FxFile, base: Base): FxRow[] => doc.currencies.filter((r) => r.code !== base)

/** Units of the currency per 1 unit of the base. The file stores both quotes; the EUR quote is the USD quote times
 *  EUR/USD (USD per euro). Equivalent to "USD base divided by the inverse quote", e.g. per-unit value in EUR =
 *  per-unit value in USD divided by EUR/USD. */
export const rateInBase = (row: Pick<FxRow, 'rate_usd'>, eurUsd: number, base: Base): number => (base === 'EUR' ? row.rate_usd * eurUsd : row.rate_usd)
export const changesInBase = (row: FxRow, base: Base): FxChanges => (base === 'EUR' ? row.changes_eur : row.changes_usd)
export const naInBase = (row: FxRow, base: Base) => (base === 'EUR' ? row.na_eur : row.na_usd)
export const sparkInBase = (row: FxRow, base: Base): number[] => (base === 'EUR' ? row.spark_eur : row.spark_usd)

export type SortKey = 'code' | 'name' | ChangeKey | 'rate'
export type SortDir = 'asc' | 'desc'
/** Sort by any column; a missing value (null) always goes last, whichever way the column is sorted. */
export function sortRows(rows: FxRow[], key: SortKey, dir: SortDir, base: Base, eurUsd: number): FxRow[] {
  const val = (r: FxRow): number | string | null => key === 'code' ? r.code : key === 'name' ? r.name
    : key === 'rate' ? rateInBase(r, eurUsd, base) : changesInBase(r, base)[key]
  const sgn = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b)
    if (x == null && y == null) return a.code.localeCompare(b.code)
    if (x == null) return 1
    if (y == null) return -1
    const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
    return c === 0 ? a.code.localeCompare(b.code) : sgn * c
  })
}

// ---- display ---------------------------------------------------------------------------------------------------------
export const NOT_AVAILABLE = 'not available'
/** Gains and losses use two steps of the app's neutral context ramp (never red/green); the triangle carries the sign too. */
export const GAIN_COLOR = CONTEXT_RAMP[5]
export const LOSS_COLOR = CONTEXT_RAMP[2]
export interface ChangeText { text: string; tri: '▲' | '▼' | '•' | ''; tone: 'gain' | 'loss' | 'flat' | 'na'; label: string }
/** Change shown to two decimals; the sign is a triangle as well as a plus/minus, so it reads without color.
 *  A value that rounds to 0.00 is "flat" (a dot), not a gain or a loss. null = not available. */
export function changeText(pct: number | null | undefined, reason?: string): ChangeText {
  if (pct == null || !Number.isFinite(pct)) return { text: NOT_AVAILABLE, tri: '', tone: 'na', label: reason ? `${NOT_AVAILABLE}: ${reason}` : NOT_AVAILABLE }
  const r = Math.round(Math.abs(pct) * 100) / 100
  if (r === 0) return { text: '0.00%', tri: '•', tone: 'flat', label: 'unchanged' }
  const up = pct > 0
  return { text: `${up ? '+' : '−'}${r.toFixed(2)}%`, tri: up ? '▲' : '▼', tone: up ? 'gain' : 'loss', label: up ? 'currency gained' : 'currency lost value' }
}
export const toneColor = (t: ChangeText['tone']) => (t === 'gain' ? GAIN_COLOR : t === 'loss' ? LOSS_COLOR : undefined)

/** Rate with sensible digits: 4 significant digits, at most 6 decimals. */
export function rateText(x: number): string {
  if (!Number.isFinite(x)) return NOT_AVAILABLE
  if (x >= 1000) return Math.round(x).toLocaleString('en-US')
  if (x >= 100) return x.toFixed(2)
  if (x >= 10) return x.toFixed(3)
  if (x >= 1) return x.toFixed(4)
  return x.toFixed(5)
}

/** Polyline points for a small SVG sparkline (y flipped; a flat series sits in the middle). */
export function sparkPoints(values: number[], w: number, h: number, pad = 2): string {
  const v = values.filter((x) => Number.isFinite(x))
  if (v.length < 2) return ''
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo
  return v.map((x, i) => `${(pad + (i * (w - 2 * pad)) / (v.length - 1)).toFixed(1)},${(span === 0 ? h / 2 : pad + (1 - (x - lo) / span) * (h - 2 * pad)).toFixed(1)}`).join(' ')
}

// ---- staleness (flags, never hidden): rates > 7 days, REER > 3 months, COFER > 2 quarters --------------------------------
export const RATE_STALE_DAYS = 7, REER_STALE_MONTHS = 3, COFER_STALE_QUARTERS = 2
// whole calendar days, like the pipeline (a rate from 7 days ago is not stale at noon)
export const rateStale = (asOf: string, now: Date) => (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000 > RATE_STALE_DAYS
export const reerStale = (month: string, now: Date) => (now.getUTCFullYear() * 12 + now.getUTCMonth() + 1) - (Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))) > REER_STALE_MONTHS
export const coferStale = (quarter: string, now: Date) => (now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3) + 1) - (Number(quarter.slice(0, 4)) * 4 + Number(quarter.slice(-1))) > COFER_STALE_QUARTERS
/** How many of the three FX datasets are stale today; added to the footer's stale count once the file is loaded. */
export function fxStale(doc: FxFile | null, now: Date = new Date()): { stale: number; total: number; which: string[] } {
  if (!doc) return { stale: 0, total: 0, which: [] }
  const which = [rateStale(doc.as_of, now) && 'ECB rates', reerStale(doc.bis_reer.as_of, now) && 'BIS REER', coferStale(doc.cofer.quarter, now) && 'IMF COFER'].filter(Boolean) as string[]
  return { stale: which.length, total: 3, which }
}

// ---- country panel and context cards ---------------------------------------------------------------------------------
/** The ECB row for a country: its own currency (not the dollar, which has no rate to track), or the euro. */
export function ecbRowFor(doc: FxFile | null, iso3: string): FxRow | null {
  if (!doc) return null
  const row = doc.currencies.find((r) => r.countries.includes(iso3))
  return row && row.code !== 'USD' ? row : null
}

/** "REER 1-year change: +1.31% (2026-11)", or a plain statement that it is not available (with the reason). */
export function reerLine(doc: FxFile, iso3: string): { text: string; covered: boolean } {
  const e = doc.bis_reer.economies[iso3]
  if (!e) return { text: 'not covered by the BIS (64 economies)', covered: false }
  const ch = changeText(e.change_1y_pct, e.na_reason ?? undefined)
  return { text: ch.tone === 'na' ? `REER 1-year change: ${ch.label} (${e.month})` : `REER 1-year change: ${ch.text} (${e.month})`, covered: true }
}

/** COFER bar list: USD, EUR, JPY, GBP, CNY, then the rest together (AUD, CAD, CHF and "other currencies"). */
export function coferBars(doc: FxFile): { label: string; value: number; note?: string }[] {
  const s = doc.cofer.shares
  const named = ['USD', 'EUR', 'JPY', 'GBP', 'CNY'].filter((k) => k in s).map((k) => ({ label: k, value: s[k] }))
  const rest = ['AUD', 'CAD', 'CHF', 'OTHER'].filter((k) => k in s)
  return [...named, { label: 'Others', value: rest.reduce((a, k) => a + s[k], 0), note: 'AUD, CAD, CHF and other currencies' }]
}
