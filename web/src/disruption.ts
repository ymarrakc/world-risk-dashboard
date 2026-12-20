// Disruption ("what if") mode: an EXPOSURE estimate, not a forecast. Pure, unit-tested helpers.
// Never part of the risk score. Static 2024 trade shares; no price effects, no rerouting by third parties, no stockpiles.
import { smoothRoute, type RoutesFile } from './routes'

/** A scenario: chokepoint reductions (0..1), removed network nodes, cut country pairs, and targets cut off from their sanction senders. */
export interface Scenario { cp: Record<string, number>; nodes: string[]; cuts: [string, string][]; sanc: string[] }
export const EMPTY: Scenario = { cp: {}, nodes: [], cuts: [], sanc: [] }
export const isEmpty = (s: Scenario) => !Object.keys(s.cp).length && !s.nodes.length && !s.cuts.length && !s.sanc.length
export const hasMaritime = (s: Scenario) => Object.values(s.cp).some((r) => r > 0)
export const hasNetwork = (s: Scenario) => !!(s.nodes.length || s.cuts.length || s.sanc.length)

export const LEVELS = [0, 0.25, 0.5, 1] as const
export const levelLabel = (r: number) => (r >= 1 ? 'closed' : r > 0 ? `reduced ${Math.round(r * 100)}%` : 'open')

export const PRESETS: { id: string; label: string; scenario: Scenario }[] = [
  { id: 'hormuz', label: 'Strait of Hormuz closed', scenario: { ...EMPTY, cp: { hormuz: 1 } } },
  { id: 'red_sea', label: 'Suez and Bab-el-Mandeb closed', scenario: { ...EMPTY, cp: { suez: 1, bab_el_mandeb: 1 } } },
  { id: 'panama', label: 'Panama drought (50%)', scenario: { ...EMPTY, cp: { panama: 0.5 } } },
  { id: 'taiwan', label: 'Taiwan Strait blockade', scenario: { ...EMPTY, cp: { taiwan_strait: 1 } } },
  { id: 'russia', label: 'Russia sanctioned (trade with its sanction senders cut)', scenario: { ...EMPTY, sanc: ['RUS'] } },
  { id: 'cut_chn_usa', label: 'Cut China–US trade', scenario: { ...EMPTY, cuts: [['CHN', 'USA']] } },
]

// ---------- URL: ?scn=cp.hormuz.100~node.RUS~cut.CHN.USA~sanc.RUS ----------
const ID = /^[A-Za-z0-9:_]+$/
export function encodeScenario(s: Scenario): string {
  const t: string[] = []
  for (const [id, r] of Object.entries(s.cp).sort()) if (r > 0) t.push(`cp.${id}.${Math.round(Math.min(1, r) * 100)}`)
  for (const n of [...s.nodes].sort()) t.push(`node.${n}`)
  for (const [a, b] of s.cuts.map(([x, y]) => (x < y ? [x, y] : [y, x])).sort()) t.push(`cut.${a}.${b}`)
  for (const n of [...s.sanc].sort()) t.push(`sanc.${n}`)
  return t.join('~')
}
/** Tolerant decoder: unknown or malformed tokens are dropped, never thrown. */
export function decodeScenario(q: string | null | undefined): Scenario {
  const s: Scenario = { cp: {}, nodes: [], cuts: [], sanc: [] }
  for (const tok of (q ?? '').split('~')) {
    const p = tok.split('.')
    if (p[0] === 'cp' && p.length === 3 && ID.test(p[1])) {
      const pct = Number(p[2])
      if (Number.isFinite(pct) && pct > 0 && pct <= 100) s.cp[p[1]] = pct / 100
    } else if (p[0] === 'node' && p.length === 2 && ID.test(p[1]) && !s.nodes.includes(p[1])) s.nodes.push(p[1])
    else if (p[0] === 'cut' && p.length === 3 && ID.test(p[1]) && ID.test(p[2]) && p[1] !== p[2]) s.cuts.push([p[1], p[2]])
    else if (p[0] === 'sanc' && p.length === 2 && ID.test(p[1]) && !s.sanc.includes(p[1])) s.sanc.push(p[1])
  }
  return s
}

