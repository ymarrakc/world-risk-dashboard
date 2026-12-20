// Stage 1: relation stripes, alliance picker, overview grid, small fixes.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { statusLabel } from './alliance'
import { inside } from './hatch'
import { HS_SHORT, hsShort } from './hsShort'
import { relationView } from './relations'
import { BLOC_STRIPE, MAX_COOP_COLORS, relationStripes, STRIPE_CONFLICT, STRIPE_OTHER_BLOC, STRIPE_SANCTION, STRIPE_TREATY,
  stripeLegend, stripeTooltip } from './relstripes'
import { buildStripes } from './stripesGeo'
import type { AlliancesFile, Country, RelationsFile, TreatiesFile } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8')) as T
const rel = load<RelationsFile>('relations.json')
const blocs = load<AlliancesFile>('alliances.json').blocs
const treaties = load<TreatiesFile>('treaties.json').treaties
const countries = load<{ countries: Country[] }>('countries.json').countries
const geo = load<{ features: { properties: { iso3: string }; geometry: { type: string; coordinates: unknown } }[] }>('countries.geojson')
const nameOf = (c: string) => countries.find((x) => x.iso3 === c)?.name ?? c
const stripesFor = (iso: string) => relationStripes(iso, relationView(iso, rel), blocs, treaties, nameOf)
const TEST = ['FRA', 'CHN', 'DEU', 'USA', 'TUR', 'IND', 'ARE']

