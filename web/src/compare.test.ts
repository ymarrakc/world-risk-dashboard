// Stage 4: compare mode (routing, true-scale maps, layout rules).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildShape, compareHash, laea, parseCompareHash, ringArea, scaleBarKm, scales, sizeSentence, validPair } from './compare'
import type { Admin1File, Country, GeoFeature } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const file = (iso: string) => JSON.parse(readFileSync(join(DATA, 'admin1', `${iso}.json`), 'utf8')) as Admin1File
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries
const geo = (JSON.parse(readFileSync(join(DATA, 'countries.geojson'), 'utf8')) as { features: GeoFeature[] }).features
const outline = (iso: string) => geo.find((f) => f.properties.iso3 === iso)?.geometry ?? null
const shape = (iso: string) => buildShape(file(iso), outline(iso) as never)
const area = (iso: string) => countries.find((c) => c.iso3 === iso)!.indicators.area_km2!.value

describe('compare maps (Stage 4.3 / 4.7)', () => {
  it('the projection is equal-area: a 1°×1° cell at the equator ≈ 12,364 km² wherever the map is centred', () => {
    const cell: [number, number][] = [[10, 0], [11, 0], [11, 1], [10, 1], [10, 0]]
    for (const [lat0, lng0] of [[0, 10], [40, 30], [-30, -60]]) {
      const p = laea(lat0, lng0)
      expect(ringArea(cell.map((q) => p(q)))).toBeGreaterThan(12_300)
      expect(ringArea(cell.map((q) => p(q)))).toBeLessThan(12_420)
    }
  })

  it('Japan and Tunisia keep the right area ratio (within 5% of the published Area ratio)', () => {
    const jp = shape('JPN'), tn = shape('TUN')
    const drawn = jp.areaKm2 / tn.areaKm2
    const published = area('JPN') / area('TUN')
    console.log('drawn', drawn, 'published', published, jp.areaKm2, tn.areaKm2)
    expect(Math.abs(drawn / published - 1)).toBeLessThan(0.05)
  })
})

const PAIRS: [string, string][] = [['JPN', 'TUN'], ['RUS', 'MCO'], ['USA', 'FRA'], ['CAN', 'TUV'], ['KIR', 'NOR']]

describe('compare maps: scale, regions, overflow, toggle (Stage 4.7)', () => {
  it('true scale = one shared km-per-pixel; fit-to-frame differs when sizes differ', () => {
    for (const [x, y] of PAIRS) {
      const t = scales(shape(x), shape(y), 'true', 576, 276)
      expect(t.a).toBe(t.b)
      const f = scales(shape(x), shape(y), 'fit', 576, 276)
      expect(f.a === f.b).toBe(false)
    }
    // > 40x size ratio: the smaller one gets the minimum size + magnified inset
    expect(scales(shape('RUS'), shape('MCO'), 'true', 576, 276).tiny).toBe('b')
    expect(scales(shape('JPN'), shape('TUN'), 'true', 576, 276).tiny).toBeNull()
  })

  it('admin-1 regions where they exist; a plain outline otherwise', () => {
    expect(shape('JPN').hasRegions).toBe(true)
    expect(shape('JPN').regions.length).toBeGreaterThan(40)
    for (const iso of ['KIR', 'TUV', 'MCO']) expect(shape(iso).hasRegions, iso).toBe(false)
    expect(shape('FRA').outlying).toBe(true)          // overseas departments not drawn
    expect(shape('TUN').outlying).toBe(false)
  })

  it('nothing is drawn outside the frame, in either mode', async () => {
    const { pathFor } = await import('./compare')
    const W = 576, H = 276
    for (const [x, y] of PAIRS) for (const mode of ['true', 'fit'] as const) {
      const sa = shape(x), sb = shape(y), k = scales(sa, sb, mode, W, H)
      for (const [s, kk] of [[sa, k.a], [sb, k.b]] as const) {
        const nums = s.regions.flatMap((r) => pathFor(r.rings, s.box, kk, W, H).match(/-?[\d.]+/g)!.map(Number))
        for (let i = 0; i < nums.length; i += 2) {
          expect(nums[i]).toBeGreaterThanOrEqual(-0.5); expect(nums[i]).toBeLessThanOrEqual(W + 0.5)
          expect(nums[i + 1]).toBeGreaterThanOrEqual(-0.5); expect(nums[i + 1]).toBeLessThanOrEqual(H + 0.5)
        }
      }
    }
  })

  it('size sentence and scale bar come from the published Area values', () => {
    expect(sizeSentence('Japan', area('JPN'), 'Tunisia', area('TUN'))).toBe('Japan is about 2.3× the size of Tunisia')
    expect(sizeSentence('Tunisia', area('TUN'), 'Japan', area('JPN'))).toBe('Japan is about 2.3× the size of Tunisia')
    expect(sizeSentence('A', null, 'B', 5)).toBeNull()
    expect([1, 2, 5].some((m) => scaleBarKm(0.5, 600) % m === 0)).toBe(true)
  })
})

