// Live demo: thirteen steps, each a FULL view of the app (anything a step does not list is the default, so a step looks the
// same whether you arrive with Next, Back or from any other step). Pure data and helpers; App.tsx applies a view with
// applyView(), the same function that restores the visitor's own view when the demo ends. Unit-tested in demo.test.ts.
import type { RailId } from './components/Rail'
import type { Tab } from './components/CountryPanel'
import { decodeCtg, type CtgState } from './contagionView'
import { PRESETS, type Scenario } from './disruption'
import type { Dim } from './net3d'
import type { StrengthMode } from './network'
import type { Weights } from './types'
import type { LAYERS } from './urlState'

export type Layer = (typeof LAYERS)[number]
export interface Pov { lat: number; lng: number; altitude: number }
/** Camera of a step: a fixed position, the selected country (close up or zoomed out), or none (the graph replaces the globe). */
export type DemoCamera = Pov | 'country' | 'country-wide' | null

export interface DemoNet { on: boolean; key: string; mode: StrengthMode; ncom: string; dim: Dim; height: boolean; ego: string | null }

export interface DemoView {
  measure: string               // Color by
  bloc: string                  // alliance highlight
  layers: Layer[]
  com: string                   // commodity coloring the globe
  scenario: Scenario            // What if
  replay: string                // replay id ('' = none)
  whatifTab: 'scenarios' | 'replays'
  net: DemoNet                  // Networks
  ctg: CtgState | null          // Contagion (on when set)
  panel: RailId | null          // open rail panel
  rankRiskiest: boolean
  country: string | null        // open country panel
  tab: Tab
  relations: boolean            // color the world by relations to the country
  focusMode: boolean            // country focus (others greyed)
  choke: string | null; route: string | null; usState: string | null; territory: string | null // info cards
  weights: Weights | null       // null = the default weights
  camera: DemoCamera
  rotate: boolean
}

export const EMPTY_SCENARIO: Scenario = { cp: {}, nodes: [], cuts: [], sanc: [] }
/** The story's world view: Egypt and the Suez Canal near the middle of the globe. */
export const SUEZ_VIEW: Pov = { lat: 24, lng: 32, altitude: 2.4 }
export const SUEZ_CLOSE: Pov = { lat: 21, lng: 38, altitude: 1.6 }
/** Step 5: the Gulf and the Indian Ocean. Hormuz, because its estimate covers most countries (Suez has none for 124). */
export const HORMUZ_CLOSE: Pov = { lat: 23, lng: 56, altitude: 1.6 }

export const DEFAULT_VIEW: DemoView = {
  measure: 'overall', bloc: '', layers: [], com: '', scenario: EMPTY_SCENARIO, replay: '', whatifTab: 'scenarios',
  net: { on: false, key: 'trade', mode: 'absolute', ncom: '', dim: '2d', height: true, ego: null },
  ctg: null, panel: null, rankRiskiest: false, country: null, tab: 'overview', relations: false, focusMode: false,
  choke: null, route: null, usState: null, territory: null, weights: null, camera: SUEZ_VIEW, rotate: true,
}

const preset = (id: string): Scenario => {
  const p = PRESETS.find((x) => x.id === id)
  if (!p) throw new Error(`unknown preset ${id}`)
  return p.scenario
}
const ctg = (q: string): CtgState => {
  const s = decodeCtg(q)
  if (!s) throw new Error(`bad contagion link ${q}`)
  return s
}

export interface DemoStep {
  id: string
  title: string
  text: string
  /** CSS selector of the outlined element (the first match that is on screen) */
  target: string
  /** the step's view: the listed settings over DEFAULT_VIEW (see fullView) */
  view: Partial<DemoView>
  /** the address that shows the same view (for the browser check and the docs) */
  address: string
}

