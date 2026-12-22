// Commodities section wording (fix/commodity-labels): relative position, HHI as product spread, plain notes. Display only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { aboveCutoff, exportNotes, hhiLabelText, sharePercentile, type ProfilesFile } from './commodities'
import CommoditiesSection from './components/CommoditiesSection'
import type { Country } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const profiles = JSON.parse(readFileSync(join(DATA, 'commodities', 'profiles.json'), 'utf8')) as ProfilesFile
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries
const ex = (iso: string) => profiles.countries[iso].exports

describe('relative position (share of the other countries strictly lower)', () => {
  it('lowest = 0, highest = 100, middle in between', () => {
    const v = [0.1, 0.2, 0.3, 0.4, 0.5]
    expect(sharePercentile(v, 0.1)).toBe(0)
    expect(sharePercentile(v, 0.5)).toBe(100)
    expect(sharePercentile(v, 0.3)).toBe(50)
  })
  it('ties do not count as lower', () => {
    expect(sharePercentile([0.2, 0.5, 0.5, 0.9], 0.5)).toBeCloseTo(100 / 3)
    expect(sharePercentile([0.5, 0.5, 0.5], 0.5)).toBe(0)
  })
  it('missing values are left out; no value or no other country gives null (never zero)', () => {
    expect(sharePercentile([0.1, null, undefined, 0.3, Number.NaN], 0.3)).toBe(100)
    expect(sharePercentile([0.1, 0.3], null)).toBeNull()
    expect(sharePercentile([0.3], 0.3)).toBeNull()
  })
  it('UNCTAD 60% cutoff count comes from the data', () => {
    const c = aboveCutoff(Object.values(profiles.countries).map((p) => p.exports?.commodity_share))
    expect(c.n).toBe(191); expect(c.above).toBe(102)
  })
})

describe('HHI wording describes product spread, with the same thresholds', () => {
  it('three bands, no bare "diversified"', () => {
    expect(hhiLabelText('diversified')).toBe('spread across many product groups (HHI < 0.15)')
    expect(hhiLabelText('moderate')).toBe('moderately concentrated (HHI 0.15–0.25)')
    expect(hhiLabelText('concentrated')).toBe('concentrated in few product groups (HHI > 0.25)')
    expect(hhiLabelText(null)).toBe('no data')
    for (const p of Object.values(profiles.countries)) if (p.exports) {
      const h = p.exports.hhi
      expect(p.exports.hhi_label).toBe(h < 0.15 ? 'diversified' : h <= 0.25 ? 'moderate' : 'concentrated') // labels in the data match the thresholds
    }
  })
})

describe('notes', () => {
  it('Brazil: mostly commodities, but spread across several kinds', () => {
    expect(exportNotes(ex('BRA'))).toEqual({ mixed: 'Mostly commodities, but spread across several kinds.', small: null, ships: null })
  })
  it('Tuvalu: small exporter (its own value and year) and ships', () => {
    const n = exportNotes(ex('TUV'))
    expect(n.small).toBe('Small exporter ($80M in 2024): a few shipments can change these shares.')
    expect(n.ships).toContain('vessel sales or registration')
    expect(n.mixed).toBeNull() // concentrated, not spread
  })
  it('Germany: none of them', () => {
    expect(exportNotes(ex('DEU'))).toEqual({ mixed: null, small: null, ships: null })
  })
  it('counts: 23 small exporters under $250M; the ships note only where ships are a top-5 group with 10% or more', () => {
    const all = Object.values(profiles.countries).map((p) => exportNotes(p.exports))
    expect(all.filter((n) => n.small).length).toBe(23)
    expect(all.filter((n) => n.ships).length).toBe(11)
    expect(exportNotes(null)).toEqual({ mixed: null, small: null, ships: null })
  })
})

describe('rendered section', () => {
  it('no country shows "commodity-dependent" or a bare "diversified"; the share leads with its relative position; the number stays', () => {
    for (const c of countries) {
      const html = renderToStaticMarkup(createElement(CommoditiesSection, { c, profiles }))
      expect(html, c.iso3).not.toContain('commodity-dependent')
      expect(html, c.iso3).not.toMatch(/diversified/i)
      if (profiles.countries[c.iso3]?.exports) expect(html, c.iso3).toMatch(/of exports \(2024\) · higher than \d+% of countries/)
      else expect(html, c.iso3).toContain('no data')
    }
    const tuv = renderToStaticMarkup(createElement(CommoditiesSection, { c: countries.find((c) => c.iso3 === 'TUV')!, profiles }))
    expect(tuv).toContain('Small exporter ($80M in 2024)'); expect(tuv).toContain('vessel sales or registration')
    expect(tuv).toMatch(/Ships[\s\S]*24%/) // the ships share itself is not removed or adjusted
    const bra = renderToStaticMarkup(createElement(CommoditiesSection, { c: countries.find((c) => c.iso3 === 'BRA')!, profiles }))
    expect(bra).toContain('Mostly commodities, but spread across several kinds.')
    const deu = renderToStaticMarkup(createElement(CommoditiesSection, { c: countries.find((c) => c.iso3 === 'DEU')!, profiles }))
    for (const s of ['Small exporter', 'vessel sales', 'Mostly commodities']) expect(deu).not.toContain(s)
  })
})
