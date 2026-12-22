// Commodities feature: informational only. Scale, "no data", ranks, data rules, and before/after snapshots.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { COMMODITY_NONE, COMMODITY_RAMP, commodityColor, pctText, rankLowest, type CommodityDoc, type ProfilesFile } from './commodities'
import CommoditiesCard, { CommodityLegend } from './components/CommoditiesCard'
import CommoditiesSection from './components/CommoditiesSection'
import CountryPanel from './components/CountryPanel'
import { scoreAll } from './score'
import type { Country } from './types'

// A2 (2026-12-21): thin-data countries now show a provisional score and a "Thin data" note; for them, map those two
// new strings back to the old ones before comparing, so every other byte of every panel must still be identical.
const unThin = (html: string) => html
  .replace(/<p class="pillar-explain">[^<]*<\/p>/g, '') // A3: the new one-line pillar explanations
  .replace(/<div class="hero-value provisional">[^<]*<\/div><div class="muted"><span class="badge warn">Thin data<\/span>[^<]*<\/div>/, '<div class="hero-value">—</div><div class="muted">Insufficient data: not ranked</div>')
  .replace(/\), so it has no official score or rank\.[^<]*<\/p>/, '). The values below are shown, but the country is not ranked or colored on the map.</p>')
  .replace(/<span class="pillar-value provisional"[^>]*>[^<]*<\/span>/, '<span class="pillar-value">no data</span>')
  .replace(/<div class="fact-label" title="[^"]*">/g, '<div class="fact-label">') // B6: full tile label as a tooltip


const DATA = join(__dirname, '..', 'public', 'data')
const L = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'))
const profiles = L('commodities/profiles.json') as ProfilesFile
const meta = L('meta.json')
const countries = L('countries.json').countries as Country[]
const by = (iso: string) => countries.find((c) => c.iso3 === iso)!

describe('commodity scale and helpers', () => {
  it('sequential bins; no data (missing or 0) is grey, never the lowest color', () => {
    expect(commodityColor(undefined)).toBe(COMMODITY_NONE)
    expect(commodityColor(0)).toBe(COMMODITY_NONE)
    expect(commodityColor(0.001)).toBe(COMMODITY_RAMP[0])
    expect(commodityColor(0.5)).toBe(COMMODITY_RAMP[6])
    expect(new Set([0.001, 0.007, 0.015, 0.03, 0.07, 0.2, 0.4].map(commodityColor)).size).toBe(7)
  })
  it('percent text never shows 0 for a real value; missing shows "no data"', () => {
    expect(pctText(null)).toBe('no data')
    expect(pctText(4e-9)).toBe('< 0.1%')
    expect(pctText(0.112)).toBe('11%')
  })
  it('rank 1 = least risky = lowest value (concentration, commodity share, rents)', () => {
    expect(rankLowest([0.9, 0.1, 0.5, null], 0.1)).toEqual({ rank: 1, n: 3, tied: 0 })
    expect(rankLowest([0.9, 0.1, 0.5], 0.9).rank).toBe(3)
  })
})

describe('shipped commodity data', () => {
  it('shares in 0..1, top-5 sum <= 1, HHI in 0..1, rents not negative', () => {
    for (const [iso, p] of Object.entries(profiles.countries)) {
      if (p.exports) {
        const s = p.exports.top5.map((x) => x.share)
        for (const x of s) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1) }
        expect(s.reduce((a, b) => a + b, 0), iso).toBeLessThanOrEqual(1 + 1e-9)
        expect(p.exports.hhi).toBeGreaterThanOrEqual(0); expect(p.exports.hhi).toBeLessThanOrEqual(1)
      }
      for (const r of Object.values(p.rents ?? {})) expect(r.value, iso).toBeGreaterThanOrEqual(0)
    }
    for (const c of profiles.commodities) {
      const d = L(`commodities/${c.id}.json`) as CommodityDoc
      expect(d.production.source && d.production.license && d.production.year).toBeTruthy()
      for (const r of d.production.rows) { expect(r.share).toBeGreaterThan(0); expect(r.share!).toBeLessThanOrEqual(1) }
    }
  })
})

describe('UI: commodities never change the default view', () => {
  const snap = JSON.parse(readFileSync(join(__dirname, '__snapshots__', 'panel_pre_commodities.json'), 'utf8')) as Record<string, string>
  const scored = scoreAll(countries, meta.default_weights)
  const render = (iso: string, tab: string, extra: object = {}) => renderToStaticMarkup(createElement(CountryPanel, {
    country: by(iso), countries, meta, scored: scored.get(iso), relations: L('relations.json'), alliances: L('alliances.json'),
    treaties: L('treaties.json'), trade: L('trade_partners.json'), nameOf: (x: string) => x, tab: tab as never, setTab: () => {},
    onClose: () => {}, onCompare: () => {}, onSelectCountry: () => {}, ...extra }))
  const strip = (html: string) => html.replace(/<details class="more persist"><summary><span class="sum-title">Commodities<\/span>[\s\S]*?<\/details>/, '')

  it('the country panel is byte-identical to before (every tab, 8 countries) apart from the new collapsed section', () => {
    for (const key of Object.keys(snap)) {
      const [iso, tab] = key.split(':')
      expect(unThin(render(iso, tab)), key).toBe(snap[key])                        // without commodity data: identical
      const withSection = render(iso, tab, { commodities: profiles })
      expect(unThin(strip(withSection)), key).toBe(snap[key])                              // with it: identical minus the section
      if (tab === 'overview') expect(withSection).toMatch(/<details class="more persist"><summary><span class="sum-title">Commodities/)
    }
  })

  it('the Commodities tab is collapsed by default and selects nothing', () => {
    const html = renderToStaticMarkup(createElement(CommoditiesCard, { profiles, commodityId: '', setCommodityId: () => {}, doc: null,
      nameOf: (x: string) => x, isCountry: () => true, onSelect: () => {} }))
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('<select')
  })

  it('the legend has a "Back to risk score" button and a no-data swatch with source and year', () => {
    const doc = L('commodities/cobalt.json') as CommodityDoc
    const html = renderToStaticMarkup(createElement(CommodityLegend, { doc, onBack: () => {} }))
    expect(html).toContain('Back to risk score')
    expect(html).toContain(`share of world production (${doc.production.year})`)
    expect(html).toContain('no data')
  })

  it('the country section shows shares, HHI label, flag, rents and top-10 producer list, with sources; missing = "no data"', () => {
    const sau = renderToStaticMarkup(createElement(CommoditiesSection, { c: by('SAU'), profiles }))
    for (const s of ['Top export groups', 'Commodity share of exports', 'higher than', 'Export concentration (HHI)', 'Natural resource rents',
      'Crude oil', 'Rank #', 'About: export groups', 'Informational only']) expect(sau).toContain(s)
    expect(sau).not.toContain('commodity-dependent') // the badge was removed (fix/commodity-labels): a fixed 60% cutoff no longer labels countries
    const missing = Object.entries(profiles.countries).find(([, p]) => !p.exports)![0]
    const html = renderToStaticMarkup(createElement(CommoditiesSection, { c: by(missing), profiles }))
    expect(html).toContain('no data')
    expect(html).not.toMatch(/>0%</)
  })
})
