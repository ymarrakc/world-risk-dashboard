// Hatching for the disputed-areas overlay: short diagonal strokes clipped to a polygon, plus its
// outline. Pure geometry (tested): every stroke lies inside its polygon and every outline is a
// closed ring, so nothing ever connects two places.

type Pt = [number, number] // [lng, lat]

const rot = ([x, y]: Pt, s: number): Pt => [x * Math.SQRT1_2 - s * y * Math.SQRT1_2, s * x * Math.SQRT1_2 + y * Math.SQRT1_2]

/** Diagonal (45°) hatch segments inside the polygon (outer rings minus holes), `spacing` degrees apart. */
export function hatchSegments(rings: Pt[][], spacing = 0.35): [Pt, Pt][] {
  const R = rings.map((r) => r.map((p) => rot(p, 1)))
  const ys = R.flat().map((p) => p[1])
  const out: [Pt, Pt][] = []
  for (let y = Math.ceil(Math.min(...ys) / spacing) * spacing; y <= Math.max(...ys); y += spacing) {
    const xs: number[] = []
    for (const r of R) {
      for (let i = 0; i < r.length - 1; i++) {
        const [a, b] = [r[i], r[i + 1]]
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
      }
    }
    xs.sort((p, q) => p - q)
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([rot([xs[i], y], -1), rot([xs[i + 1], y], -1)])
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

export interface OverlayPath { kind: 'hatch' | 'outline'; points: [number, number, number][]; group: string }

/** Paths for the globe: hatch strokes and dashed outlines at a small altitude above the countries. */
export function overlayPaths(features: { properties: { group: string }; geometry: { type: string; coordinates: unknown } }[], alt = 0.016): OverlayPath[] {
  const out: OverlayPath[] = []
  for (const f of features) {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as Pt[][][]
    for (const poly of polys) {
      for (const ring of poly) out.push({ kind: 'outline', group: f.properties.group, points: ring.map(([x, y]) => [y, x, alt]) })
      for (const [a, b] of hatchSegments(poly)) out.push({ kind: 'hatch', group: f.properties.group, points: [[a[1], a[0], alt], [b[1], b[0], alt]] })
    }
  }
  return out
}
