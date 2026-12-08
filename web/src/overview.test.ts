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
  it('every country renders capital, short-labelled facts and a source for languages/currency', () => {
    for (const c of countries) {
      const html = renderToStaticMarkup(createElement(KeyFacts, { c, context: factDefs }))
      expect(html).toContain('Capital')
      for (const cap of c.facts?.capital ?? []) expect(html, c.iso3).toContain(esc(cap))
      for (const d of meta.context_indicators.filter((x) => x.id !== 'trade_disputes' && x.group !== 'solvency')) expect(html, `${c.iso3} ${d.id}`).toContain(esc(d.short!))
      expect(html).not.toContain('WTO disputes')                       // not a key fact
      expect(html).toContain('About: languages and currency')           // source sits behind ⓘ
      expect(html).toMatch(/<summary>More facts<\/summary>/)            // everything past the headline is collapsed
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
    for (const s of ['Overall risk score', 'pillar-row', 'Capital', 'Migration &amp; diaspora', 'Brasília', 'More facts']) expect(html).toContain(s)
    expect(html).not.toMatch(/Wikipedia/)        // the summary paragraph was removed
    expect(html).not.toMatch(/class="source"/)   // no inline source lines on the main screens
    // default view: only 5 key facts visible outside collapsed sections
    const visible = html.split('<summary>More facts')[0]
    expect((visible.match(/class="fact"/g) ?? []).length).toBe(5)
  })
})
