// Replays: real past disruptions, observed data next to the what-if estimate. Information only: never part of the risk
// score or the Disruption math. Types and pure helpers, unit-tested in replays.test.ts. The data file is fetched only
// when the Replays list is opened or a ?replay= link is loaded.
import { decodeScenario, encodeScenario, EMPTY, type Scenario } from './disruption'

export interface ReplaySource { url: string; title: string; as_of: string; last_resort?: boolean }
export interface Window { from: string | null; to: string | null; mean: number | null; days_with_data: number; label?: string; days?: number }
export interface ShipFigure { baseline: Window; event: Window; change_pct: number | null }
export interface ShipSeries { name: string; portname: string; n_total: (number | null)[]; capacity_dwt: (number | null)[]; gaps: string[]; fetched_at: string }
export interface ShipObserved {
  kind: 'portwatch'; from: string; to: string; dates: string[]; series: Record<string, ShipSeries>
  source: string; source_url: string; license: string; dataset: string; unit: string; window_before_days: number; window_after_days: number
}
export interface GasRow { month: string; russia: number | null; ukraine_belarus: number | null; total: number | null; intra_eu: number; extra_eu: number | null; intra_missing: number }
export interface GasObserved {
  kind: 'eurostat_gas'; months: string[]; eu27: GasRow[]; partner_note: string; source: string; source_url: string; license: string
  unit: string; denominator: string; fetched_at: string; eurostat_updated?: string
}
export interface Replay {
  id: string; title: string; start: string; end: string | null; summary: string; summary_source: string; sources: ReplaySource[]
  scenario: string | null; scenario_label: string | null; model_assumption: string; caveat?: string; period_note?: string
  observed: { kind: 'portwatch'; chokepoints: string[]; headline: string } | { kind: 'eurostat_gas'; from: string; to: string }
  observed_data: ShipObserved | GasObserved
  figures: Record<string, ShipFigure> | { same_month: { month: string; '2021': number | null; '2022': number | null; '2023': number | null }[] }
}
export interface ReplaysFile { informational_only: true; generated_at: string; portwatch_latest: string; curated_as_of: string; note: string; replays: Replay[] }

