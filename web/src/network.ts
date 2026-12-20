// Networks (informational only: never part of the score). One engine for every network in the registry:
// types, lazy loaders, edge filtering, strength / width scales, colors, labels and tooltip text. Pure, unit-tested.

export type NetFamily = 'trade' | 'commodity' | 'energy' | 'relations'
export interface NetConfig {
  id: string; label: string; directed: boolean; weight: string; unit: string; color_rule: 'neutral' | 'commodity_class' | 'fuel' | 'sanction'
  family: NetFamily; meaning: string; source: string; source_url: string; license: string; year: number
  commodity?: string; class?: string; hs6?: number[] | Record<string, number[]>
}
export interface NetIndex {
  informational_only: true; built: string; note: string; edge_cap: number; networks: NetConfig[]
  skipped_commodities: { id: string; reason: string }[]
}
export interface NetEdge {
  s: string; t: string; w: number; cls?: string; exp_share?: number; imp_share?: number
  sources?: string[]; year?: number; n_programs?: number; status?: string
}
export interface NetNode { id: string; kind: 'country' | 'hub'; name: string; lat?: number; lng?: number; bloc?: string }
export interface NodeMetric { deg_in: number; deg_out: number; deg: number; hhi: number | null; btw: number; community: number | null }
export interface NetDoc extends NetConfig {
  edges_total: number; edges_shipped: number; nodes: NetNode[]; metrics: Record<string, NodeMetric>; edges: NetEdge[]
}

const base = () => `${import.meta.env?.BASE_URL ?? '/'}data/networks/`
const cache = new Map<string, Promise<unknown>>()
function get<T>(file: string): Promise<T> {
  if (!cache.has(file)) cache.set(file, fetch(base() + file).then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.json() }))
  return cache.get(file) as Promise<T>
}
export const loadNetIndex = () => get<NetIndex>('index.json')
export const loadNetwork = (id: string) => get<NetDoc>(`${id}.json`)

/** The five pickable networks. "commodity" resolves to the commodity chosen in the Commodities dropdown. */
export const PICKER: { key: string; label: string }[] = [
  { key: 'trade', label: 'Trade' }, { key: 'commodity', label: 'Commodity' }, { key: 'energy', label: 'Energy' },
  { key: 'sanctions', label: 'Sanctions' }, { key: 'alliances', label: 'Alliances' },
]
export function resolveNetworkId(key: string, commodityId: string, index: NetIndex | null): string | null {
  if (key !== 'commodity') return key
  const id = `commodity_${commodityId}`
  return index?.networks.some((n) => n.id === id) ? id : null
}

// ---------------- strength, filtering ----------------
export type StrengthMode = 'absolute' | 'dependence'
export const hasDependence = (n: NetConfig | null) => !!n && n.family !== 'relations'
/** Arrowheads only for directed relationship networks (sanctions: sender → target). Flow networks are weighted;
 *  their direction is in the tooltip and opposite flows bend to opposite sides. */
export const showArrows = (n: NetConfig | null) => !!n && n.directed && n.family === 'relations'
/** Absolute = the flow value. Dependence = the larger of the flow's share of the exporter's total exports and of the
 *  importer's total imports (asymmetric by design; both shares are in the tooltip). */
export function strength(e: NetEdge, mode: StrengthMode): number | null {
  if (mode === 'absolute') return e.w
  const xs = [e.exp_share, e.imp_share].filter((x): x is number => x != null)
  return xs.length ? Math.max(...xs) : null
}

/** Minimum-strength steps for the slider (per mode and unit). */
export function minSteps(n: NetConfig | null, mode: StrengthMode): { value: number; label: string }[] {
  if (mode === 'dependence') return [0, 0.01, 0.05, 0.1, 0.25].map((v) => ({ value: v, label: v ? `${v * 100}%` : 'none' }))
  if (n?.unit === 'US$') return [0, 1e7, 1e8, 1e9, 1e10].map((v) => ({ value: v, label: v ? fmtUsd(v) : 'none' }))
  return [0, 1, 2].map((v) => ({ value: v, label: v ? `${v} pt` : 'none' }))
}

