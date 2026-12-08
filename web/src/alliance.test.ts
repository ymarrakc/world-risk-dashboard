// Fix pass, step 2: alliance dropdown and highlight.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ALLIANCE_MEMBER, ALLIANCE_OTHER, ALLIANCE_REST, allianceColor, allianceStatus, blocLabel, groupedBlocs } from './alliance'
import CountryPanel from './components/CountryPanel'
import { deltaE } from './cvd'
import { scoreAll } from './score'
import type { AlliancesFile, Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')) as Meta
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries
const alliances = JSON.parse(readFileSync(join(DATA, 'alliances.json'), 'utf8')) as AlliancesFile
const iso = new Set(countries.map((c) => c.iso3))

describe('alliance dropdown', () => {
  it('every bloc in the data appears exactly once, grouped, with member counts', () => {
    const g = groupedBlocs(alliances.blocs)
    const ids = g.flatMap((x) => x.blocs.map((b) => b.id))
    expect(ids.sort()).toEqual(alliances.blocs.map((b) => b.id).sort())
    expect(g.map((x) => x.label)).toEqual(expect.arrayContaining(['Military', 'Economic and trade', 'Political and regional', 'Energy']))
    for (const b of alliances.blocs) expect(blocLabel(b)).toMatch(new RegExp(`^${b.name.replace(/[+]/g, '\\+')} \\(\\d+`))
  })

  it('each alliance has valid ISO3 codes (or is flagged) and a source with date', () => {
    for (const b of alliances.blocs) {
      expect(b.members.length).toBeGreaterThan(2)
      for (const m of b.members) expect(iso.has(m.iso3) || m.iso3 === 'ESH', `${b.id} ${m.iso3}`).toBe(true)
      expect(b.source && b.as_of).toBeTruthy()
    }
  })

  it('highlight colors: members, other statuses and the rest are clearly distinct', () => {
    expect(deltaE(ALLIANCE_MEMBER, ALLIANCE_REST)).toBeGreaterThan(30)
    expect(deltaE(ALLIANCE_OTHER, ALLIANCE_MEMBER)).toBeGreaterThan(8)
    expect(allianceColor(undefined)).toBe(ALLIANCE_REST)
  })
})

describe('highlight <-> Alliances tab', () => {
  const scored = scoreAll(countries, meta.default_weights)
  const tab = (c: Country) => renderToStaticMarkup(createElement(CountryPanel, {
    country: c, countries, meta, scored: scored.get(c.iso3), relations: null, alliances, nameOf: (x: string) => x,
    tab: 'alliances', setTab: () => {}, onClose: () => {},
  }))
  it('every highlighted member lists that alliance in its tab, and no non-member does', () => {
    const html = new Map(countries.map((c) => [c.iso3, tab(c)]))
    for (const b of alliances.blocs) {
      const st = allianceStatus(b)
      for (const c of countries) {
        const has = html.get(c.iso3)!.includes(`>${b.name.replace(/&/g, '&amp;')}<`)
        expect(has, `${b.id} ${c.iso3}`).toBe(st.has(c.iso3))
      }
    }
  })
})
