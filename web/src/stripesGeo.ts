// Stage 1.4: stripe geometry for the related countries (reuses the disputed-areas hatching code).
// Output is batched by color so the globe draws each color in a single call.
import { hatchLines, inside } from './hatch'
import { STRIPE_CONFLICT, STRIPE_SANCTION, type StripeInfo } from './relstripes'

type Pt = [number, number] // [lng, lat]
interface Feat { properties: { iso3: string }; geometry: { type: string; coordinates: unknown } }

export interface StripeBatch { color: string; dir: '/' | '\\'; /** flat [lng, lat] endpoint pairs, one pair per short segment */ segs: number[] }

/** Degrees between stripes (on the 45° diagonal). */
export const STRIPE_SPACING = 1.3
/** A country with fewer stripes than this gets a solid tint instead (too small to read stripes). */
export const MIN_STRIPES = 3
const MAX_STEP = 1 // degrees: segments are split so they follow the globe's curvature

const polysOf = (g: Feat['geometry']): Pt[][][] => (g.type === 'Polygon' ? [g.coordinates as Pt[][]] : (g.coordinates as Pt[][][]))

function pushSeg(out: number[], a: Pt, b: Pt) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / MAX_STEP))
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n
    out.push(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0, a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
  }
}

export function primaryStripeColor(s: StripeInfo): string {
  return s.hostile === 'conflict' ? STRIPE_CONFLICT : s.hostile === 'sanction' ? STRIPE_SANCTION : s.coop[0]
}

/** Stripes for every related country that has a polygon; `tiny` lists the countries too small for stripes
 *  (they get a solid tint), including those with no polygon at this map scale. */
export function buildStripes(features: Feat[], stripes: Map<string, StripeInfo>, spacing = STRIPE_SPACING): { batches: StripeBatch[]; tiny: Set<string> } {
  const batches = new Map<string, StripeBatch>()
  const batch = (color: string, dir: '/' | '\\') => {
    const k = color + dir
    if (!batches.has(k)) batches.set(k, { color, dir, segs: [] })
    return batches.get(k)!
  }
  const tiny = new Set(stripes.keys())
  for (const f of features) {
    const s = stripes.get(f.properties.iso3)
    if (!s) continue
    // hatch in a locally east-west-scaled plane (x * cos(latitude)), so stripes keep a 45° look and an even
    // spacing at high latitudes too, then scale back
    const raw = polysOf(f.geometry)
    const lats = raw.flat(2).map((p) => p[1])
    const k = Math.max(0.25, Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI / 180))
    const polys = raw.map((poly) => poly.map((ring) => ring.map(([x, y]) => [x * k, y] as Pt)))
    const back = (l: { a: Pt; b: Pt; k: number }) => ({ a: [l.a[0] / k, l.a[1]] as Pt, b: [l.b[0] / k, l.b[1]] as Pt, k: l.k })
    const coopLines = s.coop.length ? polys.flatMap((p) => hatchLines(p, spacing, 1)).map(back) : []
    const hostLines = s.hostile ? polys.flatMap((p) => hatchLines(p, spacing, -1)).map(back) : []
    if (Math.max(coopLines.length, hostLines.length) < MIN_STRIPES) continue
    tiny.delete(f.properties.iso3)
    for (const l of coopLines) pushSeg(batch(s.coop[((l.k % s.coop.length) + s.coop.length) % s.coop.length], '\\').segs, l.a, l.b)
    const hc = s.hostile === 'conflict' ? STRIPE_CONFLICT : STRIPE_SANCTION
    for (const l of hostLines) pushSeg(batch(hc, '/').segs, l.a, l.b)
  }
  return { batches: [...batches.values()], tiny }
}

/** Point-in-country lookup (bounding boxes first), used to tell which country a disputed-area stroke lies on. */
export function countryLocator(features: Feat[]): (p: Pt) => string | null {
  const idx = features.map((f) => {
    const polys = polysOf(f.geometry)
    const pts = polys.flat(2)
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    return { iso: f.properties.iso3, polys, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  })
  return (p) => {
    for (const c of idx) {
      if (p[0] < c.box[0] || p[0] > c.box[2] || p[1] < c.box[1] || p[1] > c.box[3]) continue
      if (c.polys.some((poly) => inside(p, poly))) return c.iso
    }
    return null
  }
}
