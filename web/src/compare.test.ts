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

})

// ---------- compare page redesign ----------
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ComparePage, { WeightsControl } from './components/ComparePage'
import { betterOf, differenceLine, driversLine, largerSentence, layoutMaps, pxPath, shareAndRank } from './compare'
import { scoreAll } from './score'

const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8'))
const loadJ = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'))
const ds = { meta, countries, geo: { type: 'FeatureCollection', features: geo }, smallStates: [], relations: loadJ('relations.json'),
  conflict: null, alliances: loadJ('alliances.json'), treaties: loadJ('treaties.json'), disputed: loadJ('disputed.json'), trade: loadJ('trade_partners.json') }
const W0 = meta.default_weights
const scored0 = scoreAll(countries, W0)
const page = (a: string, b: string, width = 1440, weights = W0, scored = scored0) => renderToStaticMarkup(createElement(ComparePage, {
  ds: ds as never, a, b, weights, setWeights: () => {}, scored, onBack: () => {}, onSwap: () => {}, files: { [a]: file(a), [b]: file(b) }, width }))

describe('compare page: hero, difference and drivers', () => {
  it('hero cards show each score in its accent and the existing rank sentence', () => {
    const html = page('TUN', 'JPN')
    const t = scored0.get('TUN')!, j = scored0.get('JPN')!
    expect(html).toContain(`color:#2DD4BF">${t.overall!.toFixed(1)}<`)
    expect(html).toContain(`color:#A3E635">${j.overall!.toFixed(1)}<`)
    expect(html).toMatch(/Rank #\d+ of 176 · \d+% of countries do (better|worse)/)
    expect(html).toContain(`Japan has ${(t.overall! - j.overall!).toFixed(1)} points lower risk`)
    expect(html).toContain('Most of the difference comes from')
  })

  it('difference line and drivers follow the pillar scores; skipped when a country is not ranked', () => {
    expect(differenceLine('A', 30, 'B', 50.04)).toBe('A has 20.0 points lower risk')
    expect(differenceLine('A', null, 'B', 50)).toBeNull()
    const labels = { economic: 'Economic', fiscal: 'Fiscal & external', governance: 'Governance', geopolitical: 'Geopolitical exposure' }
    const w = { economic: 0.25, fiscal: 0.25, governance: 0.25, geopolitical: 0.25 }
    expect(driversLine({ economic: 90, fiscal: 80, governance: 50, geopolitical: 40 }, { economic: 5, fiscal: 15, governance: 45, geopolitical: 50 }, w, labels))
      .toBe('Most of the difference comes from Economic (85 pts) and Fiscal & external (65 pts)')
    expect(driversLine({ economic: 90, fiscal: null, governance: null, geopolitical: null }, { economic: 5, fiscal: 1, governance: 2, geopolitical: 3 }, w, labels)).toBeNull()
    const prk = page('PRK', 'FRA')                      // North Korea is not ranked
    expect(prk).toContain('Not ranked')
    expect(prk).not.toContain('points lower risk')
    expect(prk).not.toContain('Most of the difference')
  })
})

describe('compare page: "Not available", better values, weights, drill-downs', () => {
  it('missing values read "Not available", never "–" or 0', () => {
    const html = page('MCO', 'PRK')
    expect(html).toContain('Not available')
    expect(html).not.toMatch(/>–</)
    expect(html).not.toMatch(/class="cmp-v [ab][^"]*">0</)
  })

  it('better-value marker: lower for risk-type values, higher for HDI / GDP per capita / life expectancy; none where undefined', () => {
    expect(betterOf('gov_debt', 200, 80)).toBe('b')
    expect(betterOf('unemployment', 2, 15)).toBe('a')
    expect(betterOf('hdi', 0.9, 0.7)).toBe('a')
    expect(betterOf('gdp_per_capita', 5000, 36000)).toBe('b')
    expect(betterOf('life_expectancy', 84, 76)).toBe('a')
    expect(betterOf('population', 1, 2)).toBeNull()
    expect(betterOf('gdp_usd', 1, 2)).toBeNull()
    expect(betterOf('hdi', null, 0.7)).toBeNull()
    const html = page('JPN', 'TUN')
    expect(html).toMatch(/class="cmp-v b better">[^<]*% of GDP/)   // Tunisia's lower debt
    expect(html).toMatch(/class="cmp-v a better">84\.0 years/)      // Japan's life expectancy
    expect(html).not.toMatch(/better">[^<]*M <span class="muted small">\d{4}<\/span><\/div><div class="cmp-l">Population/)
  })

  it('weights: one compact line; clicking expands the four sliders', () => {
    const closed = renderToStaticMarkup(createElement(WeightsControl, { weights: W0, defaults: W0, labels: meta.pillar_labels, setWeights: () => {} }))
    expect(closed).toContain('Weights: default')
    expect(closed).not.toContain('type="range"')
    const custom = { ...W0, economic: 0.5 }
    const open = renderToStaticMarkup(createElement(WeightsControl, { weights: custom, defaults: W0, labels: meta.pillar_labels, setWeights: () => {}, initiallyOpen: true }))
    expect(open).toContain('Weights: custom')
    expect((open.match(/type="range"/g) ?? []).length).toBe(4)
    expect(open).toContain('aria-expanded="true"')
  })

  it('pillar drill-downs are collapsed by default (chevrons, aria-expanded false)', () => {
    const html = page('FRA', 'CHN')
    expect((html.match(/class="cmp-drill" aria-expanded="false"/g) ?? []).length).toBe(4)
    expect(html).not.toContain('cmp-drill-body')
  })

  it('scores equal the main view for the same weights', () => {
    const w = { economic: 0.4, fiscal: 0.2, governance: 0.2, geopolitical: 0.2 }
    const sc = scoreAll(countries, w)
    const html = page('CAN', 'MEX', 1440, w, sc)
    expect(html).toContain(`>${sc.get('CAN')!.overall!.toFixed(1)}<`)
    expect(html).toContain(`>${sc.get('MEX')!.overall!.toFixed(1)}<`)
    expect(html).toContain('Weights: custom')
  })
})

describe('compare page: Between them', () => {
  it('trade both ways with partner ranks; sanctions/conflict; alliances in the Relations colors', async () => {
    const { BLOC_STRIPE } = await import('./relstripes')
    expect(shareAndRank({ X: 5, Y: 2, Z: 9 }, 'Y')).toEqual({ share: 2, rank: 3 })
    const fc = page('FRA', 'CHN')
    expect(fc).toMatch(/China \(the People&#x27;s Republic of\): [\d.]+% of France&#x27;s goods trade \(#\d+ partner\)/)
    expect(fc).toMatch(/EU sanctions measures/)
    expect(fc).toContain('No shared alliance')
    const usa = page('USA', 'MLT')
    expect(usa).toContain('None found')
    const cm = page('CAN', 'FRA')
    expect(cm).toContain(BLOC_STRIPE.NATO)                     // NATO stripe swatch, same color as the legend
  })
})

describe('compare page: map canvas', () => {
  it('both shapes use one projection scale: rendered area ratio = true ratio within 5%', () => {
    for (const [x, y] of [['JPN', 'TUN'], ['CAN', 'MEX'], ['FRA', 'CHN']]) {
      const sa = shape(x), sb = shape(y)
      const L = layoutMaps(sa, sb, 'true', 1052, false)
      expect(L.a.k).toBe(L.b.k)
      const pxArea = (s: typeof sa, pl: typeof L.a) => s.regions.reduce((t, r) => {
        const nums = pxPath(s, pl, r.rings).split('Z').filter(Boolean).map((ring) => ring.slice(1).split('L').map((q) => q.split(',').map(Number) as [number, number]))
        return t + nums.reduce((u, ring) => u + ringArea(ring), 0)
      }, 0)
      const rendered = pxArea(sa, L.a) / pxArea(sb, L.b)
      const truth = sa.areaKm2 / sb.areaKm2          // the shapes' true (equal-area) ratio
      expect(Math.abs(rendered / truth - 1), `${x}/${y} ${rendered} vs ${truth}`).toBeLessThan(0.05)
      if (x === 'JPN') expect(Math.abs(rendered / (area(x) / area(y)) - 1)).toBeLessThan(0.05) // and the published Area ratio
    }
  })

  it('common baseline side by side; stacked at 1024px with the same scale; US vs Malta gets an inset', () => {
    const sa = shape('JPN'), sb = shape('TUN')
    const L = layoutMaps(sa, sb, 'true', 1052, false)
    const bottom = (s: typeof sa, pl: typeof L.a) => pl.oy + (s.box.y1 - s.box.y0) * pl.k
    expect(bottom(sa, L.a)).toBeCloseTo(bottom(sb, L.b), 6)
    const S = layoutMaps(sa, sb, 'true', 976, true)
    expect(S.stacked && S.a.k === S.b.k).toBe(true)
    expect(layoutMaps(shape('USA'), shape('MLT'), 'true', 1052, false).inset).toBe('b')
    expect(page('USA', 'MLT')).toContain('inset, not to scale')
    expect(page('CAN', 'MEX')).toContain('the drawn shapes give about')   // World Bank lists Canada at 15.6M km²
    expect(largerSentence('Japan', area('JPN'), 'Tunisia', area('TUN'))).toBe('Japan is about 2.3× larger by area than Tunisia')
  })

  it('islands and exclaves are kept (Okinawa, Alaska); disputed areas drawn dotted', () => {
    expect(shape('USA').regions.some((r) => r.name === 'Alaska')).toBe(true)
    expect(shape('JPN').regions.some((r) => r.name === 'Okinawa Prefecture')).toBe(true)
    expect(page('IND', 'PAK')).toContain('url(#cmp-dots)')
  })
})
