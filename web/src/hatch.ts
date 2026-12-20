// Hatching for the disputed-areas overlay: short diagonal strokes clipped to a polygon, plus its
// outline. Pure geometry (tested): every stroke lies inside its polygon and every outline is a
// closed ring, so nothing ever connects two places.

type Pt = [number, number] // [lng, lat]

const rot = ([x, y]: Pt, s: 1 | -1): Pt => [x * Math.SQRT1_2 - s * y * Math.SQRT1_2, s * x * Math.SQRT1_2 + y * Math.SQRT1_2]

/** Diagonal (45°) hatch segments inside the polygon (outer rings minus holes), `spacing` degrees apart.
 *  dir 1 = "\\" strokes (the default), dir -1 = "/" strokes. */
export function hatchSegments(rings: Pt[][], spacing = 0.35, dir: 1 | -1 = 1): [Pt, Pt][] {
  return hatchLines(rings, spacing, dir).map((l) => [l.a, l.b])
}

/** Same as hatchSegments, plus each stroke's global line index k (adjacent strokes differ by 1, and the
 *  index is the same across neighbouring polygons), used to alternate stripe colors. */
export function hatchLines(rings: Pt[][], spacing = 0.35, dir: 1 | -1 = 1): { a: Pt; b: Pt; k: number }[] {
  const R = rings.map((r) => r.map((p) => rot(p, dir)))
  const ys = R.flat().map((p) => p[1])
  const out: { a: Pt; b: Pt; k: number }[] = []
  for (let k = Math.ceil(Math.min(...ys) / spacing); k * spacing <= Math.max(...ys); k++) {
    const y = k * spacing
    const xs: number[] = []
    for (const r of R) {
      for (let i = 0; i < r.length - 1; i++) {
        const [a, b] = [r[i], r[i + 1]]
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
      }
    }
    xs.sort((p, q) => p - q)
    for (let i = 0; i + 1 < xs.length; i += 2) out.push({ a: rot([xs[i], y], -dir as 1 | -1), b: rot([xs[i + 1], y], -dir as 1 | -1), k })
  }
  return out
}

/** Even-odd point-in-polygon test (used by the tests). */
export function inside([x, y]: Pt, rings: Pt[][]): boolean {
  let c = false
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c
  }
  return c
}

export interface OverlayPath {
  kind: 'hatch' | 'outline' | 'route'; points: [number, number, number][]; group: string
  /** trade routes only: route id, ready-made tooltip lines, highlighted / dimmed, seasonal (dashed) */
  routeId?: string; lines?: string[]; highlight?: boolean; seasonal?: boolean
  /** trade routes are drawn as three stacked strokes: a wide invisible hit area, a dark halo, the purple line */
  layer?: 'hit' | 'halo' | 'line'
  /** disruption scenario: route through a disrupted chokepoint (red) or a drawn alternative (green, dashed) */
  tone?: 'affected' | 'alt'
  /** country (ISO3) the stroke lies on, when a locator is given (used to dim it in focus mode) */
  owner?: string | null
  /** drawn faint (focus mode, stroke not on the focused country) */
  dim?: boolean
  /** hover text: area name and its classification note */
  label?: string
}

type OverlayFeature = { properties: { group: string; name?: string; note?: string; un_note?: string }; geometry: { type: string; coordinates: unknown } }

/** Paths for the globe: hatch strokes and dashed outlines at a small altitude above the countries. */
export function overlayPaths(features: OverlayFeature[], alt = 0.016, locate?: (p: Pt) => string | null): OverlayPath[] {
  const out: OverlayPath[] = []
  for (const f of features) {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Pt[][][]
    const label = [f.properties.name, f.properties.note, f.properties.un_note].filter(Boolean).join(' ')
    for (const poly of polys) {
      const hatch: OverlayPath[] = []
      for (const [a, b] of hatchSegments(poly)) {
        const owner = locate ? locate([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) : undefined
        hatch.push({ kind: 'hatch', group: f.properties.group, points: [[a[1], a[0], alt], [b[1], b[0], alt]], owner, label })
      }
      // the outline belongs to the country most of its strokes lie on
      const counts = new Map<string | null | undefined, number>()
      hatch.forEach((h) => counts.set(h.owner, (counts.get(h.owner) ?? 0) + 1))
      const owner = locate ? [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? locate(poly[0][0]) : undefined
      for (const ring of poly) out.push({ kind: 'outline', group: f.properties.group, points: ring.map(([x, y]) => [y, x, alt]), owner, label })
      out.push(...hatch)
    }
  }
  return out
}
