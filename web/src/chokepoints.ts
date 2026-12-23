// Chokepoints layer (informational only: never part of any score). Types and pure helpers, unit-tested.

export interface ChokeRiskRow { iso3: string; overall: number | null; rank: number | null; conflict_fatalities: number | null; conflict_year: number | null; sanction_points: number | null; interstate_conflicts: number }
export interface DepRow { iso3: string; share: number; side: 'a' | 'b' }
export interface Chokepoint {
  id: string; name: string; portwatch_id: string; point: { lat: number; lng: number }; line: null
  traffic: {
    avg_yearly_transits: Record<string, number | null> & { total: number }; avg_period: string
    last_12_months: { from: string; to: string; days: number; transits: number; by_type: Record<string, number>; capacity_dwt: number; capacity_by_type_dwt: Record<string, number> }
    source: string; source_url: string; license: string
  }
  top_industries: string[]; industries_note: string
  world_share: null; world_share_note: string
  bordering: { iso3: string; name: string; distance_km: number; un_member: boolean }[]; bordering_method: string
  dependence: { estimated: true; rows: DepRow[]; method?: string; route_note?: string; source?: string; not_estimated_reason?: string }
  risk: { value: number | null; n_scored: number; basis: string; bordering: ChokeRiskRow[] }
  as_of: string
}
export interface ChokepointsFile { informational_only: true; built: string; chokepoints: Chokepoint[]; sources: { source: string; license: string }[]; not_available: string[] }

export const CHOKE_PREFIX = 'CP:'
export const isChokeId = (id: string) => id.startsWith(CHOKE_PREFIX)

export const VESSEL_LABEL: Record<string, string> = {
  container: 'Container', dry_bulk: 'Dry bulk (grain, ores, coal)', general_cargo: 'General cargo', roro: 'Ro-Ro (vehicles)', tanker: 'Tanker (crude, products, gas)',
}

/** Vessel mix of the last 12 months: shares of transits by type, largest first. */
export function vesselMix(c: Chokepoint): { type: string; label: string; transits: number; share: number }[] {
  const t = c.traffic.last_12_months
  return Object.entries(t.by_type).filter(([, n]) => n > 0).map(([type, n]) => ({ type, label: VESSEL_LABEL[type] ?? type, transits: n, share: t.transits ? n / t.transits : 0 }))
    .sort((a, b) => b.transits - a.transits)
}

/** Marker radius (degrees) from the last-12-month carrying capacity, sqrt-scaled to [0.55, 2.2]. */
export function markerRadius(capacity: number, maxCapacity: number): number {
  if (!(capacity > 0) || !(maxCapacity > 0)) return 0.55
  return 0.55 + 1.65 * Math.sqrt(capacity / maxCapacity)
}

/** The chokepoints a country depends on most (ESTIMATED), share ≥ min, largest first. `skip`: the chokepoints with no
 *  estimate for this country (coverage.ts uncovered()), whose stored partial share must not be shown. */
export function exposureOf(file: ChokepointsFile | null, iso3: string | null, skip: string[] = [], min = 0.05, n = 3): { c: Chokepoint; share: number }[] {
  if (!file || !iso3) return []
  return file.chokepoints.flatMap((c) => {
    const r = c.dependence.rows.find((x) => x.iso3 === iso3)
    return r && r.share >= min && !skip.includes(c.id) ? [{ c, share: r.share }] : []
  }).sort((a, b) => b.share - a.share).slice(0, n)
}

export const fmtDwt = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)} bn dwt` : `${(v / 1e6).toFixed(0)} m dwt`)
export const pctShare = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

/** Hover lines: name, what flows, bordering countries and their average risk. Rows without data are left out. */
export function chokeTooltip(c: Chokepoint, nameOf: (iso: string) => string): string[] {
  const mix = vesselMix(c).slice(0, 3).map((m) => `${m.label} ${pctShare(m.share)}`).join(', ')
  // three short lines; industries, method and the full source are in the click panel
  const border = c.bordering.map((b) => (b.un_member ? nameOf(b.iso3) : `${b.name} (not scored)`)).join(', ')
  return [
    c.name,
    `${c.traffic.last_12_months.transits.toLocaleString('en-US')} transits in 12 months: ${mix} · IMF PortWatch`,
    border ? `Bordering: ${border}${c.risk.value != null ? ` · average risk: ${c.risk.value.toFixed(1)}` : ''}` : '',
  ].filter(Boolean)
}
