// A2: thin-data countries appear in the ranking with a provisional score and a badge; official scores and ranks unchanged.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import RankTable, { listed, rankKey } from './components/RankTable'
import { scoreAll } from './score'
import type { Country, Meta } from './types'

const countries = (JSON.parse(readFileSync(join(__dirname, '../public/data/countries.json'), 'utf8')) as { countries: Country[] }).countries
const meta = JSON.parse(readFileSync(join(__dirname, '../public/data/meta.json'), 'utf8')) as Meta
const scored = scoreAll(countries, meta.default_weights)

describe('thin data in the ranking', () => {
  it('official scores and ranks are unchanged; thin-data countries get no official rank', () => {
    for (const c of countries) {
      const s = scored.get(c.iso3)!
      if (c.rank) { expect(s.rank).toBe(c.rank); expect(s.thin).toBeFalsy() }
      else expect(s.rank).toBeNull()
    }
  })
  it('Somalia, Syria, North Korea and Eritrea are listed with the flag; the toggle hides them', () => {
    const all = listed(countries, scored, false).map((c) => c.iso3)
    for (const iso of ['SOM', 'SYR', 'PRK', 'ERI']) { expect(all, iso).toContain(iso); expect(scored.get(iso)!.thin, iso).toBe(true) }
    const hidden = listed(countries, scored, true).map((c) => c.iso3)
    for (const iso of ['SOM', 'SYR', 'PRK', 'ERI']) expect(hidden, iso).not.toContain(iso)
    expect(hidden.length).toBe(countries.filter((c) => c.rank).length)
  })
  it('Sudan is no longer the last rank shown (riskiest first: a thin-data country comes first)', () => {
    const rows = listed(countries, scored, false)
    const key = (c: Country) => rankKey(scored.get(c.iso3))! // the table's own sort key (≈N after #N)
    const riskiest = [...rows].sort((a, b) => key(b) - key(a))[0]
    expect(riskiest.iso3).not.toBe('SDN'); expect(scored.get(riskiest.iso3)!.thin).toBe(true)
  })
  it('placed rank = 1 + the number of ranked countries with a lower score', () => {
    const official = countries.filter((c) => c.rank).map((c) => scored.get(c.iso3)!.overall!)
    for (const c of countries) { const s = scored.get(c.iso3)!; if (s.thin) expect(s.placedRank).toBe(1 + official.filter((v) => v < s.overall!).length) }
  })
  it('the table shows the header count, the badge with its tooltip, and the toggle', () => {
    const html = renderToStaticMarkup(createElement(RankTable, { countries, scored, selected: null, onSelect: () => {}, highlight: null, embedded: true }))
    expect(html).toContain(`${countries.filter((c) => c.rank).length} countries ranked, ${countries.filter((c) => scored.get(c.iso3)?.thin).length} with thin data`)
    expect(html).toMatch(/<span class="badge warn" title="Thin data: provisional score, not official\.[^"]*Coverage \d+%\.">Thin data<\/span>/)
    expect(html).toContain('Hide thin-data countries')
  })
})

describe('rank order: an official rank leads a provisional one (layout fix 2)', () => {
  const rows = listed(countries, scored, false)
  const asc = [...rows].sort((a, b) => rankKey(scored.get(a.iso3))! - rankKey(scored.get(b.iso3))!).map((c) => c.iso3)
  it('ascending: Denmark (#1) comes before Andorra and Monaco (both ≈1)', () => {
    expect(scored.get('DNK')!.rank).toBe(1)
    expect(scored.get('AND')!.placedRank).toBe(1); expect(scored.get('MCO')!.placedRank).toBe(1)
    expect(asc[0]).toBe('DNK')
    expect(asc.indexOf('DNK')).toBeLessThan(asc.indexOf('AND')); expect(asc.indexOf('DNK')).toBeLessThan(asc.indexOf('MCO'))
    expect(asc.indexOf('AND')).toBeLessThan(asc.indexOf(countries.find((c) => c.rank === 2)!.iso3)) // ≈1 still before #2
  })
  it('descending (riskiest first) still includes Somalia, Syria and North Korea; North Korea first', () => {
    const desc = [...asc].reverse()
    for (const iso of ['SOM', 'SYR', 'PRK']) expect(desc, iso).toContain(iso)
    expect(desc[0]).toBe('PRK'); expect(desc[1]).toBe('SYR')
  })
  it('official ranks and placed ranks are unchanged', () => {
    for (const c of countries) {
      const s = scored.get(c.iso3)!
      if (c.rank) expect(s.rank).toBe(c.rank)
    }
    expect(scored.get('PRK')!.placedRank).toBe(177); expect(scored.get('SYR')!.placedRank).toBe(176)
  })
})
