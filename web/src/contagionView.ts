// Contagion, the small part the entry bundle needs: which networks it runs on, the impact colors and the caption words.
// No model math here (that is contagion.ts, loaded with the lazy ContagionPanel). Never part of the risk score.
import { CONTEXT_RAMP, NO_DATA } from './colors'

/** Networks Contagion runs on: Trade and the six commodity networks (not energy, sanctions or alliances). */
export const CONTAGION_NETWORKS = ['trade', 'commodity_crude_oil', 'commodity_natural_gas', 'commodity_coal', 'commodity_wheat', 'commodity_soybeans', 'commodity_maize'] as const
export const contagionAvailable = (netId: string | null) => !!netId && (CONTAGION_NETWORKS as readonly string[]).includes(netId)

/** What the panel hands back to the graph for the current round (plain data). */
export interface ContagionView {
  impact: Record<string, number>   // impact index per country in the current round (0 = not reached)
  noData: string[]                 // "no data in this network"
  origins: string[]                // white ring
  /** chokepoint origin: countries whose direct hit is not estimated (their impact is understated); country -> reason */
  notEstimated: Record<string, string>
  hot: string[]                    // edges passing on impact this round, as "supplier>buyer"
}
export type CtgModel = 'linear' | 'cascade'
export interface ContagionCaption { network: string; origin: string; alpha: number; model?: CtgModel }

export const CTG_ALPHA_DEFAULT = 0.5 // Assumption: half of a hit is passed on per step (a visible slider, 0.1 to 0.9)

/** Impact index bins (Assumption: fixed, so colors mean the same across runs): (0, 0.01), [0.01, 0.02), … , [0.5, ∞). */
export const IMPACT_BINS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5]
/** Sequential ramp (purple to teal), the app's context ramp, which passes the colour-vision tests; never the risk ramp. */
export const IMPACT_RAMP = CONTEXT_RAMP
export const IMPACT_NONE = '#4a5468'   // not reached in this run (impact 0)
export const IMPACT_NO_DATA = NO_DATA  // no flows in this network
export const IMPACT_NOT_EST = '#a9b1bf' // direct hit not estimated and nothing passed on yet: never "not reached"
export function impactColor(v: number | undefined, noData: boolean, notEstimated = false): string {
  if (noData) return IMPACT_NO_DATA
  if (notEstimated && !(v != null && v > 0)) return IMPACT_NOT_EST
  if (v == null || !(v > 0)) return IMPACT_NONE
  return IMPACT_RAMP[IMPACT_BINS.filter((b) => v >= b).length]
}
export const impactBinLabels = () => ['< 0.01', '0.01–0.02', '0.02–0.05', '0.05–0.1', '0.1–0.2', '0.2–0.5', '≥ 0.5']

export const CONTAGION_LABEL = 'Stylized exposure model, not a forecast. It uses 2024 trade shares and ignores prices, stocks, rerouting and substitution.'
export function contagionCaption(c: ContagionCaption): string {
  return `Contagion (stylized model, not a forecast): ${c.network}, origin ${c.origin}, ${c.model === 'cascade' ? 'cascade (each country passes it on once)' : `alpha ${c.alpha.toFixed(1)}`}`
}

// ---- share link: ?ctg=net.commodity_wheat~o.RUS.1~o.UKR.0.5~a.0.5 (or net.trade~cp.suez.100~a.0.5) ----------------
export interface CtgState { network: string; type: 'countries' | 'chokepoint'; origins: { iso3: string; severity: number }[]; cp: { id: string; r: number }; alpha: number; model?: CtgModel }
const ISO = /^[A-Z]{3}$/, ID = /^[a-z0-9_]{1,40}$/
const num = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN)
/** Same token style as ?scn=: tokens joined by "~"; the alpha is rounded to the slider's 0.1 steps. */
export function encodeCtg(s: CtgState): string {
  const t = [`net.${s.network}`]
  if (s.type === 'chokepoint') t.push(`cp.${s.cp.id}.${Math.round(s.cp.r * 100)}`)
  else for (const o of s.origins) t.push(`o.${o.iso3}.${+o.severity.toFixed(2)}`)
  t.push(`a.${(Math.round(s.alpha * 10) / 10).toFixed(1)}`)
  if (s.model === 'cascade') t.push('m.cascade')
  return t.join('~')
}
/** Tolerant: malformed or unknown tokens are dropped, never thrown; null when the network is missing or not supported. */
export function decodeCtg(q: string | null | undefined): CtgState | null {
  if (!q) return null
  const s: CtgState = { network: '', type: 'countries', origins: [], cp: { id: 'suez', r: 1 }, alpha: CTG_ALPHA_DEFAULT }
  for (const tok of q.split('~')) {
    const p = tok.split('.')
    if (p[0] === 'net' && p.length === 2 && contagionAvailable(p[1])) s.network = p[1]
    else if (p[0] === 'o' && p.length >= 3 && ISO.test(p[1]) && !s.origins.some((o) => o.iso3 === p[1])) {
      const v = num(p.slice(2).join('.')); if (v >= 0 && v <= 1) s.origins.push({ iso3: p[1], severity: v })
    } else if (p[0] === 'cp' && p.length === 3 && ID.test(p[1])) {
      const v = num(p[2]); if ([25, 50, 100].includes(v)) { s.type = 'chokepoint'; s.cp = { id: p[1], r: v / 100 } }
    } else if (p[0] === 'm' && p.length === 2 && p[1] === 'cascade') s.model = 'cascade'
    else if (p[0] === 'a' && p.length >= 2) {
      const v = num(p.slice(1).join('.')); if (v >= 0.1 && v <= 0.9) s.alpha = Math.round(v * 10) / 10
    }
  }
  if (!s.network) return null
  if (s.type === 'chokepoint' && s.network !== 'trade') s.type = 'countries' // chokepoint shocks run on Trade only
  if (s.type === 'chokepoint') s.origins = []
  return s
}
