// Stylized trade routes: data schema, geometry (no land crossings at map scale), helpers and toggles.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { inside } from './hatch'
import { CHOKE_COLOR, maritimeFromLayers, ROUTE_COLOR, routesThrough, routeTooltip, smoothRoute, type RoutesFile } from './routes'
import LayersMenu from './components/LayersMenu'

const D = join(__dirname, '..', 'public', 'data')
const file = JSON.parse(readFileSync(join(D, 'routes.json'), 'utf8')) as RoutesFile
const chokes = JSON.parse(readFileSync(join(D, 'chokepoints.json'), 'utf8')).chokepoints as { id: string; name: string; point: { lat: number; lng: number } }[]
const chokeIds = new Set(chokes.map((c) => c.id))
const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(x))
}

describe('routes.json schema', () => {
  it('is labelled stylized, dated and sourced', () => {
    expect(file.stylized).toBe(true)
    expect(file.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(file.disclaimer).toMatch(/not vessel tracks/)
    expect(file.source).toMatch(/hand-drawn/i)
  })
  it('has the ten requested routes with unique ids, names and notes', () => {
    expect(file.routes.map((r) => r.id).sort()).toEqual(['asia_europe_cape', 'asia_europe_suez', 'asia_useast_panama', 'black_sea_grain',
      'gulf_asia', 'gulf_europe', 'northern_sea_route', 'northwest_passage', 'transatlantic', 'transpacific'])
    for (const r of file.routes) { expect(r.name.length).toBeGreaterThan(5); expect(r.note.length).toBeGreaterThan(10) }
  })
  it('every waypoint set is valid', () => {
    for (const r of file.routes) {
      expect(r.waypoints.length, r.id).toBeGreaterThanOrEqual(5)
      for (const [lat, lng] of r.waypoints) {
        expect(Number.isFinite(lat) && lat >= -90 && lat <= 90, `${r.id} lat`).toBe(true)
        expect(Number.isFinite(lng) && lng >= -180 && lng <= 180, `${r.id} lng`).toBe(true)
      }
      for (let i = 1; i < r.waypoints.length; i++) expect(km(r.waypoints[i - 1], r.waypoints[i]), `${r.id} #${i}`).toBeGreaterThan(5)
    }
  })
  it('every referenced chokepoint exists, and the route really passes it (within 150 km)', () => {
    for (const r of file.routes) for (const id of r.chokepoints) {
      expect(chokeIds.has(id), `${r.id}: ${id}`).toBe(true)
      const c = chokes.find((x) => x.id === id)!
      const d = Math.min(...smoothRoute(r.waypoints, 0.1).map((p) => km(p, [c.point.lat, c.point.lng])))
      expect(d, `${r.id} → ${id}`).toBeLessThan(150)
    }
  })
  it('only the two Arctic routes are seasonal', () => {
    expect(file.routes.filter((r) => r.seasonal).map((r) => r.id).sort()).toEqual(['northern_sea_route', 'northwest_passage'])
    for (const r of file.routes.filter((x) => x.seasonal)) expect(r.note).toMatch(/seasonal/i)
  })
})

describe('route geometry', () => {
  // Real sea passages that the 110m country shapes draw closed; a smoothed route may cross them.
  const EXEMPT: { name: string; lat: [number, number]; lng: [number, number] }[] = [
    { name: 'Gulf of Suez', lat: [27.6, 30.7], lng: [32.2, 34.0] },
    { name: 'Dardanelles', lat: [39.9, 40.5], lng: [26.0, 26.8] },
  ]
  const geo = JSON.parse(readFileSync(join(D, 'countries.geojson'), 'utf8'))
  const polys: [number, number][][][] = []
  for (const f of geo.features) { const g = f.geometry; if (g) (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach((p: [number, number][][]) => polys.push(p)) }
  it('smoothed routes do not cross land (outside chokepoints and the named narrow passages)', () => {
    for (const r of file.routes) {
      const hits = smoothRoute(r.waypoints, 0.25).filter(([lat, lng]) =>
        !chokes.some((c) => km([lat, lng], [c.point.lat, c.point.lng]) < 75)
        && !EXEMPT.some((e) => lat >= e.lat[0] && lat <= e.lat[1] && lng >= e.lng[0] && lng <= e.lng[1])
        && polys.some((p) => inside([lng, lat], p)))
      expect(hits, r.id).toEqual([])
    }
  })
  it('smoothing passes through every waypoint and never jumps across the antimeridian', () => {
    for (const r of file.routes) {
      const s = smoothRoute(r.waypoints, 0.5)
      for (const w of r.waypoints) expect(Math.min(...s.map((p) => km(p, w))), r.id).toBeLessThan(1)
      for (let i = 1; i < s.length; i++) expect(km(s[i - 1], s[i]), `${r.id} step ${i}`).toBeLessThan(400)
    }
  })
})

describe('route helpers and toggles', () => {
  it('routesThrough finds the routes using a chokepoint', () => {
    expect(routesThrough(file, 'suez').sort()).toEqual(['asia_europe_suez', 'gulf_europe'])
    expect(routesThrough(file, 'hormuz').sort()).toEqual(['gulf_asia', 'gulf_europe'])
    expect(routesThrough(null, 'suez')).toEqual([])
    expect(routesThrough(file, null)).toEqual([])
  })
  it('tooltip names the route, its chokepoints and says it is stylized; Arctic says seasonal', () => {
    const name = (id: string) => chokes.find((c) => c.id === id)!.name
    const t = routeTooltip(file.routes.find((r) => r.id === 'asia_europe_suez')!, name).join('\n')
    expect(t).toContain('Suez Canal'); expect(t).toMatch(/not vessel tracks/)
    expect(routeTooltip(file.routes.find((r) => r.id === 'northern_sea_route')!, name).join('\n')).toMatch(/Seasonal.*minor in volume/)
  })
  it('colors: cyan chokepoints, purple routes', () => {
    expect(CHOKE_COLOR).toBe('#22D3EE'); expect(ROUTE_COLOR).toBe('#B388FF')
  })
  it('one merged layer, off by default; chokepoints and routes both follow it', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("const [showMaritime, setShowMaritime] = useState(() => maritimeFromLayers(params.get('layers')) || hasMaritime(decodeScenario(params.get('scn'))))")
    expect(app).toContain('const showChokepoints = showMaritime')
    expect(app).toContain('const showRoutes = showMaritime')
    expect(app).not.toMatch(/setShowChokepoints|setShowRoutes/)
    const src = readFileSync(join(__dirname, 'components', 'LayersMenu.tsx'), 'utf8')
    expect(src).toContain('Maritime chokepoints &amp; trade routes')
    expect(src).not.toMatch(/Trade routes \(stylized\)|> Maritime chokepoints</)
    const base = { conflictAvailable: true, showConflict: false, setShowConflict: () => {}, autoRotate: false, setAutoRotate: () => {} }
    expect(renderToStaticMarkup(h(LayersMenu, base))).not.toMatch(/Trade routes|chokepoints/)
  })
  it('old links with either previous value turn the merged layer on', () => {
    for (const v of ['chokepoints', 'routes', 'chokepoints,routes', 'maritime', 'conflict,routes']) expect(maritimeFromLayers(v), v).toBe(true)
    for (const v of [null, '', 'conflict', 'energy']) expect(maritimeFromLayers(v), String(v)).toBe(false)
  })
  it('the Layers counter counts the merged layer once', () => {
    const src = readFileSync(join(__dirname, 'components', 'LayersMenu.tsx'), 'utf8')
    expect(src).toContain('+ (p.showMaritime ? 1 : 0)')
    expect(src).not.toMatch(/showChokepoints|showRoutes/)
  })
  it('routes are three stacked strokes: invisible hit area lowest, then a dark halo, then the line', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("const ALT = { hit: 0.01, halo: 0.015, line: 0.021 } as const")
    const globe = readFileSync(join(__dirname, 'components', 'GlobeView.tsx'), 'utf8')
    expect(globe).toContain("if (p.layer === 'hit') return 'rgba(0,0,0,0)'")
    expect(globe).toMatch(/onPathHover=/)
  })
  it('routes are drawn as waypoint paths, never as arcs', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain('smoothRoute(r.waypoints)')
    expect(app).not.toContain('arcsData')
  })
})
