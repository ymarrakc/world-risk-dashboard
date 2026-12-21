// Persona presets ("Start as"): one click sets a starting view for one kind of user. A preset is only a bundle of
// settings that already exist (Color by, alliance, layers, commodity, Networks tab, open rail panel); it adds no
// measure, data, layer or number, and never touches the score. The app applies it through the same state the user
// could set by hand, so the address (?measure=, ?layers=, ?com=, ?net=, ?panel=) is written by the existing effects
// and a preset view is a normal shareable link. There is no ?persona= parameter.
import { LAYERS, PANEL_IDS, URL_DEFAULTS, withPanel, writeSearch, type UrlState } from './urlState'

export type PersonaId = 'trader' | 'macro' | 'geopolitics'
export type PersonaMode = 'commodity' | 'measure' | 'networks'
export interface PersonaView {
  measure?: string
  bloc?: string
  layers?: (typeof LAYERS)[number][]
  com?: string
  net?: string
  /** the rail panel to open; with `net` set, the Networks panel opens instead (as the Networks icon does) */
  panel?: (typeof PANEL_IDS)[number]
}
export interface Persona { id: PersonaId; title: string; who: string; mode: PersonaMode; view: PersonaView }

export const PERSONAS: Persona[] = [
  { id: 'trader', title: 'Trader', mode: 'commodity',
    who: 'Commodities and shipping: who produces what, and the sea routes it moves on.',
    view: { layers: ['maritime'], com: 'crude_oil', panel: 'commodities' } },
  { id: 'macro', title: 'Macro', mode: 'measure',
    who: 'Debt, external balance and currencies: the Fiscal & external pillar, with end-of-day exchange rates.',
    view: { measure: 'pillar_fiscal', panel: 'fx' } },
  { id: 'geopolitics', title: 'Geopolitics', mode: 'networks',
    who: 'Sanctions and conflict: who sanctions whom, and where recorded conflict events are.',
    view: { layers: ['conflict'], net: 'sanctions' } },
]

export const personaById = (id: string) => PERSONAS.find((p) => p.id === id) ?? null

/** The full view state a preset leaves behind: the defaults plus the preset's settings (everything else is reset). */
export function personaState(id: PersonaId): UrlState {
  const v = personaById(id)!.view
  return { ...URL_DEFAULTS, measure: v.measure ?? URL_DEFAULTS.measure, bloc: v.bloc ?? '', layers: [...(v.layers ?? [])], com: v.com ?? '', net: v.net ?? '' }
}

/** The address a preset produces, in the app's own URL language (writeSearch, then withPanel), from an empty search. */
export function personaSearch(id: PersonaId): string {
  const v = personaById(id)!.view
  return withPanel(writeSearch('', personaState(id)), v.net ? '' : v.panel ?? '')
}

/** The current view, in the same terms as a preset (what the app's state holds). */
export interface CurrentView { measure: string; bloc: string; layers: string[]; com: string; net: string; panel: string }
/** The preset whose view is on screen right now, or null (marks the active button; nothing else depends on it). */
export function matchPersona(cur: CurrentView): PersonaId | null {
  for (const p of PERSONAS) {
    const s = personaState(p.id)
    const panel = p.view.net ? 'networks' : p.view.panel ?? ''
    if (cur.measure === s.measure && cur.bloc === s.bloc && cur.com === s.com && cur.net === s.net && cur.panel === panel
      && [...cur.layers].sort().join(',') === [...s.layers].sort().join(',')) return p.id
  }
  return null
}
