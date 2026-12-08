// Comparison statistics for the country panel: medians, peer groups, ranks, bar scales.
// Everything is computed from the shipped countries.json, over UN members that have a value
// (missing values are skipped, never treated as 0).
import type { Country, IndicatorDef } from './types'

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function quantile(xs: number[], q: number): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return null
  const pos = (v.length - 1) * q
  const lo = Math.floor(pos), hi = Math.ceil(pos)
  return v[lo] + (v[hi] - v[lo]) * (pos - lo)
}

export function latestValues(countries: Country[], id: string, members?: Set<string> | null): number[] {
  const out: number[] = []
  for (const c of countries) {
    if (members && !members.has(c.iso3)) continue
    const v = c.indicators[id]?.value
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v)
  }
  return out
}

/** Minimum number of countries for a group median to be shown. */
export const MIN_GROUP = 3

export interface PeerGroup {
  id: string
  label: string // e.g. "EU", "Latin America & Caribbean"
  members: Set<string>
  source: string
}

/** Short names for World Bank regions (full name stays in the ⓘ / source). */
export const REGION_SHORT: Record<string, string> = {
  EAS: 'East Asia & Pacific', ECS: 'Europe & C. Asia', LCN: 'Latin Am. & Carib.',
  MEA: 'MENA, Afg. & Pak.', NAC: 'North America', SAS: 'South Asia', SSF: 'Sub-Saharan Africa',
}

/** EU members compare with the EU; everyone else with their World Bank region. */
export function peerGroup(c: Country, countries: Country[], euMembers: Set<string> | null): PeerGroup | null {
  if (euMembers?.has(c.iso3)) {
    return { id: 'EU', label: 'EU', members: euMembers, source: 'EU member list (official)' }
  }
  if (!c.region) return null
  const members = new Set(countries.filter((x) => x.region?.id === c.region!.id).map((x) => x.iso3))
  return { id: c.region.id, label: REGION_SHORT[c.region.id] ?? c.region.name, members, source: `${c.region.source}: ${c.region.name}` }
}

export function groupMedian(countries: Country[], id: string, members: Set<string>): number | null {
  const v = latestValues(countries, id, members)
  return v.length >= MIN_GROUP ? median(v) : null
}

/** Median per year over the group's history (only years where >= MIN_GROUP members report). */
export function medianHistory(countries: Country[], id: string, members: Set<string>): [number, number][] {
  const byYear = new Map<number, number[]>()
  for (const c of countries) {
    if (!members.has(c.iso3)) continue
    for (const [y, v] of c.history[id] ?? []) {
      if (!Number.isFinite(v)) continue
      byYear.set(y, [...(byYear.get(y) ?? []), v])
    }
  }
  return [...byYear.entries()]
    .filter(([, vs]) => vs.length >= MIN_GROUP)
    .sort((a, b) => a[0] - b[0])
    .map(([y, vs]) => [y, median(vs)!])
}

export interface RankInfo {
  rank: number // 1 = LEAST risky (best end of the indicator), n = riskiest
  n: number
  tied?: number // other countries with exactly the same score
}

/** Rank on one scored indicator from the pipeline's risk score (higher = riskier): 1 = least risky. */
export function indicatorRank(countries: Country[], id: string, iso3: string): RankInfo | null {
  const scores: { iso3: string; s: number }[] = []
  for (const c of countries) {
    const s = c.indicators[id]?.score
    if (typeof s === 'number' && Number.isFinite(s)) scores.push({ iso3: c.iso3, s })
  }
  const me = scores.find((x) => x.iso3 === iso3)
  if (!me) return null
  const better = scores.filter((x) => x.s < me.s).length
  const tied = scores.filter((x) => x.s === me.s).length - 1
  return { rank: better + 1, n: scores.length, tied }
}

export function rankInfo(rank: number, n: number): RankInfo {
  return { rank, n }
}

/** % of the other ranked countries that do better (rank above) and that do worse (rank below). */
export function rankPcts(r: RankInfo): { better: number; worse: number } {
  if (r.n <= 1) return { better: 0, worse: 0 }
  return { better: Math.round((100 * (r.rank - 1)) / (r.n - 1)), worse: Math.round((100 * (r.n - r.rank)) / (r.n - 1)) }
}

/** "2025 · Rank #r of N · tied with T others · X% of countries do worse|better".
 *  Phrased from the country's side: under 50% doing better -> say how many do worse. */
export function rankSentence(r: RankInfo, year?: number | null): string {
  const p = rankPcts(r)
  const parts = [] as string[]
  if (year != null) parts.push(String(year))
  parts.push(`Rank #${r.rank} of ${r.n}`)
  if (r.tied) parts.push(`tied with ${r.tied} other${r.tied > 1 ? 's' : ''}`)
  parts.push(p.better < 50 ? `${p.worse}% of countries do worse` : `${p.better}% of countries do better`)
  return parts.join(' · ')
}

/** Fixed scales where the indicator has one; otherwise the middle 90% of countries. */
export const FIXED_DOMAIN: Record<string, [number, number]> = {
  sanctions_senders: [0, 5],
  arms_embargo_senders: [0, 3],
}

export function scaleDomain(def: Pick<IndicatorDef, 'id' | 'unit'>, values: number[]): { lo: number; hi: number; fixed: boolean } {
  if (def.unit === 'index (-2.5 to 2.5)') return { lo: -2.5, hi: 2.5, fixed: true }
  if (FIXED_DOMAIN[def.id]) return { lo: FIXED_DOMAIN[def.id][0], hi: FIXED_DOMAIN[def.id][1], fixed: true }
  const lo = quantile(values, 0.05) ?? 0
  let hi = quantile(values, 0.95) ?? 1
  if (hi <= lo) hi = lo + 1
  return { lo, hi, fixed: false }
}

/** Position of x on [lo, hi] in percent, clamped; `out` says which edge it was pinned to. */
export function positionPct(x: number, lo: number, hi: number): { pct: number; out: -1 | 0 | 1 } {
  const p = ((x - lo) / (hi - lo)) * 100
  if (p < 0) return { pct: 0, out: -1 }
  if (p > 100) return { pct: 100, out: 1 }
  return { pct: p, out: 0 }
}
