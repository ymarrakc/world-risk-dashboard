// Which countries a chokepoint scenario has an estimate for, and what to show when it has none. "Not estimated" is never 0.
// The exposure math stays in disruption.ts (unchanged); show its numbers for a country only through scenarioExposure() or
// rankEstimated(). Pure, unit-tested helpers (coverage.test.ts); never part of the risk score.
import { exposureOf, topClasses, type ExposureFile, type ExposureResult } from './disruption'

/** Which countries have NO estimate per chokepoint, and why (data/disruption/coverage.json). Not estimated is never 0. */
export interface CoverageRow { iso3: string; kind: 'coast' | 'not_placed'; reason: string
  /** the route rules count ALL its sea trade with the other side as passing (the UAE at Hormuz), so a model that uses them overstates it */
  in_route_group?: true }
export interface CoverageFile {
  informational_only: true; as_of: string; source: string; source_url: string; license: string; note: string
  phrases: Record<string, string>; chokepoints: Record<string, { rule: string; not_estimated: CoverageRow[] }>
}
export type ExposureStatus = 'estimated' | 'not_estimated' | 'no_data'
export interface ScenarioExposure {
  iso3: string; status: ExposureStatus
  /** set only when the status is 'estimated' */
  result: ExposureResult | null
  /** not_estimated: why, e.g. "has coasts on both sides of the Strait of Hormuz (…)" */
  reason: string
  /** not_estimated: the part that does have an estimate, e.g. "at least 4.7% through the Strait of Hormuz" ('' when none) */
  atLeast: string
}

/** Shown instead of any share when coverage.json can't be loaded: without it a share could be a wrong "0%". */
export const COVERAGE_FAILED = 'The list of countries without an estimate could not be loaded, so no shares are shown. Reload the page to try again.'

let coverageP: Promise<CoverageFile> | null = null
/** Lazy, single fetch; a failed fetch is not cached. */
export function loadCoverage(base: string): Promise<CoverageFile> {
  return (coverageP ??= fetch(`${base}data/disruption/coverage.json`)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<CoverageFile> })
    .catch((e) => { coverageP = null; throw e }))
}

export const coverageRow = (cov: CoverageFile, id: string, iso3: string) => cov.chokepoints[id]?.not_estimated.find((r) => r.iso3 === iso3)
/** Contagion keeps its numbers for these countries: say which way they are off. */
export const contagionBias = (r: CoverageRow) => (r.in_route_group ? 'Its impact may be overstated: the model counts all its sea trade as passing' : 'Its impact is understated')
/** The chokepoints a country has no estimate for. */
export const uncovered = (cov: CoverageFile | null, iso3: string | null): string[] =>
  (cov && iso3 ? Object.keys(cov.chokepoints).filter((id) => coverageRow(cov, id, iso3)) : [])
const orList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`)
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
export const sharePct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

/**
 * One country in one scenario. exposureOf() keeps its numbers; this says whether that number may be shown:
 * 'not_estimated' when a disrupted chokepoint has estimates, but none for this country; 'no_data' when it has no trade data.
 * A chokepoint without estimates for ANY country (Panama) is left out, and leftOutNote() says so; alone it stays not estimated.
 */
export function scenarioExposure(file: ExposureFile, cov: CoverageFile, cp: Record<string, number>, iso3: string): ScenarioExposure {
  const c = file.countries[iso3]
  if (!c || !(c.total > 0)) return { iso3, status: 'no_data', result: null, reason: '', atLeast: '' }
  const all = Object.keys(cp).filter((id) => cp[id] > 0), some = all.filter((id) => !file.not_estimated[id])
  const on = some.length ? some : all
  const phrase = (id: string) => cov.phrases[id] ?? id
  const coast: string[] = [], unplaced: string[] = [], nobody: string[] = [], known: string[] = []
  for (const id of on) {
    const row = coverageRow(cov, id, iso3)
    if (file.not_estimated[id]) nobody.push(phrase(id))
    else if (row?.kind === 'coast') coast.push(row.reason)
    else if (row) unplaced.push(phrase(id))
    else known.push(id)
  }
  if (known.length === on.length) return { iso3, status: 'estimated', result: exposureOf(c, Object.fromEntries(on.map((id) => [id, cp[id]])), iso3), reason: '', atLeast: '' }
  const reason = [...coast,
    ...(unplaced.length ? [`the route rules don't place it on either side of ${orList(unplaced)}`] : []),
    ...(nobody.length ? [`${andList(nobody)} ${nobody.length > 1 ? 'have' : 'has'} no estimate for any country`] : [])].join('; ')
  const part = exposureOf(c, Object.fromEntries(known.map((id) => [id, cp[id]])), iso3)
  const via = known.filter((id) => exposureOf(c, { [id]: cp[id] }).value > 0)
  const atLeast = part.share >= 0.0005 ? `at least ${sharePct(part.share)} through ${andList(via.map(phrase))}` : '' // below 0.05% it would read "0.0%"
  return { iso3, status: 'not_estimated', result: null, reason, atLeast }
}

