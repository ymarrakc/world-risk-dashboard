// Commodities feature (informational only: never part of the score). Types, lazy loaders, color scale, ranks.
import { NO_DATA } from './colors'

export interface Ranked { iso3: string; value: number; share: number | null; rank: number }
export interface CommodityDoc {
  id: string; label: string; unit: string; informational_only: true
  production: { source: string; source_url: string; license: string; year: number; world_total: number | null; rows: Ranked[]
    withheld: { iso3: string; value_text: string }[]; note?: string }
  trade: { source: string; source_url: string; license: string; year: number; hs6: number[]; basis: string
    exporters: Ranked[]; importers: Ranked[]; net_status: Record<string, 'net exporter' | 'net importer'> }
}
export interface RentPoint { value: number; year: number; stale: boolean; history: [number, number][] }
export interface CommodityProfile {
  exports: { year: number; total_usd_thousand: number; top5: { hs: string; class: string; share: number }[]
    classes: Record<string, number>; commodity_share: number; dependent: boolean; hhi: number; hhi_label: string } | null
  rents: Record<'total' | 'oil' | 'gas' | 'coal' | 'minerals' | 'forest', RentPoint> | null
  top10_producer: { commodity: string; label: string; rank: number; share: number; year: number; source: string }[]
}
export interface ProfilesFile {
  informational_only: true; note: string; built: string
  sources: {
    exports: { source: string; source_url: string; license: string; year: number; classes: string; dependence_threshold: number; hhi: string }
    rents: { source: string; source_url: string; license: string; codes: Record<string, { code: string; as_of: string }> }
    production: { id: string; label: string; year: number; source: string; source_url: string; license: string }[]
  }
  commodities: { id: string; label: string; unit: string; year: number; source: string; source_url: string; license: string; producers: number }[]
  countries: Record<string, CommodityProfile>
}

const base = () => `${import.meta.env?.BASE_URL ?? '/'}data/commodities/`
const cache = new Map<string, Promise<unknown>>()
function get<T>(file: string): Promise<T> {
  if (!cache.has(file)) cache.set(file, fetch(base() + file).then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json() }))
  return cache.get(file) as Promise<T>
}
export const loadProfiles = () => get<ProfilesFile>('profiles.json')
export const loadCommodity = (id: string) => get<CommodityDoc>(`${id}.json`)

/** Sequential violet ramp (checked: OKLab lightness monotone, steps ≥ 0.05, darkest 2.3:1 on the dark surface);
 *  distinct from the yellow→red risk ramp and the teal trade fill. Bins of world share of production. */
export const COMMODITY_RAMP = ['#4d4580', '#5a5199', '#6a5eb2', '#7c6fc8', '#9182d8', '#aa9be5', '#cbbdf2']
export const COMMODITY_BREAKS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.25] // fractions of world output
export const COMMODITY_NONE = NO_DATA

export function commodityColor(share: number | null | undefined): string {
  if (share == null || !Number.isFinite(share) || share <= 0) return COMMODITY_NONE
  let i = 0
  while (i < COMMODITY_BREAKS.length && share >= COMMODITY_BREAKS[i]) i++
  return COMMODITY_RAMP[i]
}
export function commodityBinLabels(): string[] {
  const p = (x: number) => `${+(x * 100).toFixed(1)}%`
  const b = COMMODITY_BREAKS
  return [`< ${p(b[0])}`, ...b.slice(0, -1).map((x, i) => `${p(x)}–${p(b[i + 1])}`), `≥ ${p(b[b.length - 1])}`]
}

export const shareMap = (doc: CommodityDoc | null) => new Map((doc?.production.rows ?? []).map((r) => [r.iso3, r]))

export function pctText(x: number | null | undefined): string {
  if (x == null) return 'no data'
  const v = x * 100
  return v >= 10 ? `${v.toFixed(0)}%` : v >= 1 ? `${v.toFixed(1)}%` : v >= 0.1 ? `${v.toFixed(2)}%` : '< 0.1%'
}

/** Rank among countries with a value, rank 1 = least risky = LOWEST value (lower concentration, lower commodity
 *  share, lower rents), consistent with the rest of the app. Ties share the rank. */
export function rankLowest(values: (number | null | undefined)[], v: number): { rank: number; n: number; tied: number } {
  const xs = values.filter((x): x is number => x != null && Number.isFinite(x))
  return { rank: 1 + xs.filter((x) => x < v).length, n: xs.length, tied: xs.filter((x) => x === v).length - 1 }
}

/** HHI band in words. It describes how exports are spread over product groups (HS chapters), not how safe they are: a
 *  country can export many product groups that are all commodities. Same thresholds as the data (profiles.json). */
export function hhiLabelText(label: string | null | undefined): string {
  return label === 'diversified' ? 'spread across many product groups (HHI < 0.15)' : label === 'moderate' ? 'moderately concentrated (HHI 0.15–0.25)'
    : label === 'concentrated' ? 'concentrated in few product groups (HHI > 0.25)' : 'no data'
}

/** Relative position: the share (0–100) of the OTHER countries with data whose value is strictly lower. Ties do not count
 *  as lower; missing values are left out. Null when the country has no value or no other country has one. */
export function sharePercentile(values: (number | null | undefined)[], v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v)) return null
  const xs = values.filter((x): x is number => x != null && Number.isFinite(x))
  const others = xs.length - 1 // the country itself is in the list once
  if (others < 1) return null
  return (100 * xs.filter((x) => x < v).length) / others
}

/** UNCTAD's cutoff for commodity dependence: commodities above 60% of merchandise exports (shown as a reference only). */
export const UNCTAD_CUTOFF = 0.6
/** Countries above the cutoff, counted from the data. */
export function aboveCutoff(values: (number | null | undefined)[], cutoff = UNCTAD_CUTOFF): { above: number; n: number } {
  const xs = values.filter((x): x is number => x != null && Number.isFinite(x))
  return { above: xs.filter((x) => x > cutoff).length, n: xs.length }
}

/** Judgment call (METHODOLOGY section 13): below US$250M of merchandise exports a few shipments can move the shares. */
export const SMALL_EXPORTER_USD = 250e6
export function usdShort(usd: number): string {
  return usd >= 1e9 ? `$${(usd / 1e9).toFixed(1)}B` : usd >= 10e6 ? `$${Math.round(usd / 1e6)}M` : `$${(usd / 1e6).toFixed(1)}M`
}

type Exports = NonNullable<CommodityProfile['exports']>
/** Plain notes under the export figures; each appears only when its condition holds. */
export function exportNotes(ex: Exports | null | undefined): { mixed: string | null; small: string | null; ships: string | null } {
  if (!ex) return { mixed: null, small: null, ships: null }
  const usd = ex.total_usd_thousand * 1000
  const ship = ex.top5.find((x) => x.hs === '89' && x.share >= 0.1)
  return {
    mixed: ex.commodity_share > UNCTAD_CUTOFF && ex.hhi < 0.15 ? 'Mostly commodities, but spread across several kinds.' : null,
    small: usd < SMALL_EXPORTER_USD ? `Small exporter (${usdShort(usd)} in ${ex.year}): a few shipments can change these shares.` : null,
    ships: ship ? 'Ships (HS 89) are a large share here: trade in ships can reflect vessel sales or registration rather than local production.' : null,
  }
}
