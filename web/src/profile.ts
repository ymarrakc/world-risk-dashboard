// Step 3/4 helpers for the Overview: currency change vs USD and resource filtering.
import type { Country } from './types'

/** Change in the local currency's value against the US dollar over `years` years, in %.
 *  rate = local currency units per US$ (World Bank PA.NUS.FCRF, period average).
 *  value of 1 unit in US$ = 1 / rate, so change = rate_then / rate_now − 1. Negative = the
 *  currency lost value. Needs the exact earlier year (no interpolation); null otherwise. */
export function fxChange(history: [number, number][] | undefined, years: number): { pct: number; from: number; to: number } | null {
  if (!history || history.length < 2) return null
  const [lastYear, now] = history[history.length - 1]
  const then = history.find(([y]) => y === lastYear - years)
  if (!then || !now || !then[1]) return null
  return { pct: (then[1] / now - 1) * 100, from: then[0], to: lastYear }
}

export type CurrencyKind = 'own' | 'euro' | 'usd' | 'none'

/** Shared or dollarized currencies get a note instead of a misleading trend. */
export function currencyKind(c: Country): CurrencyKind {
  const cur = (c.facts?.currency ?? []).map((x) => x.toLowerCase())
  if (!cur.length) return 'none'
  if (cur.length === 1 && cur[0] === 'united states dollar') return 'usd'
  if (cur.includes('euro')) return 'euro' // euro area and other euro users: the rate is the euro's
  return 'own'
}

/** Natural resource rents worth showing: at least `min`% of GDP, largest first, max `max`. */
export function significantRents(c: Country, ids: { id: string; label: string }[], min = 1, max = 4) {
  return ids
    .map((d) => ({ ...d, v: c.indicators[d.id] }))
    .filter((x) => x.v && x.v.value >= min)
    .sort((a, b) => b.v!.value - a.v!.value)
    .slice(0, max)
}

/** Currency-strength rank: countries with their own currency, ranked by the 12-month change of
 *  the currency's US-dollar value (annual averages, latest year vs the year before). Rank 1 = the
 *  largest gain (least risky); value per unit plays no role. Euro and US-dollar users are not ranked. */
export function fxRank(countries: Country[], iso3: string): { rank: number; n: number; tied: number; pct: number; year: number } | null {
  const rows = countries
    .filter((c) => currencyKind(c) === 'own')
    .map((c) => ({ iso: c.iso3, ch: fxChange(c.history.fx_rate, 1) }))
    .filter((x): x is { iso: string; ch: NonNullable<ReturnType<typeof fxChange>> } => !!x.ch)
  const me = rows.find((x) => x.iso === iso3)
  if (!me) return null
  const better = rows.filter((x) => x.ch.pct > me.ch.pct).length
  const tied = rows.filter((x) => x.ch.pct === me.ch.pct).length - 1
  return { rank: better + 1, n: rows.length, tied, pct: me.ch.pct, year: me.ch.to }
}