export interface Shown { edges: NetEdge[]; total: number; candidates: number }
/** Top K edges by strength above the minimum; in an ego view, that node's top partners in and out (up to 10 each). */
export function filterEdges(doc: NetDoc, mode: StrengthMode, k: number, min: number, ego: string | null): Shown {
  const scored = doc.edges.map((e) => ({ e, s: strength(e, mode) })).filter((x): x is { e: NetEdge; s: number } => x.s != null && x.s >= min)
  scored.sort((a, b) => b.s - a.s)
  if (ego) {
    const out = scored.filter((x) => x.e.s === ego).slice(0, 10)
    const inn = scored.filter((x) => x.e.t === ego).slice(0, 10)
    const und = doc.directed ? [] : scored.filter((x) => x.e.t === ego || x.e.s === ego).slice(0, 20)
    const set = new Set([...out, ...inn, ...und])
    return { edges: [...set].map((x) => x.e), total: doc.edges_total, candidates: scored.length }
  }
  return { edges: scored.slice(0, k).map((x) => x.e), total: doc.edges_total, candidates: scored.length }
}

// ---------------- widths (log scale, 0.5–8 px) ----------------
export const W_MIN = 0.5, W_MAX = 6
/** Fixed log scale so the legend is stable across networks: each ×10 in value adds 2 px. $1B → 0.5 px, $10B → 2.5,
 *  $100B → 4.5 (max 6); dependence 1% → 0.5 … 100% → 4.5; sanctions 1 point → 2 px, 2 points → 3.5 px; alliances uniform. */
export function edgeWidth(s: number | null, n: NetConfig | null, mode: StrengthMode): number {
  if (s == null || !(s > 0)) return W_MIN
  if (n?.unit === 'membership') return 1.2
  const clamp = (x: number) => Math.max(W_MIN, Math.min(W_MAX, x))
  if (mode === 'dependence') return clamp(W_MIN + 2 * (Math.log10(s) + 2))
  if (n?.unit === 'US$') return clamp(W_MIN + 2 * (Math.log10(s) - 9))
  return clamp(2 + 1.5 * Math.log2(s))
}
export function widthLegend(n: NetConfig | null, mode: StrengthMode): { label: string; px: number }[] {
  const vals = mode === 'dependence' ? [0.01, 0.1, 1] : n?.unit === 'US$' ? [1e9, 1e10, 1e11] : n?.unit === 'points' ? [1, 2] : []
  return vals.map((v) => ({ label: mode === 'dependence' ? `${v * 100}%` : n?.unit === 'US$' ? fmtUsd(v) : `${v} pt${v > 1 ? 's' : ''}`, px: edgeWidth(v, n, mode) }))
}

// ---------------- colors: relationship type, never strength ----------------
export const EDGE_COLORS: Record<string, string> = {
  Oil: '#E69F00', Gas: '#56B4E9', Coal: '#B9A68E', Energy: '#E69F00', Agriculture: '#8FD18F',
  sanction: '#FF4D4D', alliance: '#9AA3B2', neutral: '#9AA3B2',
}
export function edgeColor(n: NetConfig | null, e: NetEdge): string {
  if (!n) return EDGE_COLORS.neutral
  if (n.color_rule === 'sanction') return EDGE_COLORS.sanction
  if (n.color_rule === 'fuel') return EDGE_COLORS[e.cls ?? ''] ?? EDGE_COLORS.neutral
  if (n.color_rule === 'commodity_class') {
    if (n.commodity && ({ crude_oil: 'Oil', natural_gas: 'Gas', coal: 'Coal' } as Record<string, string>)[n.commodity]) return EDGE_COLORS[({ crude_oil: 'Oil', natural_gas: 'Gas', coal: 'Coal' } as Record<string, string>)[n.commodity]]
    return EDGE_COLORS[n.class ?? ''] ?? EDGE_COLORS.neutral
  }
  return EDGE_COLORS.neutral
}
export function colorLegend(n: NetConfig | null): { label: string; color: string; dashed?: boolean }[] {
  if (!n) return []
  if (n.color_rule === 'fuel') return ['Oil', 'Gas', 'Coal'].map((f) => ({ label: f, color: EDGE_COLORS[f] }))
  if (n.color_rule === 'sanction') return [{ label: 'Sanctions (sender → target)', color: EDGE_COLORS.sanction, dashed: true }]
  if (n.color_rule === 'commodity_class') return [{ label: `${n.label.replace(' trade', '')} (${n.class})`, color: edgeColor(n, { s: '', t: '', w: 0 }) }]
  return [{ label: n.id === 'alliances' ? 'Membership' : 'Goods trade', color: EDGE_COLORS.neutral }]
}