/** "Panama is not estimated. These figures leave it out." for a scenario that mixes chokepoints with and without estimates ('' otherwise). */
export function leftOutNote(file: ExposureFile, cov: CoverageFile, cp: Record<string, number>): string {
  const on = Object.keys(cp).filter((id) => cp[id] > 0), out = on.filter((id) => file.not_estimated[id])
  if (!out.length || out.length === on.length) return ''
  const names = andList(out.map((id) => (id === 'panama' ? 'Panama' : cov.phrases[id] ?? id)))
  return `${names.charAt(0).toUpperCase()}${names.slice(1)} ${out.length > 1 ? 'are' : 'is'} not estimated. These figures leave ${out.length > 1 ? 'them' : 'it'} out.`
}

/** Estimated countries with exposed trade, most exposed first (not-estimated countries are never ranked). */
export function rankEstimated(file: ExposureFile, cov: CoverageFile, cp: Record<string, number>): ExposureResult[] {
  return Object.keys(file.countries).map((iso) => scenarioExposure(file, cov, cp, iso).result).filter((r): r is ExposureResult => !!r && r.value > 0)
    .sort((a, b) => b.share - a.share || b.value - a.value)
}
/** The countries a scenario has no estimate for (countries without any trade data are not in it). */
export const unestimated = (file: ExposureFile, cov: CoverageFile, cp: Record<string, number>): ScenarioExposure[] =>
  Object.keys(file.countries).map((iso) => scenarioExposure(file, cov, cp, iso)).filter((x) => x.status === 'not_estimated')

/** "Not estimated" list for a panel: countries with the same reason and no known part share one line. */
export function groupUnestimated(rows: ScenarioExposure[]): { reason: string; items: ScenarioExposure[] }[] {
  const m = new Map<string, ScenarioExposure[]>()
  for (const r of rows) { const g = m.get(r.reason); if (g) g.push(r); else m.set(r.reason, [r]) }
  return [...m].map(([reason, items]) => ({ reason, items })).sort((a, b) => a.items.length - b.items.length)
}

/** The second half of the globe tooltip's first line, without the country name. */
export function exposureText(x: ScenarioExposure): string {
  if (x.status === 'no_data') return 'no data'
  if (x.status === 'not_estimated') return `Not estimated: ${x.reason}${x.atLeast ? `; ${x.atLeast}` : ''}`
  const r = x.result!
  return r.value > 0 ? `${(r.share * 100).toFixed(1)}% of its 2024 goods trade through the disrupted chokepoints (US$ ${(r.value / 1000).toFixed(1)}B)`
    : 'no trade assigned to the disrupted chokepoints'
}

// ---------- CSV ----------
export const CSV_HEADER = ['part', 'iso3', 'country', 'share_pct', 'value_usd_m', 'total_trade_usd_m', 'after_usd_m', 'isolated', 'goods_usd_m', 'status']
/** Chokepoint rows of the export: the ranked countries, then the not-estimated ones with an EMPTY share and value. */
export function exposureCsvRows(file: ExposureFile, cov: CoverageFile, cp: Record<string, number>, nameOf: (iso3: string) => string): (string | number | null)[][] {
  return [
    ...rankEstimated(file, cov, cp).map((r) => ['chokepoints', r.iso3, nameOf(r.iso3), +(r.share * 100).toFixed(2), +r.value.toFixed(1), +r.total.toFixed(1), null, null,
      topClasses(r, 5).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('; '), 'estimated']),
    ...unestimated(file, cov, cp).map((x) => ['chokepoints', x.iso3, nameOf(x.iso3), null, null, +file.countries[x.iso3].total.toFixed(1), null, null, null, 'not_estimated']),
  ]
}
