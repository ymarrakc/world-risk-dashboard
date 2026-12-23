// What the globe (or the graph) is showing right now: one coloring mode at a time, a caption and a pill that always match.
// Pure and unit-tested; no scores or data here, only names for what the app already shows.
import { contagionCaption, type ContagionCaption } from './contagionView'

export type ModeKind = 'networks' | 'scenario' | 'commodity' | 'alliance' | 'measure'
export interface ModeInput {
  networksOn: boolean
  scenarioActive: boolean
  commodityId: string
  blocId: string
  measureId: string
  /** a replay is open: it counts as the scenario mode (even the gas replay, which has no model scenario) */
  replayActive?: boolean
}

/**
 * The active mode. Networks replaces the globe, so it wins; then the globe's coloring modes in the order the map uses
 * (scenario, commodity, alliance), then a Color by choice other than the default overall score. null = the default heatmap.
 */
export function activeMode(i: ModeInput): ModeKind | null {
  if (i.networksOn) return 'networks'
  if (i.scenarioActive || i.replayActive) return 'scenario'
  if (i.commodityId) return 'commodity'
  if (i.blocId) return 'alliance'
  if (i.measureId && i.measureId !== 'overall') return 'measure'
  return null
}

/** Turning one coloring mode on clears the others (only one at a time). Networks is a separate view and clears nothing. */
export function clearsFor(next: ModeKind): { scenario: boolean; commodity: boolean; alliance: boolean; measure: boolean } {
  if (next === 'networks') return { scenario: false, commodity: false, alliance: false, measure: false }
  return { scenario: next !== 'scenario', commodity: next !== 'commodity', alliance: next !== 'alliance', measure: next !== 'measure' }
}

export interface CaptionInput extends ModeInput {
  measureLabel: string
  measureKind: 'score' | string
  measureRamp: 'risk' | 'risk_reversed' | 'context' | string
  countries: number
  scenarioLabel?: string
  scenarioKind?: 'maritime' | 'network' | null
  /** false: none of the scenario's chokepoints has a country estimate, so the map keeps its Color by colors (Panama alone) */
  scenarioEstimated?: boolean
  /** replay: its own caption (replays.ts replayCaption) and title for the pill */
  replayCaption?: string
  replayTitle?: string
  commodityLabel?: string
  blocName?: string
  networkLabel?: string
  /** Contagion, a sub-state of Networks: its caption names the network, the origin and alpha */
  contagion?: ContagionCaption | null
  /** country-context views (not modes): relations stripes, region density, US state data */
  relationsOf?: string | null
  regionView?: string | null
}

/** Direction of a color ramp, in words. */
export function directionText(ramp: string): string {
  return ramp === 'risk' ? 'higher = riskier' : ramp === 'risk_reversed' ? 'higher = less risk' : 'context only, not scored'
}

/** One line: what the colors (or the graph) show. */
export function captionFor(c: CaptionInput): string {
  const m = activeMode(c)
  if (m === 'networks' && c.contagion) return contagionCaption(c.contagion)
  if (m === 'networks') return `Networks: ${c.networkLabel ?? 'trade'}, links between countries (annual flows or recorded ties)`
  if (m === 'scenario' && c.replayActive && c.replayCaption) return c.replayCaption
  if (m === 'scenario' && c.scenarioEstimated === false) return `Scenario: ${c.scenarioLabel ?? 'custom'}. No country estimate for this chokepoint; the map shows the risk score.`
  if (m === 'scenario') return `Scenario: ${c.scenarioLabel ?? 'custom'}, share of each country's trade ${c.scenarioKind === 'network' ? 'lost' : 'exposed'}`
  if (m === 'commodity') return `${c.commodityLabel ?? 'Commodity'}: share of world production by country`
  if (m === 'alliance') return `${c.blocName ?? 'Alliance'}: member countries highlighted`
  if (c.relationsOf) return `Relations of ${c.relationsOf}: sanctions, conflict, alliances and trade`
  if (c.regionView) return c.regionView
  return `${c.measureLabel}, ${c.countries} countries, ${directionText(c.measureRamp)}`
}

/** The pill text for a mode (null for the default heatmap: no pill). */
export function pillFor(c: CaptionInput): string | null {
  const m = activeMode(c)
  if (m === 'networks' && c.contagion) return `Contagion: ${c.contagion.network}`
  if (m === 'networks') return `Networks: ${c.networkLabel ?? 'trade'}`
  if (m === 'scenario' && c.replayActive) return `Replay: ${c.replayTitle ?? ''}`
  if (m === 'scenario') return `What if: ${c.scenarioLabel ?? 'custom'}`
  if (m === 'commodity') return `Commodity: ${c.commodityLabel ?? ''}`
  if (m === 'alliance') return `Alliance: ${c.blocName ?? ''}`
  if (m === 'measure') return `Color by: ${c.measureLabel}`
  return null
}

/** Zoom rule for an open country: far out shows its relations, close in shows risk; in between, no change.
 *  App.tsx ignores it while a programmatic fly is under way (that caused the teal flash, B5) and applies it once on arrival. */
export function altitudeMode(alt: number): 'risk' | 'relations' | null {
  return alt > 1.6 ? 'relations' : alt < 1.2 ? 'risk' : null
}
