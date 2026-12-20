// Freshness: how many published values are older than the staleness threshold (meta.stale_after_years), per indicator.
// Uses the pipeline's own `stale` flag on every value; nothing is recomputed here.
import type { Country } from './types'

export interface Staleness { stale: number; total: number }
export function staleByIndicator(countries: Pick<Country, 'indicators'>[]): Map<string, Staleness> {
  const m = new Map<string, Staleness>()
  for (const c of countries) for (const [id, v] of Object.entries(c.indicators ?? {})) {
    if (!v) continue
    const s = m.get(id) ?? { stale: 0, total: 0 }
    s.total++
    if (v.stale) s.stale++
    m.set(id, s)
  }
  return m
}
export const staleTotal = (m: Map<string, Staleness>) => [...m.values()].reduce((a, s) => a + s.stale, 0)
