// Steps 3–5: economic profile, currency line, treaty partners.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CurrencyLine, ProfileBody, RENT_IDS } from './components/ProfileSections'
import { buildMeasures } from './measures'
import { currencyKind, fxChange, fxRank, significantRents } from './profile'
import type { Country, Meta, TreatiesFile } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')) as Meta
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries
const treaties = JSON.parse(readFileSync(join(DATA, 'treaties.json'), 'utf8')) as TreatiesFile
const by = (iso: string) => countries.find((c) => c.iso3 === iso)!
const defs = [...meta.context_indicators, ...meta.scored_indicators]

describe('currency', () => {
  it('change vs USD: rate 100 -> 200 per US$ = the currency lost 50%; needs the exact earlier year', () => {
    expect(fxChange([[2020, 100], [2025, 200]], 5)!.pct).toBeCloseTo(-50, 9)
    expect(fxChange([[2024, 2], [2025, 1]], 1)!.pct).toBeCloseTo(100, 9)
    expect(fxChange([[2019, 100], [2025, 200]], 5)).toBeNull() // no interpolation
  })

  it('euro users and dollarized economies get a note, not a trend', () => {
    expect(currencyKind(by('DEU'))).toBe('euro')
    expect(currencyKind(by('ECU'))).toBe('usd')
    expect(currencyKind(by('BRA'))).toBe('own')
    const fx = defs.find((d) => d.id === 'fx_rate')
    expect(renderToStaticMarkup(createElement(CurrencyLine, { c: by('DEU'), fx }))).toMatch(/shared currency \(euro\)/)
    expect(renderToStaticMarkup(createElement(CurrencyLine, { c: by('ECU'), fx }))).toMatch(/uses the US dollar/)
    const bra = renderToStaticMarkup(createElement(CurrencyLine, { c: by('BRA'), fx }))
    expect(bra).toMatch(/Currency:<\/span> [^<]+ · 1 USD = <b>[\d.,]+<\/b>.*1y [+-]?\d+%/) // one line: name · rate · 1y change
    expect(bra).toContain('About: currency') // 5y/10y and the strength rank sit behind the ⓘ
  })

  it('the 5-year currency measure is null for euro and dollar users and never ranks by value per unit', () => {
    const m = buildMeasures(meta).find((x) => x.id === 'fx_change_5y')!
    expect(m.value(by('DEU'), new Map())).toBeNull()
    expect(m.value(by('ECU'), new Map())).toBeNull()
    expect(m.unit).toBe('%')
    expect(m.note).toMatch(/stability, not strength/)
  })
})

describe('economic profile', () => {
  it('natural resources: only items ≥ 1% of GDP, largest first, at most 4', () => {
    const ids = RENT_IDS.map((id) => ({ id, label: id }))
    for (const c of countries) {
      const r = significantRents(c, ids)
      expect(r.length).toBeLessThanOrEqual(4)
      for (const x of r) expect(x.v!.value).toBeGreaterThanOrEqual(1)
      for (let i = 1; i < r.length; i++) expect(r[i - 1].v!.value).toBeGreaterThanOrEqual(r[i].v!.value)
    }
    expect(significantRents(by('SAU'), ids)[0].id).toBe('rent_oil')
  })

  it('renders exports, sectors, resources and military spending (marked not scored, SIPRI credited)', () => {
    const html = renderToStaticMarkup(createElement(ProfileBody, { c: by('SAU'), defs }))
    for (const s of ['Key sectors', 'Natural resources', 'Military spending', 'not scored']) expect(html).toContain(s)
    // "Main exports" is shown only with data, never as an empty row
    expect(html.includes('Main exports')).toBe(!!by('SAU').exports?.items.length)
    expect(html).not.toContain('No UN Comtrade export data')
    if (by('SAU').exports) {
      expect(by('SAU').exports!.items.length).toBeGreaterThan(0)
      expect(html).toContain('>Fuels and oil <')          // short row label
      expect(html).toContain('About: HS 27')               // the full chapter name sits in the ⓘ
    }
  })
})

describe('treaty partners', () => {
  it('every treaty has parties, clause, quote, source and as-of; unverified ones are listed as not added', () => {
    for (const t of treaties.treaties) {
      expect(t.parties.length).toBeGreaterThanOrEqual(2)
      expect(t.quote.length).toBeGreaterThan(40); expect(t.article).toMatch(/^Article/)
      expect(t.source_url).toMatch(/^https:\/\//); expect(t.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      for (const p of t.parties) expect(countries.some((c) => c.iso3 === p), p).toBe(true)
    }
    expect(treaties.not_added.map((n) => n.pair)).toEqual(expect.arrayContaining(['China–Russia', 'Russia–DPRK', 'China–DPRK']))
  })
})

describe('currency-strength rank (12 months)', () => {
  it('ranks own-currency countries by 12-month change; rank 1 = largest gain; euro/USD users unranked', () => {
    expect(fxRank(countries, 'DEU')).toBeNull()
    expect(fxRank(countries, 'ECU')).toBeNull()
    const own = countries.map((c) => fxRank(countries, c.iso3)).filter((x): x is NonNullable<typeof x> => !!x)
    expect(own.length).toBeGreaterThan(100)
    const first = own.find((x) => x.rank === 1)!
    expect(first.pct).toBe(Math.max(...own.map((x) => x.pct)))
    for (const x of own) expect(x.rank).toBeLessThanOrEqual(x.n)
  })
})

describe('energy (final iteration, phase 5)', () => {
  it('layer off = no markers; on = capped, colored by fuel, sized by capacity', async () => {
    const { energyPoints, siteRadius, fuelColor } = await import('./energy')
    const f = JSON.parse(readFileSync(join(DATA, 'energy_sites', 'USA.json'), 'utf8'))
    expect(energyPoints(false, f)).toEqual([])
    expect(energyPoints(true, null)).toEqual([])
    const pts = energyPoints(true, f)
    expect(pts.length).toBe(f.shown); expect(pts.length).toBeLessThanOrEqual(300)
    expect(f.total).toBeGreaterThan(300)                   // "showing top 300 of N"
    for (const p of pts) { expect(p.capacity_mw).toBeGreaterThanOrEqual(0); expect(p.radius).toBe(siteRadius(p.capacity_mw)) }
    expect(fuelColor('Coal')).not.toBe(fuelColor('Gas'))
    expect(siteRadius(4000)).toBeGreaterThan(siteRadius(10))
  })

  it('the energy section renders the mix with year and the import-dependence row', async () => {
    const { default: EnergySection } = await import('./components/EnergySection')
    const html = renderToStaticMarkup(createElement(EnergySection, { c: by('DEU'), countries, peer: null, importsDef: meta.scored_indicators.find((d) => d.id === 'energy_imports') }))
    expect(html).toMatch(/Primary energy.*\(\d{4}, % share\)/)
    expect(html).toContain('Energy imports')
  })
})
