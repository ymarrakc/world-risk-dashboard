// Stage 4: compare mode. Pure helpers (unit-tested): routing, true-scale maps in a Lambert azimuthal
// equal-area projection centred on each country (same km per pixel for both), main-landmass selection.
import type { Admin1File } from './types'

type Pt = [number, number] // [lng, lat]
export const EARTH_R_KM = 6371.0088

// ---------- routing ----------
export function compareHash(a: string, b: string): string { return `#/compare/${a}/${b}` }
export function parseCompareHash(h: string): { a: string; b: string } | null {
  const m = h.match(/^#\/compare\/([A-Z]{3})\/([A-Z]{3})\b/)
  return m ? { a: m[1], b: m[2] } : null
}
/** Valid pair = two different known countries (the same country can't be chosen twice). */
export function validPair(a: string | null | undefined, b: string | null | undefined, known: Set<string>): boolean {
  return !!a && !!b && a !== b && known.has(a) && known.has(b)
}

// ---------- projection ----------
/** Lambert azimuthal equal-area projection centred on (lat0, lng0), in km; north up. Equal-area, so drawn
 *  areas compare truly between the two maps when both use the same km-per-pixel. */
export function laea(lat0: number, lng0: number): (p: Pt) => [number, number] {
  const r = Math.PI / 180
  const f0 = lat0 * r, l0 = lng0 * r
  const s0 = Math.sin(f0), c0 = Math.cos(f0)
  return ([lng, lat]) => {
    const f = lat * r
    let dl = lng * r - l0
    if (dl > Math.PI) dl -= 2 * Math.PI
    if (dl < -Math.PI) dl += 2 * Math.PI
    const cf = Math.cos(f), sf = Math.sin(f)
    const k = Math.sqrt(2 / (1 + s0 * sf + c0 * cf * Math.cos(dl)))
    return [EARTH_R_KM * k * cf * Math.sin(dl), EARTH_R_KM * k * (c0 * sf - s0 * cf * Math.cos(dl))]
  }
}

/** Shoelace area of a projected ring (absolute). */
export function ringArea(ring: [number, number][]): number {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1])
  return Math.abs(a / 2)
}

