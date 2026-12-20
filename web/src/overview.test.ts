// Phase 4: the Overview's key-facts grid and migration section, rendered from the real data.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CountryPanel, { KeyFacts, MigrationSection } from './components/CountryPanel'
import { compact } from './format'
import { scoreAll } from './score'
import type { Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')) as Meta
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries
const by = (iso: string) => countries.find((c) => c.iso3 === iso)!
const factDefs = [...meta.context_indicators, ...meta.scored_indicators]
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;')

describe('Overview (Phase 4)', () => {
  it('Stage 1.3: every country renders the 3x3 grid (nine numbers, each with an ⓘ), languages and currency; no "More facts"', () => {
    for (const c of countries) {
      const html = renderToStaticMarkup(createElement(KeyFacts, { c, context: factDefs }))
      for (const l of ['Population', 'Area', 'Density', 'GDP', 'GDP per capita', 'Gov. debt, % GDP', 'Life expectancy', 'Unemployment', 'Urban population'])
        expect(html, `${c.iso3} ${l}`).toContain(`>${l} <`)
      expect((html.match(/class="fact"/g) ?? []).length).toBe(9)
      expect((html.match(/class="fact-label"[^]*?About: /g) ?? []).length).toBe(9) // each number has its ⓘ
      expect(html).not.toContain('WTO disputes')                       // not a key fact
      expect(html).toContain('About: official languages')           // source sits behind ⓘ
      expect(html).toContain('Currency:')
      expect(html).not.toContain('More facts')
    }
  })

  it('the US shows no territory languages (national level only)', () => {
    const html = renderToStaticMarkup(createElement(KeyFacts, { c: by('USA'), context: factDefs }))
    for (const l of ['Carolinian', 'Chamorro', 'Hawaiian', 'Samoan']) expect(html).not.toContain(l)
  })

  it('missing facts show as missing, never filled in', () => {
    const ury = by('URY')
    expect(ury.facts!.languages).toEqual([])
    const html = renderToStaticMarkup(createElement(KeyFacts, { c: ury, context: factDefs }))
    expect(html).toMatch(/Official languages:.*not listed at national level/)
  })

  it('migration section lists the top destinations and origins with their source', () => {
    const mex = by('MEX')
    const html = renderToStaticMarkup(createElement(MigrationSection, { m: mex.migration!, name: mex.name }))
    expect(html).toContain('<details')               // collapsed by default: no clutter
    expect(html).toContain(esc(mex.migration!.top_destinations[0].name))
    expect(html).toContain(compact(mex.migration!.emigrants_total!))
    expect(html).toContain('About: migration data')
  })

  it('the Overview tab still shows score, rank and pillars (unchanged) plus the new sections', () => {
    const scored = scoreAll(countries, meta.default_weights)
    const c = by('BRA')
    const html = renderToStaticMarkup(createElement(CountryPanel, {
      country: c, countries, meta, scored: scored.get('BRA'), relations: null, alliances: null, nameOf: (x: string) => x,
      tab: 'overview', setTab: () => {}, onClose: () => {},
    }))
    for (const s of ['Overall risk score', 'pillar-row', 'Migration &amp; diaspora', 'Economic profile', 'Energy']) expect(html).toContain(s)
    expect(html).toMatch(/class="panel-sub">BRA · Brasília · <span[^>]*>[A-Za-z ]+<\/span>/) // ISO3 · capital · regime type
    expect(html).not.toMatch(/Wikipedia/)        // the summary paragraph was removed
    expect(html).not.toMatch(/class="source"/)   // no inline source lines on the main screens
    expect(html).not.toContain('More facts')
    // calmer panel: six key facts first, then one "Show more" holding the rest; the three sections inside it, collapsed with a preview
    expect((html.match(/<div class="fact">/g) ?? []).length).toBe(9) // 6 visible + 3 inside "Show more"
    expect(html.indexOf('Show more')).toBeGreaterThan(html.indexOf('pillar-row'))
    expect(html.indexOf('Show more')).toBeLessThan(html.indexOf('Economic profile'))
    expect((html.match(/<details class="more persist">/g) ?? []).length).toBe(4)
    expect(html).toMatch(/Economic profile<\/span><span class="muted sum-preview">· top export: /)
  })
})
