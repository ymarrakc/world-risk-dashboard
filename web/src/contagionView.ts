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
  hot: string[]                    // edges passing on impact this round, as "supplier>buyer"
}
export interface ContagionCaption { network: string; origin: string; alpha: number }

export const CTG_ALPHA_DEFAULT = 0.5 // Assumption: half of a hit is passed on per step (a visible slider, 0.1 to 0.9)

/** Impact index bins (Assumption: fixed, so colors mean the same across runs): (0, 0.01), [0.01, 0.02), … , [0.5, ∞). */
export const IMPACT_BINS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5]
/** Sequential ramp (purple to teal), the app's context ramp, which passes the colour-vision tests; never the risk ramp. */
export const IMPACT_RAMP = CONTEXT_RAMP
export const IMPACT_NONE = '#4a5468'   // not reached in this run (impact 0)
export const IMPACT_NO_DATA = NO_DATA  // no flows in this network
export function impactColor(v: number | undefined, noData: boolean): string {
  if (noData) return IMPACT_NO_DATA
  if (v == null || !(v > 0)) return IMPACT_NONE
  return IMPACT_RAMP[IMPACT_BINS.filter((b) => v >= b).length]
}
export const impactBinLabels = () => ['< 0.01', '0.01–0.02', '0.02–0.05', '0.05–0.1', '0.1–0.2', '0.2–0.5', '≥ 0.5']

export const CONTAGION_LABEL = 'Stylized exposure model, not a forecast. It uses 2024 trade shares and ignores prices, stocks, rerouting and substitution.'
export function contagionCaption(c: ContagionCaption): string {
  return `Contagion (stylized model, not a forecast): ${c.network}, origin ${c.origin}, alpha ${c.alpha.toFixed(1)}`
}
