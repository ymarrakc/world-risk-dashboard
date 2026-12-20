// Maritime chokepoints layer: data file, helpers, card and the Layers toggle.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { chokeTooltip, CHOKE_PREFIX, exposureOf, isChokeId, markerRadius, vesselMix, type ChokepointsFile } from './chokepoints'
import ChokepointCard from './components/ChokepointCard'
import LayersMenu from './components/LayersMenu'

const file = JSON.parse(readFileSync(join(__dirname, '..', 'public', 'data', 'chokepoints.json'), 'utf8')) as ChokepointsFile
const byId = (id: string) => file.chokepoints.find((c) => c.id === id)!
const nameOf = (i: string) => i

describe('chokepoints data', () => {
  it('has the eleven chokepoints, informational only, with provenance', () => {
    expect(file.informational_only).toBe(true)
    expect(file.chokepoints.map((c) => c.id).sort()).toEqual(
      ['bab_el_mandeb', 'bosporus', 'cape_of_good_hope', 'danish_straits', 'gibraltar', 'hormuz', 'lombok', 'malacca', 'panama', 'suez', 'taiwan_strait'])
    for (const c of file.chokepoints) {
      expect(c.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(c.traffic.source_url).toMatch(/^https:\/\//)
      expect(c.world_share).toBeNull()
      expect(c.world_share_note.length).toBeGreaterThan(10)
    }
  })
})

describe('chokepoint helpers', () => {
  it('marker radius grows with capacity and stays bounded', () => {
    expect(markerRadius(0, 100)).toBeCloseTo(0.55)
    expect(markerRadius(100, 100)).toBeCloseTo(2.2)
    expect(markerRadius(25, 100)).toBeLessThan(markerRadius(50, 100))
  })
  it('vessel mix shares sum to 1', () => {
    const s = vesselMix(byId('suez')).reduce((a, r) => a + r.share, 0)
    expect(s).toBeCloseTo(1, 5)
  })
  it('exposure: Qatar depends on Hormuz; nothing for an unknown country', () => {
    expect(exposureOf(file, 'QAT')[0].c.id).toBe('hormuz')
    expect(exposureOf(file, 'XXX')).toEqual([])
    expect(exposureOf(null, 'QAT')).toEqual([])
  })
  it('ids are prefixed so they never collide with ISO3 codes', () => {
    expect(isChokeId(`${CHOKE_PREFIX}hormuz`)).toBe(true)
    expect(isChokeId('IRN')).toBe(false)
  })
  it('tooltip hides rows without data, flags non-UN shores and shows the bordering average risk', () => {
    const t = chokeTooltip(byId('taiwan_strait'), nameOf).join('\n')
    expect(t).not.toMatch(/not available/)
    expect(t).toMatch(/not scored/)
    expect(t).toContain(`average risk: ${byId('taiwan_strait').risk.value!.toFixed(1)}`)
    const noRisk = { ...byId('suez'), risk: { ...byId('suez').risk, value: null }, top_industries: [] }
    const u = chokeTooltip(noRisk, nameOf).join('\n')
    expect(u).not.toMatch(/average risk|Top industries/)
  })
})

describe('chokepoint card', () => {
  it('labels dependence as estimated and shows the not-estimated reason', () => {
    const html = renderToStaticMarkup(h(ChokepointCard, { c: byId('hormuz'), nameOf, onSelectCountry: () => {}, onClose: () => {} }))
    expect(html).toMatch(/estimated/i)
    expect(html).toContain('QAT')
    const p = renderToStaticMarkup(h(ChokepointCard, { c: byId('panama'), nameOf, onSelectCountry: () => {}, onClose: () => {} }))
    expect(p).toMatch(/not estimated|no estimate/i)
  })
})

describe('Layers toggle', () => {
  const base = { conflictAvailable: true, showConflict: false, setShowConflict: () => {}, autoRotate: false, setAutoRotate: () => {},
    countrySelected: false, showEnergy: false, setShowEnergy: () => {} }
  it('is off by default in the app and appears in the Layers menu', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toMatch(/const \[showChokepoints, setShowChokepoints\] = useState\(\(\) => \(params\.get\('layers'\) \?\? ''\)\.includes\('chokepoints'\)\)/)
    const src = readFileSync(join(__dirname, 'components', 'LayersMenu.tsx'), 'utf8')
    expect(src).toContain('Maritime chokepoints')
  })
  it('renders without the toggle when the prop is absent (default view unchanged)', () => {
    const html = renderToStaticMarkup(h(LayersMenu, base))
    expect(html).not.toContain('chokepoints')
  })
})
