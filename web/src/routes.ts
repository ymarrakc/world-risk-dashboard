// Stylized main shipping routes (hand-drawn waypoint lists; NOT vessel tracks). Pure helpers, unit-tested.

export interface ShippingRoute {
  id: string; name: string; chokepoints: string[]; waypoints: [number, number][]; note: string; seasonal?: boolean
}
export interface RoutesFile { stylized: true; as_of: string; disclaimer: string; source: string; routes: ShippingRoute[] }

export const ROUTE_COLOR = '#B388FF'
export const CHOKE_COLOR = '#22D3EE'

/** One "Maritime chokepoints & trade routes" layer. Old links (?layers=chokepoints or ?layers=routes) still turn it on. */
export const maritimeFromLayers = (layers: string | null) => /chokepoints|routes|maritime/.test(layers ?? '')

/** Unwrap longitudes so consecutive points never jump across the antimeridian. */
function unwrap(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  let prev = 0
  for (const [lat, lng] of pts) {
    let x = lng
    if (out.length) { while (x - prev > 180) x -= 360; while (prev - x > 180) x += 360 }
    out.push([lat, x]); prev = x
  }
  return out
}

/**
 * Smooth a waypoint list with a centripetal Catmull-Rom spline (it passes through every waypoint and,
 * unlike the uniform form, never loops or overshoots at sharp turns), sampled about every `step` degrees.
 * Returns [lat, lng] with longitudes back in [-180, 180].
 */
export function smoothRoute(waypoints: [number, number][], step = 0.5): [number, number][] {
  const p = unwrap(waypoints)
  if (p.length < 3) return waypoints.slice()
  const ext = [p[0], ...p, p[p.length - 1]]
  const out: [number, number][] = []
  const d = (a: [number, number], b: [number, number]) => Math.max(1e-6, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])))
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]]
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3)
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n
      const lerp = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] =>
        tb === ta ? a : [a[0] + ((b[0] - a[0]) * (t - ta)) / (tb - ta), a[1] + ((b[1] - a[1]) * (t - ta)) / (tb - ta)]
      const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3)
      const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3)
      out.push(lerp(b1, b2, t1, t2))
    }
  }
  out.push(p[p.length - 1])
  return out.map(([lat, lng]) => [lat, ((((lng + 180) % 360) + 360) % 360) - 180])
}

/** Routes passing through a chokepoint (by id). */
export const routesThrough = (file: RoutesFile | null, chokeId: string | null) =>
  !file || !chokeId ? [] : file.routes.filter((r) => r.chokepoints.includes(chokeId)).map((r) => r.id)

/** One-line tooltip: name, chokepoints used, seasonal note, provenance. */
export function routeTooltip(r: ShippingRoute, chokeName: (id: string) => string): string[] {
  return [
    r.name,
    r.chokepoints.length ? `Through: ${r.chokepoints.map(chokeName).join(' · ')}` : 'Through: none of the tracked chokepoints',
    r.seasonal ? 'Seasonal and ice-dependent; still minor in volume' : '',
    'Stylized route, hand-drawn along known sea lanes (not vessel tracks)',
  ].filter(Boolean)
}