const bbox = (pts: Pt[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  return { x0, y0, x1, y1 }
}

export interface MapShape {
  iso3: string
  /** one entry per region (or a single outline) with its projected rings, in km */
  regions: { name: string; rings: [number, number][][] }[]
  cities: { name: string; capital: boolean; xy: [number, number] }[]
  /** projected extent in km */
  box: { x0: number; y0: number; x1: number; y1: number }
  /** drawn area in km² (projected, equal-area) */
  areaKm2: number
  /** some polygons were left out (overseas territories / outlying parts) */
  outlying: boolean
  /** true = admin-1 regions drawn; false = plain outline ("regional boundaries not available") */
  hasRegions: boolean
}

/** Main landmass only. The anchor is the largest polygon of the country's own outline (Natural Earth 110m, when
 *  the country has one; else its largest region polygon); every region polygon whose bounding box meets the
 *  anchor's box grown by 35% is kept (Hokkaido with Honshu, Corsica with France; overseas territories, Alaska
 *  and Hawaii are dropped). Regions alone can't be the anchor: a country's main island is split across them. */
export function buildShape(file: Admin1File, outline?: { type: string; coordinates: unknown } | null): MapShape {
  const feats = file.regions.features
  const polys: { region: number; ring: Pt[][]; area: number }[] = []
  // a rough planar area in degrees² (cos-latitude weighted) is enough to find the largest polygon
  feats.forEach((f, region) => {
    const g = f.geometry as { type: string; coordinates: unknown }
    const ps = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Pt[][][]
    for (const p of ps) {
      const outer = p[0]
      const lat = outer.reduce((s, q) => s + q[1], 0) / outer.length
      const k = Math.cos(lat * Math.PI / 180)
      polys.push({ region, ring: p, area: ringArea(outer.map(([x, y]) => [x * k, y])) })
    }
  })
  const roughArea = (ring: Pt[]) => {
    const lat = ring.reduce((s, q) => s + q[1], 0) / ring.length
    const k = Math.cos(lat * Math.PI / 180)
    return ringArea(ring.map(([x, y]) => [x * k, y]))
  }
  const outlinePolys = outline ? ((outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates) as Pt[][][]) : []
  const anchor = outlinePolys.length
    ? outlinePolys.reduce((a, b) => (roughArea(b[0]) > roughArea(a[0]) ? b : a))[0]
    : polys.reduce((a, b) => (b.area > a.area ? b : a)).ring[0]
  const bb = bbox(anchor)
  const gx = (bb.x1 - bb.x0) * 0.35, gy = (bb.y1 - bb.y0) * 0.35
  const grown = { x0: bb.x0 - gx, x1: bb.x1 + gx, y0: bb.y0 - gy, y1: bb.y1 + gy }
  const keep = polys.filter((p) => {
    const b = bbox(p.ring[0])
    return !(b.x1 < grown.x0 || b.x0 > grown.x1 || b.y1 < grown.y0 || b.y0 > grown.y1)
  })
  const total = polys.reduce((s, p) => s + p.area, 0), kept = keep.reduce((s, p) => s + p.area, 0)
  const kb = bbox(keep.flatMap((p) => p.ring[0]))
  const proj = laea((kb.y0 + kb.y1) / 2, (kb.x0 + kb.x1) / 2)
  const byRegion = new Map<number, [number, number][][]>()
  for (const p of keep) {
    const list = byRegion.get(p.region) ?? []
    for (const ring of p.ring) list.push(ring.map(proj))
    byRegion.set(p.region, list)
  }
  const regions = [...byRegion.entries()].map(([i, rings]) => ({ name: feats[i].properties.name, rings }))
  const pts = regions.flatMap((r) => r.rings.flat())
  // area = outer rings minus holes, per polygon (holes follow their outer ring in the kept list)
  let areaKm2 = 0
  for (const p of keep) p.ring.forEach((ring, i) => { areaKm2 += (i === 0 ? 1 : -1) * ringArea(ring.map(proj)) })
  const inside = (c: { lat: number; lng: number }) => c.lng >= grown.x0 && c.lng <= grown.x1 && c.lat >= grown.y0 && c.lat <= grown.y1
  const top = file.cities.filter(inside)
  const shown = [...top.filter((c) => c.capital), ...top.filter((c) => !c.capital).slice(0, 3)]
  return {
    iso3: file.iso3, regions, box: bbox(pts as Pt[]), areaKm2, outlying: total > 0 && (total - kept) / total > 0.005,
    hasRegions: feats.length > 1, cities: shown.map((c) => ({ name: c.name, capital: c.capital, xy: proj([c.lng, c.lat]) })),
  }
}

export type ScaleMode = 'true' | 'fit'
export const MIN_VISIBLE_PX = 26
export const INSET_RATIO = 40

/** Pixels per km for each map. 'true': one shared scale so both fit their frames (relative size is true);
 *  'fit': each fills its own frame. `tiny` = the smaller country is drawn at a minimum size and gets a
 *  magnified inset (only in true scale when the area ratio exceeds INSET_RATIO). */
export function scales(a: MapShape, b: MapShape, mode: ScaleMode, w: number, h: number): { a: number; b: number; tiny: 'a' | 'b' | null } {
  const fit = (s: MapShape) => Math.min(w / Math.max(1, s.box.x1 - s.box.x0), h / Math.max(1, s.box.y1 - s.box.y0))
  if (mode === 'fit') return { a: fit(a), b: fit(b), tiny: null }
  const k = Math.min(fit(a), fit(b))
  const ratio = Math.max(a.areaKm2, b.areaKm2) / Math.max(1e-9, Math.min(a.areaKm2, b.areaKm2))
  return { a: k, b: k, tiny: ratio > INSET_RATIO ? (a.areaKm2 < b.areaKm2 ? 'a' : 'b') : null }
}

/** "Japan is about 2.3× the size of Tunisia" from the published Area values. */
export function sizeSentence(nameA: string, areaA: number | null | undefined, nameB: string, areaB: number | null | undefined): string | null {
  if (!areaA || !areaB) return null
  const [big, small, r] = areaA >= areaB ? [nameA, nameB, areaA / areaB] : [nameB, nameA, areaB / areaA]
  if (r < 1.05) return `${nameA} and ${nameB} are about the same size`
  return `${big} is about ${r >= 10 ? Math.round(r).toLocaleString('en-US') : r.toFixed(1)}× the size of ${small}`
}

/** A round scale-bar length (km) about a quarter of the frame width. */
export function scaleBarKm(pxPerKm: number, w: number): number {
  const target = (w / 4) / pxPerKm
  const p = 10 ** Math.floor(Math.log10(target))
  return [1, 2, 5, 10].map((m) => m * p).reduce((best, x) => (Math.abs(x - target) < Math.abs(best - target) ? x : best), p)
}

/** SVG path for projected rings at a given scale, centred in a w × h frame (north up: y is flipped). */
export function pathFor(rings: [number, number][][], box: MapShape['box'], k: number, w: number, h: number): string {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2
  return rings.map((r) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${(w / 2 + (x - cx) * k).toFixed(1)},${(h / 2 - (y - cy) * k).toFixed(1)}`).join('') + 'Z').join('')
}
export function pointFor([x, y]: [number, number], box: MapShape['box'], k: number, w: number, h: number): [number, number] {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2
  return [w / 2 + (x - cx) * k, h / 2 - (y - cy) * k]
}