// ---------------- nodes ----------------
/** Node size from weighted degree (sqrt scale) in [lo, hi]. */
export function nodeSize(deg: number | undefined, maxDeg: number, lo: number, hi: number): number {
  if (!deg || maxDeg <= 0) return lo
  return lo + (hi - lo) * Math.sqrt(deg / maxDeg)
}
/** Weighted degree of each node over the SHOWN edges (current network and filters). */
export function shownDegree(edges: NetEdge[], mode: StrengthMode): Map<string, number> {
  const d = new Map<string, number>()
  for (const e of edges) {
    const s = strength(e, mode) ?? 0
    d.set(e.s, (d.get(e.s) ?? 0) + s)
    d.set(e.t, (d.get(e.t) ?? 0) + s)
  }
  return d
}
export function topNodes(deg: Map<string, number>, n = 15): string[] {
  return [...deg.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k)
}
/** Community outline colors (Okabe-Ito order), for trade-type networks. */
export const COMMUNITY_COLORS = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#FFFFFF']
export const communityColor = (c: number | null | undefined) => (c == null ? null : COMMUNITY_COLORS[c % COMMUNITY_COLORS.length])

// ---------------- text ----------------
export function fmtUsd(v: number): string {
  const a = Math.abs(v)
  return a >= 1e12 ? `$${(v / 1e12).toFixed(1)}T` : a >= 1e9 ? `$${(v / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B` : a >= 1e6 ? `$${(v / 1e6).toFixed(0)}M` : a >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${v.toFixed(0)}`
}
export const pct = (x: number | undefined | null) => (x == null ? 'no data' : x < 0.001 ? '< 0.1%' : `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`)

/** Edge tooltip lines: from, to, value, year, share both ways, source. */
export function edgeTooltip(n: NetConfig, e: NetEdge, nameOf: (id: string) => string): string[] {
  const from = nameOf(e.s), to = nameOf(e.t)
  if (n.id === 'sanctions') {
    return [`${from} → ${to}`, `Sanctions: ${e.w} severity point${e.w > 1 ? 's' : ''} (${e.n_programs ?? 1} programme${(e.n_programs ?? 1) > 1 ? 's' : ''})`,
      `Source: ${(e.sources ?? [n.source]).join('; ')} · as of ${e.year ?? n.year}`]
  }
  if (n.id === 'alliances') return [`${from} — ${to}`, `Membership${e.status && e.status !== 'member' ? ` (${e.status.replace(/_/g, ' ')})` : ''}`, `Source: ${n.source} · ${n.year}`]
  return [`${from} → ${to}${e.cls && n.color_rule === 'fuel' ? ` · ${e.cls}` : ''}`, `${fmtUsd(e.w)} in ${n.year}`,
    `${pct(e.exp_share)} of ${from}'s exports · ${pct(e.imp_share)} of ${to}'s imports`, `Source: ${n.source} (${n.license})`]
}

// ---------------- geometry ----------------
/** Spherical mean of points (alliance hubs sit at the mean of their members). */
export function sphericalMean(pts: { lat: number; lng: number }[]): { lat: number; lng: number } | null {
  if (!pts.length) return null
  const r = Math.PI / 180
  let x = 0, y = 0, z = 0
  for (const p of pts) { x += Math.cos(p.lat * r) * Math.cos(p.lng * r); y += Math.cos(p.lat * r) * Math.sin(p.lng * r); z += Math.sin(p.lat * r) }
  return { lat: Math.atan2(z, Math.hypot(x, y)) / r, lng: Math.atan2(y, x) / r }
}

/** Deterministic LCG for d3-force (fixed seed, reproducible layouts). */
export function seededRandom(seed = 42): () => number {
  let s = seed >>> 0
  return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296 }
}

// ---------------- per-tab, per-mode slider settings ----------------
/** Top K steps; the last step is "all edges". */
export const K_STEPS: number[] = [...Array.from({ length: 20 }, (_, i) => (i + 1) * 25), Infinity]
export interface TabSettings { kIdx: number; minIdx: number }
/** Each tab's own default: membership and sanctions edges are few and their cut would be arbitrary, so they show all. */
export function defaultSettings(tab: string): TabSettings {
  return { kIdx: tab === 'alliances' || tab === 'sanctions' ? K_STEPS.length - 1 : K_STEPS.indexOf(150), minIdx: 0 }
}
export const settingsKey = (tab: string, mode: StrengthMode) => `${tab}:${mode}`
export function getSettings(store: Record<string, TabSettings>, tab: string, mode: StrengthMode): TabSettings {
  return store[settingsKey(tab, mode)] ?? defaultSettings(tab)
}
export function putSettings(store: Record<string, TabSettings>, tab: string, mode: StrengthMode, patch: Partial<TabSettings>): Record<string, TabSettings> {
  return { ...store, [settingsKey(tab, mode)]: { ...getSettings(store, tab, mode), ...patch } }
}
/** Slider value text with its unit. */
export function kLabel(k: number, total: number): string { return Number.isFinite(k) ? `${k} edges` : `All (${total.toLocaleString('en-US')})` }
export function minLabel(n: NetConfig | null, mode: StrengthMode, v: number): string {
  if (!v) return 'none'
  if (mode === 'dependence') return `≥ ${v * 100}% share`
  if (n?.unit === 'US$') return `≥ ${fmtUsd(v)}`
  return `≥ ${v} severity pt${v > 1 ? 's' : ''}`
}

// ---------------- fitting the graph into its canvas ----------------
/** Scale and offset that frame every point (with its radius) inside a w × h canvas with `pad` px on each side. */
export function fitView(pts: { x: number; y: number; r?: number }[], w: number, h: number, pad = 40, maxK = 4): { k: number; x: number; y: number } {
  if (!pts.length) return { k: 1, x: w / 2, y: h / 2 }
  const x0 = Math.min(...pts.map((p) => p.x - (p.r ?? 0))), x1 = Math.max(...pts.map((p) => p.x + (p.r ?? 0)))
  const y0 = Math.min(...pts.map((p) => p.y - (p.r ?? 0))), y1 = Math.max(...pts.map((p) => p.y + (p.r ?? 0)))
  const k = Math.min((w - 2 * pad) / Math.max(1, x1 - x0), (h - 2 * pad) / Math.max(1, y1 - y0), maxK)
  return { k, x: w / 2 - (k * (x0 + x1)) / 2, y: h / 2 - (k * (y0 + y1)) / 2 }
}

// ---------------- names ----------------
const SHORT: Record<string, string> = {
  'United Kingdom of Great Britain and Northern Ireland': 'United Kingdom', "China (the People's Republic of)": 'China',
  'United States of America': 'United States', 'Russian Federation': 'Russia', 'Republic of Korea': 'South Korea',
  "Democratic People's Republic of Korea": 'North Korea', 'Democratic Republic of the Congo': 'DR Congo',
  "Lao People's Democratic Republic": 'Laos', 'Syrian Arab Republic': 'Syria', 'United Republic of Tanzania': 'Tanzania',
  'Republic of Moldova': 'Moldova', 'Viet Nam': 'Vietnam', 'Brunei Darussalam': 'Brunei', 'Central African Republic': 'Central African Rep.',
  'European Union': 'EU', 'UN Security Council': 'UN Security Council',
}
/** Short display name: known overrides, then the part before a parenthesis or comma ("Iran (Islamic Republic of)" → "Iran"). */
export function shortName(name: string): string {
  if (SHORT[name]) return SHORT[name]
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,.*$/, '').trim() || name
}

/** Ranking options that mean something for the network (partner concentration is meaningless for memberships). */
export function rankOptions(n: NetConfig | null): ('deg' | 'btw' | 'hhi')[] {
  return n?.id === 'alliances' ? ['deg', 'btw'] : ['deg', 'btw', 'hhi']
}

/** Labels to draw: priority order (focus, hovered, focus neighbours, hubs, then the rest by size); a label that would
 *  overlap one already placed is skipped. Boxes are screen rectangles. */
export function placeLabels<T extends { id: string; x: number; y: number; w: number; h: number }>(cands: T[]): T[] {
  const placed: T[] = []
  for (const c of cands) {
    if (placed.some((p) => c.x < p.x + p.w + 2 && p.x < c.x + c.w + 2 && c.y < p.y + p.h && p.y < c.y + c.h)) continue
    placed.push(c)
  }
  return placed
}