// ---------- maritime exposure ----------
export type ProductClass = 'oil' | 'lng' | 'grain' | 'manufactures' | 'other'
export interface ExposureGroup { cps: string[]; v: number; by_class: Partial<Record<ProductClass, number>> }
export interface ExposureCountry { total: number; by_class: Partial<Record<ProductClass, number>>; groups: ExposureGroup[] }
export interface ExposureFile {
  informational_only: true; year: number; unit: string; source: string; source_url: string; license: string
  classes: Record<ProductClass, string>; estimated: string[]; not_estimated: Record<string, string>; method: string
  countries: Record<string, ExposureCountry>
}
export interface ExposureResult { iso3: string; value: number; share: number; total: number; byClass: Partial<Record<ProductClass, number>> }

/**
 * Trade at risk for one country: each group of trade (the set of chokepoints it crosses) counts once, at the LARGEST
 * reduction among its chokepoints, so trade crossing two disrupted chokepoints is not double-counted.
 */
export function exposureOf(c: ExposureCountry, cp: Record<string, number>, iso3 = ''): ExposureResult {
  let value = 0
  const byClass: Partial<Record<ProductClass, number>> = {}
  for (const g of c.groups) {
    const r = Math.max(0, ...g.cps.map((id) => Math.min(1, cp[id] ?? 0)))
    if (!(r > 0)) continue
    value += g.v * r
    for (const [k, v] of Object.entries(g.by_class) as [ProductClass, number][]) byClass[k] = (byClass[k] ?? 0) + v * r
  }
  return { iso3, value, share: c.total > 0 ? value / c.total : 0, total: c.total, byClass }
}

/** Every country with data, most exposed first (countries with no exposed trade are left out). */
export function rankExposure(file: ExposureFile, cp: Record<string, number>): ExposureResult[] {
  return Object.entries(file.countries).map(([iso, c]) => exposureOf(c, cp, iso)).filter((r) => r.value > 0)
    .sort((a, b) => b.share - a.share || b.value - a.value)
}

/** Disrupted chokepoints whose country exposure cannot be estimated (with the reason). */
export const notEstimated = (file: ExposureFile, cp: Record<string, number>) =>
  Object.keys(cp).filter((id) => cp[id] > 0 && file.not_estimated[id]).map((id) => ({ id, reason: file.not_estimated[id] }))

/** Top product classes of an exposure, largest first. */
export const topClasses = (r: ExposureResult, n = 3) =>
  (Object.entries(r.byClass) as [ProductClass, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n)

// ---------- routes: affected lines and alternatives ----------
export interface Bypass { id: string; name: string; for: string[]; note: string; waypoints: [number, number][]; original: [number, number][] }
export type RoutesWithBypasses = RoutesFile & { bypasses?: Bypass[]; no_sea_alternative?: Record<string, string>; speed_knots?: number; speed_note?: string }

const R = 6371
export function haversineKm([a, b]: [number, number], [c, d]: [number, number]): number {
  const r = Math.PI / 180, dLat = (c - a) * r, dLng = (d - b) * r
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)))
}
export const pathKm = (pts: [number, number][]) => pts.slice(1).reduce((s, p, i) => s + haversineKm(pts[i], p), 0)
/** Length of a stylized line as drawn (smoothed). */
export const lineKm = (waypoints: [number, number][]) => pathKm(smoothRoute(waypoints, 0.25))
export const kmPerDay = (knots: number) => knots * 1.852 * 24

/** Routes through a disrupted chokepoint, with the largest reduction among them. */
export function affectedRoutes(file: RoutesFile, cp: Record<string, number>): Map<string, { r: number; via: string[] }> {
  const out = new Map<string, { r: number; via: string[] }>()
  for (const rt of file.routes) {
    const via = rt.chokepoints.filter((id) => (cp[id] ?? 0) > 0)
    if (via.length) out.set(rt.id, { r: Math.max(...via.map((id) => cp[id])), via })
  }
  return out
}

