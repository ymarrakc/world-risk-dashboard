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
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;')

describe('Overview (Phase 4)', () => {
  it('every country renders capital, short-labelled facts and a source for languages/currency', () => {
    for (const c of countries) {
      const html = renderToStaticMarkup(createElement(KeyFacts, { c, context: meta.context_indicators }))
      expect(html).toContain('Capital')
      for (const cap of c.facts?.capital ?? []) expect(html, c.iso3).toContain(esc(cap))
      for (const d of meta.context_indicators) expect(html, `${c.iso3} ${d.id}`).toContain(esc(d.short!))
      expect(html).toContain('per Wikidata')
    }
  })

  it('missing facts show as missing, never filled in', () => {
    const ury = by('URY')
    expect(ury.facts!.languages).toEqual([])
    const html = renderToStaticMarkup(createElement(KeyFacts, { c: ury, context: meta.context_indicators }))
    expect(html).toMatch(/Official languages:.*not listed/)
  })

  it('migration section lists the top destinations and origins with their source', () => {
    const mex = by('MEX')
    const html = renderToStaticMarkup(createElement(MigrationSection, { m: mex.migration!, name: mex.name }))
    expect(html).toContain('<details')               // collapsed by default: no clutter
    expect(html).toContain(esc(mex.migration!.top_destinations[0].name))
    expect(html).toContain(compact(mex.migration!.emigrants_total!))
    expect(html).toContain('UN DESA')
  })

  it('the Overview tab still shows score, rank and pillars (unchanged) plus the new sections', () => {
    const scored = scoreAll(countries, meta.default_weights)
    const c = by('BRA')
    const html = renderToStaticMarkup(createElement(CountryPanel, {
      country: c, countries, meta, scored: scored.get('BRA'), relations: null, alliances: null, nameOf: (x: string) => x,
      tab: 'overview', setTab: () => {}, onClose: () => {},
    }))
    for (const s of ['Overall risk score', 'Pillars', 'Key facts', 'Migration &amp; diaspora', 'Brasília', 'Wikipedia']) expect(html).toContain(s)
  })
})