describe('relation stripes (Stage 1.4)', () => {
  it('works for France, China, Germany, the US, Turkey, India and the UAE', () => {
    for (const iso of TEST) {
      const s = stripesFor(iso)
      expect(s.size, iso).toBeGreaterThan(0)
      expect(s.has(iso)).toBe(false)
      for (const [o, x] of s) {
        expect(x.coop.length, `${iso}-${o}`).toBeLessThanOrEqual(MAX_COOP_COLORS)
        expect(x.hostile || x.coop.length, `${iso}-${o}`).toBeTruthy()
        for (const b of x.shared) expect(['G7', 'G20']).not.toContain(b)
      }
      const lg = stripeLegend(iso, s, blocs)
      expect(lg.rows.length).toBeLessThanOrEqual(5)
    }
  })

  it('France: Germany is EU + NATO (two alternating colors), Russia is sanctioned (orange "/")', () => {
    const s = stripesFor('FRA')
    expect(s.get('DEU')!.coop).toEqual([BLOC_STRIPE.NATO, BLOC_STRIPE.EU])
    expect(s.get('DEU')!.hostile).toBeNull()
    expect(stripeTooltip('Germany', s.get('DEU'))).toBe('Germany · NATO, EU')
    expect(s.get('RUS')!.hostile).toBe('sanction')
    expect(stripeTooltip('Russia', s.get('RUS'))).toMatch(/^Russia · EU sanctions measures \(\d+/)
  })

  it('the US: Japan is a treaty partner (no shared bloc, neutral blue); Canada shares NATO only', () => {
    const s = stripesFor('USA')
    expect(s.get('JPN')).toMatchObject({ treaty: true, coop: [STRIPE_TREATY], shared: [] })
    expect(stripeTooltip('Japan', s.get('JPN'))).toBe('Japan · treaty partner')
    expect(s.get('CAN')!.coop).toEqual([BLOC_STRIPE.NATO])
    expect(stripeLegend('USA', s, blocs).rows.map((r) => r.key)).toContain('treaty')
  })

  it('India: China shares BRICS and SCO; the UAE: Saudi Arabia shares the Arab League plus other blocs (pale)', () => {
    expect(stripesFor('IND').get('CHN')!.coop).toEqual([BLOC_STRIPE.BRICS, BLOC_STRIPE.SCO])
    const sau = stripesFor('ARE').get('SAU')!
    expect(sau.coop).toEqual([BLOC_STRIPE['Arab League'], STRIPE_OTHER_BLOC])
    expect(sau.shared).not.toContain('BRICS') // Saudi Arabia's BRICS membership is unclear, not full
  })

  it('armed conflict wins over sanctions and is red', () => {
    const ukr = stripesFor('UKR')
    expect(ukr.get('RUS')!.hostile).toBe('conflict')
    expect(stripeTooltip('Russia', ukr.get('RUS'))).toContain('armed conflict (UCDP)')
    expect(stripeLegend('UKR', ukr, blocs).rows[0].colors).toEqual([STRIPE_CONFLICT])
  })

  it('stripes stay inside the related country (no connecting lines); hostile "/" and cooperative "\\\\" differ', () => {
    for (const iso of ['FRA', 'USA']) {
      const s = stripesFor(iso)
      const { batches, tiny } = buildStripes(geo.features, s)
      for (const b of batches) {
        expect([STRIPE_SANCTION, STRIPE_CONFLICT].includes(b.color) ? '/' : '\\').toBe(b.dir)
        for (let i = 0; i < b.segs.length; i += 4) {
          const mid: [number, number] = [(b.segs[i] + b.segs[i + 2]) / 2, (b.segs[i + 1] + b.segs[i + 3]) / 2]
          const owner = geo.features.find((f) => s.has(f.properties.iso3) && (f.geometry.type === 'Polygon'
            ? inside(mid, f.geometry.coordinates as [number, number][][])
            : (f.geometry.coordinates as [number, number][][][]).some((p) => inside(mid, p))))
          expect(owner, `${iso} ${b.color} ${mid}`).toBeTruthy()
        }
      }
      // small states without a polygon at this scale get the solid tint
      if (s.has('LUX')) expect(tiny.has('LUX')).toBe(true)
    }
  })
})

describe('small fixes and labels', () => {
  it('BRICS "disputed" status reads "membership unclear"', () => {
    expect(statusLabel('disputed')).toBe('membership unclear')
    expect(statusLabel('dialogue_partner')).toBe('dialogue partner')
  })

  it('the US treaty list includes Japan, from a cited primary text', () => {
    const jp = treaties.find((t) => t.parties.includes('JPN') && t.parties.includes('USA'))!
    expect(jp.article).toBe('Article V')
    expect(jp.source_url).toMatch(/^https:\/\//)
  })

  it('every exported HS chapter has a short label; the full name stays in the tooltip only', () => {
    for (const c of countries) for (const x of c.exports?.items ?? []) {
      expect(HS_SHORT[x.hs], x.hs).toBeTruthy()
      expect(hsShort(x.hs, x.name).length).toBeLessThanOrEqual(28)
    }
    expect(hsShort('27', 'Mineral fuels…')).toBe('Fuels and oil')
  })

  it('Alliance sits in the Map panel of the left rail; Layers keeps only conflict events, energy sites, maritime and rotation', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    const layers = readFileSync(join(__dirname, 'components', 'LayersMenu.tsx'), 'utf8')
    const menuBody = layers.slice(layers.indexOf('export default function LayersMenu'))
    expect(menuBody).not.toMatch(/Alliance|Disputed|bloc/i)
    expect(app).toMatch(/<AllianceSelect[^>]*setBlocId=\{chooseBloc\}/)
    expect(app).toMatch(/railPanel === 'map' && \([\s\S]{0,600}<AllianceSelect/) // in the Map panel, not the top bar
    expect(app.slice(app.indexOf('<header className="topbar">'), app.indexOf('</header>'))).not.toMatch(/AllianceSelect|LayersMenu|net-toggle/)
    // one state at a time
    expect(app).toMatch(/setBlocId\(''\) \/\/ one state at a time/)
    expect(app).toMatch(/const chooseBloc[\s\S]{0,200}setSelected\(null\)/)
    // auto-rotate pauses while a country is selected or a panel is open
    expect(app).toContain('autoRotate={autoRotate && !selected && !territory && !chokeId}')
  })
})