/** Alternatives that apply: any bypass whose chokepoint is disrupted; added distance from the two drawn lines. */
export function activeBypasses(file: RoutesWithBypasses, cp: Record<string, number>) {
  const knots = file.speed_knots ?? 14
  return (file.bypasses ?? []).filter((b) => b.for.some((id) => (cp[id] ?? 0) > 0)).map((b) => {
    const alt = lineKm(b.waypoints), orig = lineKm(b.original)
    const added = alt - orig
    return { ...b, altKm: alt, origKm: orig, addedKm: added, addedDays: added / kmPerDay(knots) }
  })
}

// ---------- network removal ----------
export interface Edge { s: string; t: string; w: number }
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Expand "sanc.X" into cut pairs: X with every country that sanctions it (bloc senders expanded to their members). */
export function sanctionCuts(target: string, sanctions: Edge[], blocMembers: Record<string, string[]>): [string, string][] {
  const senders = new Set<string>()
  for (const e of sanctions) if (e.t === target) for (const m of blocMembers[e.s] ?? [e.s]) if (m !== target) senders.add(m)
  return [...senders].sort().map((s) => [target, s])
}

export function removedEdge(e: Edge, nodes: Set<string>, cuts: Set<string>) {
  return nodes.has(e.s) || nodes.has(e.t) || cuts.has(pairKey(e.s, e.t))
}

/** Number of connected components (edges treated as undirected) among the nodes that have at least one edge. */
export function components(edges: Edge[]): number {
  const parent = new Map<string, string>()
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; let y = x; while (parent.get(y) !== r) { const n = parent.get(y)!; parent.set(y, r); y = n } return r }
  for (const e of edges) {
    for (const n of [e.s, e.t]) if (!parent.has(n)) parent.set(n, n)
    const a = find(e.s), b = find(e.t)
    if (a !== b) parent.set(a, b)
  }
  let n = 0
  for (const [k] of parent) if (find(k) === k) n++
  return n
}

export interface NodeImpact { id: string; before: number; after: number; lost: number; lostShare: number; isolated: boolean; removed: boolean }
export interface NetworkImpact { nodes: NodeImpact[]; removedEdges: number; lostTotal: number; componentsBefore: number; componentsAfter: number; isolated: string[] }

/**
 * Remove nodes and cut pairs; recompute each remaining node's weighted degree (sum of its edge weights, in + out).
 * lost = before - after; lostShare = lost / before. Isolated = had edges before, none after (and not itself removed).
 */
export function networkImpact(edges: Edge[], removeNodes: string[], cutPairs: [string, string][]): NetworkImpact {
  const nodes = new Set(removeNodes), cuts = new Set(cutPairs.map(([a, b]) => pairKey(a, b)))
  const before = new Map<string, number>(), after = new Map<string, number>()
  const kept: Edge[] = []
  let removedEdges = 0, lostTotal = 0
  for (const e of edges) {
    for (const n of [e.s, e.t]) before.set(n, (before.get(n) ?? 0) + e.w)
    if (removedEdge(e, nodes, cuts)) { removedEdges++; lostTotal += e.w; continue }
    kept.push(e)
    for (const n of [e.s, e.t]) after.set(n, (after.get(n) ?? 0) + e.w)
  }
  const out: NodeImpact[] = [...before.entries()].map(([id, b]) => {
    const removed = nodes.has(id), a = removed ? 0 : after.get(id) ?? 0
    return { id, before: b, after: a, lost: b - a, lostShare: b > 0 ? (b - a) / b : 0, isolated: !removed && b > 0 && a === 0, removed }
  }).sort((x, y) => y.lost - x.lost)
  return { nodes: out, removedEdges, lostTotal, componentsBefore: components(edges), componentsAfter: components(kept),
    isolated: out.filter((n) => n.isolated).map((n) => n.id) }
}

// ---------- CSV ----------
export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  const q = (v: string | number | null) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return [header, ...rows].map((r) => r.map(q).join(',')).join('\n') + '\n'
}
