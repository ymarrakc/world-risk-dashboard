// Disruption mode: exposure math, network removal metrics, scenario URL, alternatives. Hand-made examples first.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inside } from './hatch'
import { activeBypasses, affectedRoutes, components, decodeScenario, EMPTY, encodeScenario, exposureOf, haversineKm, isEmpty,
  networkImpact, notEstimated, PRESETS, rankExposure, sanctionCuts, toCsv, topClasses, type ExposureCountry, type ExposureFile,
  type RoutesWithBypasses } from './disruption'
import { smoothRoute } from './routes'

const D = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(D, f), 'utf8')) as T

describe('exposure: hand-made examples', () => {
  // total trade 100: 40 crosses Suez only, 30 crosses Suez AND Bab-el-Mandeb, 10 crosses Hormuz; 20 crosses nothing
  const c: ExposureCountry = { total: 100, by_class: {}, groups: [
    { cps: ['suez'], v: 40, by_class: { manufactures: 40 } },
    { cps: ['bab_el_mandeb', 'suez'], v: 30, by_class: { oil: 20, other: 10 } },
    { cps: ['hormuz'], v: 10, by_class: { oil: 10 } },
  ] }
  it('nothing disrupted = 0', () => expect(exposureOf(c, {}).value).toBe(0))
  it('Suez closed: 40 + 30 = 70%', () => expect(exposureOf(c, { suez: 1 }).share).toBeCloseTo(0.7))
  it('Suez and Bab-el-Mandeb closed: still 70%, the shared trade is not counted twice', () =>
    expect(exposureOf(c, { suez: 1, bab_el_mandeb: 1 }).share).toBeCloseTo(0.7))
  it('Suez 50%: half of 70 = 35%', () => expect(exposureOf(c, { suez: 0.5 }).share).toBeCloseTo(0.35))
  it('mixed levels take the largest per group: Suez 25%, Bab 100% -> 40*0.25 + 30*1 = 40', () =>
    expect(exposureOf(c, { suez: 0.25, bab_el_mandeb: 1 }).value).toBeCloseTo(40))
  it('Hormuz closed: 10%, all oil', () => {
    const r = exposureOf(c, { hormuz: 1 })
    expect(r.share).toBeCloseTo(0.1); expect(r.byClass).toEqual({ oil: 10 })
  })
  it('product classes add up and rank', () => {
    const r = exposureOf(c, { suez: 1, hormuz: 1 })
    expect(Object.values(r.byClass).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(r.value)
    expect(topClasses(r).map(([k]) => k)).toEqual(['manufactures', 'oil', 'other'])
  })
  it('a reduction above 100% is capped', () => expect(exposureOf(c, { hormuz: 3 }).share).toBeCloseTo(0.1))
})

describe('exposure: shipped data', () => {
  const file = load<ExposureFile>('disruption/exposure.json')
  const chokes = load<{ chokepoints: { id: string; dependence: { rows: { iso3: string; share: number }[] } }[] }>('chokepoints.json').chokepoints
  it('closing one chokepoint reproduces its published dependence share for every listed country', () => {
    for (const ch of chokes) for (const row of ch.dependence.rows)
      expect(exposureOf(file.countries[row.iso3], { [ch.id]: 1 }).share, `${ch.id} ${row.iso3}`).toBeCloseTo(row.share, 3)
  })
  it('shares stay within 0..1, grouped trade never exceeds the total, classes sum to the group', () => {
    for (const [iso, c] of Object.entries(file.countries)) {
      const all = Object.fromEntries(file.estimated.map((id) => [id, 1]))
      const r = exposureOf(c, all)
      expect(r.share, iso).toBeGreaterThanOrEqual(0); expect(r.share, iso).toBeLessThanOrEqual(1 + 1e-9)
      for (const g of c.groups) expect(Object.values(g.by_class).reduce((a, b) => a + (b ?? 0), 0), iso).toBeCloseTo(g.v, 0)
    }
  })
  it('Hormuz closed: the Gulf states lead the ranking', () => {
    const top = rankExposure(file, { hormuz: 1 }).slice(0, 5).map((r) => r.iso3)
    expect(top).toEqual(expect.arrayContaining(['QAT', 'IRQ', 'BHR']))
  })
  it('Panama and the Taiwan Strait are flagged as not estimated, with a reason', () => {
    const ne = notEstimated(file, { panama: 0.5, taiwan_strait: 1, suez: 1 })
    expect(ne.map((x) => x.id).sort()).toEqual(['panama', 'taiwan_strait'])
    for (const x of ne) expect(x.reason.length).toBeGreaterThan(20)
  })
  it('every number has a source, year and licence', () => {
    expect(file.source).toMatch(/BACI/); expect(file.year).toBe(2024); expect(file.license).toMatch(/Etalab/)
  })
})

describe('network removal: hand-made graph', () => {
  // A-B 10, B-C 5, C-D 1 (one component); D-E 2 (connects E)
  const edges = [{ s: 'A', t: 'B', w: 10 }, { s: 'B', t: 'C', w: 5 }, { s: 'C', t: 'D', w: 1 }, { s: 'D', t: 'E', w: 2 }]
  it('components', () => {
    expect(components(edges)).toBe(1)
    expect(components([{ s: 'A', t: 'B', w: 1 }, { s: 'C', t: 'D', w: 1 }])).toBe(2)
    expect(components([])).toBe(0)
  })
  it('removing B: A is isolated, C loses 5 of 6, the graph splits', () => {
    const r = networkImpact(edges, ['B'], [])
    const by = Object.fromEntries(r.nodes.map((n) => [n.id, n]))
    expect(by.A).toMatchObject({ before: 10, after: 0, lost: 10, isolated: true })
    expect(by.C.lost).toBe(5); expect(by.C.lostShare).toBeCloseTo(5 / 6)
    expect(by.B).toMatchObject({ removed: true, isolated: false })
    expect(r.removedEdges).toBe(2); expect(r.lostTotal).toBe(15)
    expect(r.componentsBefore).toBe(1); expect(r.componentsAfter).toBe(1) // C-D-E stays connected; A has no edges left
    expect(r.isolated).toEqual(['A'])
  })
  it('cutting C-D splits the graph into two components, in either order of the pair', () => {
    for (const cut of [['C', 'D'], ['D', 'C']] as [string, string][]) {
      const r = networkImpact(edges, [], [cut])
      expect(r.componentsAfter).toBe(2); expect(r.removedEdges).toBe(1); expect(r.isolated).toEqual([])
    }
  })
  it('directed edges both ways count in both degrees', () => {
    const r = networkImpact([{ s: 'X', t: 'Y', w: 3 }, { s: 'Y', t: 'X', w: 4 }], [], [['X', 'Y']])
    expect(r.nodes.find((n) => n.id === 'X')).toMatchObject({ before: 7, lost: 7, isolated: true })
  })
  it('sanction cuts expand bloc senders to members and never cut the target with itself', () => {
    const sanc = [{ s: 'EU', t: 'RUS', w: 1 }, { s: 'USA', t: 'RUS', w: 1 }, { s: 'USA', t: 'IRN', w: 1 }]
    expect(sanctionCuts('RUS', sanc, { EU: ['DEU', 'FRA'] })).toEqual([['RUS', 'DEU'], ['RUS', 'FRA'], ['RUS', 'USA']])
    expect(sanctionCuts('CHN', sanc, {})).toEqual([])
  })
  it('shipped full trade edges: China–US cut matches the two published edges', () => {
    const f = load<{ nodes: string[]; e: [number, number, number][] }>('disruption/trade_edges.json')
    const edges2 = f.e.map(([a, b, w]) => ({ s: f.nodes[a], t: f.nodes[b], w }))
    expect(edges2.length).toBe(load<{ edges_total: number }>('networks/trade.json').edges_total)
    const r = networkImpact(edges2, [], [['CHN', 'USA']])
    const net = load<{ edges: { s: string; t: string; w: number }[] }>('networks/trade.json').edges
    const expected = net.filter((e) => (e.s === 'CHN' && e.t === 'USA') || (e.s === 'USA' && e.t === 'CHN')).reduce((a, e) => a + e.w, 0) / 1e3
    expect(r.lostTotal).toBeCloseTo(expected, -1)
  })
})

describe('scenario URL', () => {
  it('round-trips every preset', () => {
    for (const p of PRESETS) expect(decodeScenario(encodeScenario(p.scenario)), p.id).toEqual({ ...EMPTY, ...p.scenario,
      cuts: p.scenario.cuts.map(([a, b]) => (a < b ? [a, b] : [b, a])) })
  })
  it('round-trips a custom scenario and is order-independent', () => {
    const s = { cp: { suez: 0.5, hormuz: 1 }, nodes: ['RUS', 'bloc:EU'], cuts: [['USA', 'CHN']] as [string, string][], sanc: ['IRN'] }
    const q = encodeScenario(s)
    expect(q).toBe('cp.hormuz.100~cp.suez.50~node.RUS~node.bloc:EU~cut.CHN.USA~sanc.IRN')
    expect(encodeScenario(decodeScenario(q))).toBe(q)
  })
  it('drops malformed tokens instead of failing', () => {
    expect(decodeScenario('cp.suez.150~cp.x~node.<script>~cut.A.A~junk~cp.hormuz.0~cp.malacca.25'))
      .toEqual({ cp: { malacca: 0.25 }, nodes: [], cuts: [], sanc: [] })
    expect(isEmpty(decodeScenario(null))).toBe(true)
  })
})

describe('routes: affected lines and alternatives', () => {
  const file = load<RoutesWithBypasses>('routes.json')
  it('Suez closed affects the Suez routes and offers the Cape, thousands of km longer', () => {
    expect([...affectedRoutes(file, { suez: 1 }).keys()].sort()).toEqual(['asia_europe_suez', 'gulf_europe'])
    const b = activeBypasses(file, { suez: 1 })
    expect(b.map((x) => x.id)).toEqual(['cape_bypass'])
    expect(b[0].addedKm).toBeGreaterThan(4000); expect(b[0].addedKm).toBeLessThan(12000)
    expect(b[0].addedDays).toBeCloseTo(b[0].addedKm / (14 * 1.852 * 24))
  })
  it('every bypass starts and ends where its original segment does, and is longer', () => {
    for (const b of file.bypasses!) {
      expect(haversineKm(b.waypoints[0], b.original[0]), b.id).toBeLessThan(1)
      expect(haversineKm(b.waypoints.at(-1)!, b.original.at(-1)!), b.id).toBeLessThan(1)
      expect(activeBypasses(file, { [b.for[0]]: 1 }).find((x) => x.id === b.id)!.addedKm, b.id).toBeGreaterThan(0)
    }
  })
  it('chokepoints without a drawn alternative say why', () => {
    for (const id of ['hormuz', 'bosporus', 'gibraltar']) expect(file.no_sea_alternative![id].length).toBeGreaterThan(20)
  })
  it('bypass lines do not cross land (outside chokepoints and the named narrow passages)', () => {
    const geo = load<{ features: { geometry: { type: string; coordinates: unknown } | null }[] }>('countries.geojson')
    const polys: [number, number][][][] = []
    for (const f of geo.features) { const g = f.geometry; if (g) (g.type === 'Polygon' ? [g.coordinates] : g.coordinates as unknown[]).forEach((p) => polys.push(p as [number, number][][])) }
    const chokes = load<{ chokepoints: { point: { lat: number; lng: number } }[] }>('chokepoints.json').chokepoints
    const EXEMPT = [{ lat: [27.6, 30.7], lng: [32.2, 34.0] }, { lat: [39.9, 40.5], lng: [26.0, 26.8] }]
    for (const b of file.bypasses!) {
      const hits = smoothRoute(b.waypoints, 0.25).filter(([lat, lng]) =>
        !chokes.some((c) => haversineKm([lat, lng], [c.point.lat, c.point.lng]) < 75)
        && !EXEMPT.some((e) => lat >= e.lat[0] && lat <= e.lat[1] && lng >= e.lng[0] && lng <= e.lng[1])
        && polys.some((p) => inside([lng, lat], p)))
      expect(hits, b.id).toEqual([])
    }
  })
})

describe('CSV', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], [1, null]])).toBe('a,b\n"x,y","say ""hi"""\n1,\n')
  })
})