describe('compare routing and page (Stage 4.1 / 4.6)', () => {
  const known = new Set(countries.map((c) => c.iso3))
  it('a URL loads directly; swap reverses it; the same country is rejected', () => {
    expect(parseCompareHash('#/compare/JPN/TUN')).toEqual({ a: 'JPN', b: 'TUN' })
    expect(parseCompareHash(compareHash('TUN', 'JPN'))).toEqual({ a: 'TUN', b: 'JPN' })
    expect(validPair('JPN', 'TUN', known)).toBe(true)
    expect(validPair('FRA', 'FRA', known)).toBe(false)
    expect(validPair('FRA', 'XXX', known)).toBe(false)
    expect(parseCompareHash('#/c/FRA')).toBeNull()
  })

  it('renders both columns; scores equal the main view for the same weights; missing data shows "–" with coverage', async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: ComparePage } = await import('./components/ComparePage')
    const { scoreAll } = await import('./score')
    const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8'))
    const load = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'))
    const ds = { meta, countries, geo: { type: 'FeatureCollection', features: geo }, smallStates: [], relations: load('relations.json'),
      conflict: null, alliances: load('alliances.json'), treaties: load('treaties.json'), disputed: null, trade: load('trade_partners.json') }
    const weights = { economic: 0.4, fiscal: 0.2, governance: 0.2, geopolitical: 0.2 }
    const scored = scoreAll(countries, weights)
    const render = (a: string, b: string) => renderToStaticMarkup(createElement(ComparePage, {
      ds: ds as never, a, b, weights, setWeights: () => {}, scored, onBack: () => {}, onSwap: () => {},
      files: { [a]: file(a), [b]: file(b) }, width: 1440 }))
    const html = render('JPN', 'TUN')
    expect(html).toContain(`<b class="cmp-score">${scored.get('JPN')!.overall!.toFixed(1)}</b>`)
    expect(html).toContain(`<b class="cmp-score">${scored.get('TUN')!.overall!.toFixed(1)}</b>`)
    expect(html).toContain('Japan is about 2.3× the size of Tunisia')
    expect(html).toContain('custom weights')
    expect(html).toContain('vs default')                      // 4.5: change vs the default weights
    expect((html.match(/class="cmp-map"/g) ?? []).length).toBe(2)
    expect(html).toContain('Between them')
    const prk = render('PRK', 'MCO')                           // both insufficient, few values
    expect(prk).toContain('limited coverage')
    expect(prk).toContain('Insufficient data: not ranked')
    expect(prk).toContain('regional boundaries not available')
    expect(prk).toMatch(/<td>–<\/td>|>–</)
    const usa = render('USA', 'FRA')
    expect(usa).toContain('overseas territories and outlying parts not shown')
    expect(usa).toContain('both full members of NATO')
    const none = render('TUV', 'BOL')
    expect(none).toMatch(/No recorded ties in the tracked datasets|% of/)
  })
})