export const REPLAYS_URL = 'data/replays/replays.json'
let cache: Promise<ReplaysFile> | null = null
/** Lazy, single fetch; a failed fetch is not cached. */
export function loadReplays(base: string, fetcher: typeof fetch = fetch): Promise<ReplaysFile> {
  if (!cache) cache = fetcher(`${base}${REPLAYS_URL}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<ReplaysFile> })
    .catch((e) => { cache = null; throw e })
  return cache
}
export const resetReplaysCache = () => { cache = null }

// ---- URL: ?replay=ever_given --------------------------------------------------------------------------------------
const ID = /^[a-z0-9_]{1,40}$/
export const readReplay = (search: string): string => { const v = new URLSearchParams(search).get('replay') ?? ''; return ID.test(v) ? v : '' }
/** Set or remove ?replay= (and the replay's ?scn=), keeping every other parameter. */
export function withReplay(search: string, id: string, scenario: Scenario | null): string {
  const p = new URLSearchParams(search)
  if (id) p.set('replay', id); else p.delete('replay')
  const q = scenario ? encodeScenario(scenario) : ''
  if (q) p.set('scn', q); else p.delete('scn')
  const s = p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%7E/g, '~')
  return s ? `?${s}` : ''
}
/** The link that reopens a replay in a fresh page (only ?replay=; the scenario follows from the replay). */
export const replayLink = (origin: string, pathname: string, id: string) => `${origin}${pathname}?replay=${id}`

// ---- the model half ------------------------------------------------------------------------------------------------
/** The replay's model scenario through the existing decoder (EMPTY when the replay has none). */
export const replayScenario = (r: Pick<Replay, 'scenario'>): Scenario => (r.scenario ? decodeScenario(r.scenario) : { ...EMPTY })
/** True when the current scenario is still the replay's (a manual change in Scenarios ends the replay). */
export const scenarioMatches = (r: Pick<Replay, 'scenario'>, s: Scenario) => encodeScenario(replayScenario(r)) === encodeScenario(s)

// ---- words -------------------------------------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const fmtDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
export function replayDates(r: Pick<Replay, 'start' | 'end' | 'observed'>): string {
  if (r.observed.kind === 'eurostat_gas') return `${r.start.slice(0, 4)} (compared with 2021 and 2023)`
  return r.end ? `${fmtDate(r.start)} – ${fmtDate(r.end)}` : `from ${fmtDate(r.start)}, ongoing`
}

/** Caption for the globe: whether the map is the model estimate, the risk score (no country estimate), or nothing modelled. */
export function replayCaption(r: Pick<Replay, 'title' | 'start' | 'end' | 'observed' | 'scenario'>, mapEstimated: boolean): string {
  if (!r.scenario) return `Replay: ${r.title}. Observed data only, no model estimate.`
  if (!mapEstimated) return `Replay: ${r.title} (${replayDates(r)}). No country estimate for this chokepoint; the map shows the risk score.`
  return `Replay: ${r.title} (${replayDates(r)}). Map = model estimate.`
}

const pct = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(0)}%`
/** "Suez Canal transits −70% vs. the 90 days before (event period; source: IMF PortWatch)". */
export function figureText(name: string, f: ShipFigure): string {
  if (f.change_pct == null) return `${name}: change not available (no data in the baseline or event window)`
  const when = f.event.label?.startsWith('ongoing') ? `latest 90 days, ${fmtDate(f.event.from!)} – ${fmtDate(f.event.to!)}` : `${fmtDate(f.event.from!)} – ${fmtDate(f.event.to!)}`
  return `${name} transits ${pct(f.change_pct)} vs. the 90 days before (${when}; source: IMF PortWatch)`
}

/** "The model assumes … Observed Suez traffic fell 70% over the event." No judgement of which is right. */
export function modelVsObserved(r: Replay): string {
  if (r.observed.kind === 'eurostat_gas') {
    const dec = (r.figures as { same_month: { month: string; '2021': number | null; '2022': number | null; '2023': number | null }[] }).same_month.find((m) => m.month === '12')
    const s = (v: number | null | undefined) => (v == null ? 'not available' : `${v.toFixed(1)}%`)
    return `${r.model_assumption} Observed: Russia's share of extra-EU gas imports was ${s(dec?.['2021'])} in December 2021, ${s(dec?.['2022'])} in December 2022 and ${s(dec?.['2023'])} in December 2023 (Eurostat).`
  }
  const head = r.observed.headline
  const f = (r.figures as Record<string, ShipFigure>)[head]
  const name = (r.observed_data as ShipObserved).series[head]?.name ?? head
  if (!f || f.change_pct == null) return `${r.model_assumption} Observed ${name} traffic: change not available.`
  const verb = f.change_pct < 0 ? 'fell' : 'rose'
  const over = f.event.label?.startsWith('ongoing') ? 'over the latest 90 days' : 'over the event'
  return `${r.model_assumption} Observed ${name} traffic ${verb} ${Math.abs(f.change_pct).toFixed(0)}% ${over}, compared with the 90 days before.`
}

// ---- chart data --------------------------------------------------------------------------------------------------
/** One row per day with every chokepoint's transits; a missing day is null (drawn as a gap, never joined or zeroed). */
export function shipRows(o: ShipObserved): Record<string, string | number | null>[] {
  const ids = Object.keys(o.series)
  return o.dates.map((d, i) => { const row: Record<string, string | number | null> = { date: d }; for (const id of ids) row[id] = o.series[id].n_total[i] ?? null; return row })
}
/** Monthly gas rows: Russia, Ukraine and Belarus (recorded partners) and the other extra-EU partners (the remainder). */
export function gasRows(o: GasObserved): { month: string; russia: number | null; ukraine_belarus: number | null; other: number | null }[] {
  return o.eu27.map((r) => {
    const other = r.extra_eu == null || r.russia == null || r.ukraine_belarus == null ? null : r.extra_eu - r.russia - r.ukraine_belarus
    return { month: r.month, russia: r.russia, ukraine_belarus: r.ukraine_belarus, other: other != null && other >= 0 ? Math.round(other * 10) / 10 : null }
  })
}