export const DEMO_STEPS: DemoStep[] = [
  { id: 'map', title: 'The risk map', target: '.topbar select', address: '', view: {},
    text: 'Each country is colored by its risk score. Darker means riskier. Use Color by to switch to inflation, debt, stability and more.' },
  { id: 'country', title: 'Open a country', target: 'aside.panel', address: '#/c/EGY',
    view: { country: 'EGY', focusMode: true, camera: 'country', rotate: false },
    text: 'Click any country, or search for it. You see its score, what drives it, and the source and year of the data. Compare to… puts two countries side by side.' },
  { id: 'ties', title: 'See its ties', target: '.legend-chip', address: '#/c/EGY (Relations, World view)',
    view: { country: 'EGY', focusMode: true, relations: true, camera: 'country-wide', rotate: false },
    text: "Zoom out and the map shows Egypt's trade partners, alliances, sanctions and conflicts." },
  { id: 'layers', title: 'Add layers', target: '.rail-panel', address: '?layers=conflict,maritime&panel=map',
    view: { layers: ['conflict', 'maritime'], panel: 'map', rotate: false },
    text: 'Turn on conflict events, or the main sea routes and chokepoints. You can also highlight an alliance.' },
  { id: 'whatif', title: 'Ask "what if?"', target: '.rail-panel', address: '?scn=cp.hormuz.100&panel=whatif&layers=maritime',
    view: { scenario: preset('hormuz'), layers: ['maritime'], panel: 'whatif', camera: HORMUZ_CLOSE, rotate: false },
    text: 'Close a sea route or cut trade, and see who is most exposed. This is an estimate, not a forecast.' },
  { id: 'replay', title: 'Replay a real event', target: '.rail-panel', address: '?replay=ever_given',
    view: { replay: 'ever_given', scenario: { ...EMPTY_SCENARIO, cp: { suez: 1 } }, whatifTab: 'replays', layers: ['maritime'], panel: 'whatif', camera: SUEZ_CLOSE, rotate: false },
    text: 'In 2021 a ship blocked the Suez Canal. Compare the estimate with the ship traffic that was recorded. The map is an estimate, not a forecast.' },
  { id: 'networks', title: 'Networks', target: '.net-toolbar', address: '?net=trade',
    view: { net: { ...DEFAULT_VIEW.net, on: true }, panel: 'networks', camera: null, rotate: false },
    text: 'See the world as links: trade, commodities, energy, sanctions and alliances. Switch to 3D for another view.' },
  { id: 'contagion', title: 'Contagion', target: '.ctg-panel', address: '?ctg=net.trade~cp.suez.100~a.0.5',
    view: { net: { ...DEFAULT_VIEW.net, on: true }, ctg: ctg('net.trade~cp.suez.100~a.0.5'), panel: 'networks', camera: null, rotate: false },
    text: 'Follow a shock from country to country. This is a simple model: an estimate, not a forecast.' },
  { id: 'commodities', title: 'Commodities', target: '.rail-panel', address: '?com=crude_oil&panel=commodities',
    view: { com: 'crude_oil', panel: 'commodities' },
    text: 'Pick a commodity to see who produces, sells and buys it.' },
  { id: 'currencies', title: 'Currencies', target: '.rail-panel', address: '?panel=fx',
    view: { panel: 'fx' },
    text: 'Check about 30 currencies. Rates are end of day, not live.' },
  { id: 'ranking', title: 'Rank countries', target: '.rail-panel', address: '?panel=ranking',
    view: { panel: 'ranking' },
    text: 'Sort all countries by score. A badge marks countries with thin data.' },
  { id: 'weights', title: 'Set your own weights', target: '.rail-panel', address: '?panel=weights',
    view: { panel: 'weights' },
    text: 'Decide what matters most to you. Move a slider and the map and ranking update.' },
  { id: 'your-turn', title: 'Your turn', target: '.persona-dock', address: '',
    view: {},
    text: 'Start with a ready-made view: Trader, Macro or Geopolitics. Every view has its own link you can share. Sources and methods are at the bottom.' },
]

/** The full view of a step: its settings over the defaults. */
export function fullView(step: DemoStep): DemoView {
  return { ...DEFAULT_VIEW, ...step.view, net: { ...DEFAULT_VIEW.net, ...step.view.net } }
}

/** Clamp a step index (fast clicking, keyboard). */
export const clampStep = (i: number) => Math.max(0, Math.min(DEMO_STEPS.length - 1, i))

// ---------- "seen" (first-visit welcome card) ----------
export const DEMO_KEY = 'wrd:demo:v1'
/** Old key of the replaced 5-step tour; removed on the first load of the new version. */
export const OLD_TOUR_KEY = 'wrd:tour:v1'

export function demoSeen(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return !!storage && storage.getItem(DEMO_KEY) !== null } catch { return true }
}
export function markDemoSeen(storage: Pick<Storage, 'setItem' | 'removeItem'> | null) {
  try { storage?.setItem(DEMO_KEY, 'seen'); storage?.removeItem(OLD_TOUR_KEY) } catch { /* private mode: the card may show again */ }
}

/** The welcome card shows only on a clean first visit: the key is not set and the address has no query and no hash
 *  ("#/" counts as no hash), so a shared link always opens exactly as it was sent. Storage errors: no card. */
export function shouldWelcome(storage: Pick<Storage, 'getItem'> | null, search: string, hash: string): boolean {
  if (!storage) return false
  try {
    if (storage.getItem(DEMO_KEY) !== null) return false
  } catch { return false }
  const noQuery = search === '' || search === '?'
  const noHash = hash === '' || hash === '#' || hash === '#/'
  return noQuery && noHash
}

// ---------- where the demo box goes ----------
export interface Rect { left: number; top: number; right: number; bottom: number }
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

/** Pick the box position (top-left corner) that covers none of `avoid` (the outlined element, the legend, the country panel,
 *  the open rail panel…). Candidates: the corners of the free area and every spot just beside or above an obstacle. Of the
 *  candidates that cover nothing, the one nearest the bottom right wins (the usual place); if every one covers something, the
 *  one that covers the least area wins. */
export function placeBox(vw: number, _vh: number, box: { w: number; h: number }, avoid: Rect[], area: { top: number; bottom: number; right?: number; left?: number }): { left: number; top: number } {
  const m = 12
  const minX = area.left ?? m, maxX = (area.right ?? vw - m) - box.w
  const minY = area.top, maxY = area.bottom - box.h
  const xs = new Set<number>([maxX, minX, Math.round((minX + maxX) / 2)])
  const ys = new Set<number>([maxY, minY, Math.round((minY + maxY) / 2)])
  for (const r of avoid) {
    xs.add(r.left - m - box.w); xs.add(r.right + m)
    ys.add(r.top - m - box.h); ys.add(r.bottom + m)
  }
  const clampX = (x: number) => Math.round(Math.max(minX, Math.min(maxX, x)))
  const clampY = (y: number) => Math.round(Math.max(minY, Math.min(maxY, y)))
  let best = { left: clampX(maxX), top: clampY(maxY) }, bestCost = Infinity, bestDist = Infinity
  for (const x0 of xs) for (const y0 of ys) {
    const c = { left: clampX(x0), top: clampY(y0) }
    const r: Rect = { left: c.left, top: c.top, right: c.left + box.w, bottom: c.top + box.h }
    const cost = avoid.reduce((a, o) => a + overlap(r, o), 0)
    const dist = Math.hypot(maxX - c.left, maxY - c.top)
    if (cost < bestCost || (cost === bestCost && dist < bestDist)) { best = c; bestCost = cost; bestDist = dist }
  }
  return best
}
