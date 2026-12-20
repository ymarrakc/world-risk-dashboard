// Shareable URL state. The view lives in the query string (survives a refresh and can be shared);
// the selected country and its tab live in the hash (#/c/FRA/economy), compare in #/compare/A/B, pages in #/how, #/sources.
// Pure helpers, unit-tested in urlState.test.ts.

export type NetMode = 'absolute' | 'dependence'
export interface UrlState {
  measure: string      // Color by
  bloc: string         // Alliance highlight
  layers: string[]     // conflict, energy, maritime
  net: string          // Networks tab when Networks is on ('' = off)
  mode: NetMode        // Networks strength mode
  com: string          // Commodities card selection
  ncom: string         // Networks Commodity tab selection
  dim: '' | '2d' | '3d' // Networks 2D / 3D ('' = not set in the address: local storage or 2D decides)
  height: 'risk' | 'off' // 3D: height = overall risk, or a pure 3D force layout
}
export const URL_DEFAULTS: UrlState = { measure: 'overall', bloc: '', layers: [], net: '', mode: 'absolute', com: '', ncom: '', dim: '', height: 'risk' }
export const LAYERS = ['conflict', 'energy', 'maritime'] as const
const ID = /^[A-Za-z0-9_:-]{1,40}$/
const clean = (v: string | null, fallback: string) => (v && ID.test(v) ? v : fallback)

/** Read the view state; unknown or malformed values fall back to the defaults. Old ?layers=chokepoints / routes mean maritime. */
export function readUrlState(search: string): UrlState {
  const p = new URLSearchParams(search)
  const raw = (p.get('layers') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const layers = LAYERS.filter((l) => raw.includes(l) || (l === 'maritime' && raw.some((x) => x === 'chokepoints' || x === 'routes')))
  const mode = p.get('mode') === 'dependence' ? 'dependence' : 'absolute'
  return { measure: clean(p.get('measure'), 'overall'), bloc: clean(p.get('bloc'), ''), layers: [...layers], net: clean(p.get('net'), ''),
    mode, com: clean(p.get('com'), ''), ncom: clean(p.get('ncom'), ''),
    dim: p.get('dim') === '3d' ? '3d' : p.get('dim') === '2d' ? '2d' : '', height: p.get('height') === 'off' ? 'off' : 'risk' }
}

/** Write the view state into a query string, keeping every parameter it doesn't own (e.g. ?scn=), omitting defaults. */
export function writeSearch(search: string, st: UrlState): string {
  const p = new URLSearchParams(search)
  const set = (k: string, v: string, dflt: string) => { if (v && v !== dflt) p.set(k, v); else p.delete(k) }
  set('measure', st.measure, URL_DEFAULTS.measure)
  set('bloc', st.bloc, '')
  set('layers', LAYERS.filter((l) => st.layers.includes(l)).join(','), '')
  set('net', st.net, '')
  set('mode', st.net ? st.mode : 'absolute', 'absolute')
  set('com', st.com, '')
  set('ncom', st.net ? st.ncom : '', '')
  set('dim', st.net && st.dim === '3d' ? '3d' : '', '')
  set('height', st.net && st.dim === '3d' ? st.height : 'risk', 'risk')
  const q = p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%7E/g, '~')
  return q ? `?${q}` : ''
}

/** The open rail panel in the address (?panel=fx), so a panel can be linked. Networks has its own ?net=. Unknown values are ignored. */
export const PANEL_IDS = ['map', 'whatif', 'commodities', 'fx', 'ranking', 'weights'] as const
export const readPanel = (search: string): string => { const v = new URLSearchParams(search).get('panel') ?? ''; return (PANEL_IDS as readonly string[]).includes(v) ? v : '' }
export function withPanel(search: string, panel: string): string {
  const p = new URLSearchParams(search)
  if (panel && (PANEL_IDS as readonly string[]).includes(panel)) p.set('panel', panel); else p.delete('panel')
  const q = p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%7E/g, '~')
  return q ? `?${q}` : ''
}

export const TABS = ['overview', 'economy', 'governance', 'conflict', 'geopolitics', 'alliances'] as const
export type UrlTab = (typeof TABS)[number]
/** #/c/FRA (overview) or #/c/FRA/economy */
export const countryHash = (iso3: string, tab: string = 'overview') => `#/c/${iso3}${tab && tab !== 'overview' ? `/${tab}` : ''}`
export function parseCountryHash(hash: string): { iso3: string; tab: UrlTab } | null {
  const m = hash.match(/^#\/c\/([A-Z]{3})(?:\/(\w+))?\/?$/)
  if (!m) return null
  return { iso3: m[1], tab: (TABS as readonly string[]).includes(m[2] ?? '') ? (m[2] as UrlTab) : 'overview' }
}
