// B6: country names are the UN M49 English names (data/curated/m49_names.json); Naoero is also found as Nauru.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findCountry, matchCountries, nameMatches, noMatchMessage, normalizeName, SEARCH_ALIASES, searchTerms } from './names'
import { resolveCountry } from './components/CountrySearch'
import { shortName } from './network'
import type { Country } from './types'

const countries = (JSON.parse(readFileSync(join(__dirname, '../public/data/countries.json'), 'utf8')) as { countries: Country[] }).countries
const m49 = JSON.parse(readFileSync(join(__dirname, '../../data/curated/m49_names.json'), 'utf8')) as { names: Record<string, string>; source: string; as_of: string }

describe('country names (B6)', () => {
  it('all 193 names match the UN M49 English list, which has a source and date', () => {
    expect(countries).toHaveLength(193)
    expect(m49.source).toMatch(/^https:\/\/unstats\.un\.org\//)
    expect(m49.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    for (const c of countries) expect(c.name).toBe(m49.names[c.iso3])
  })
  it('the style problems from the UN page are gone', () => {
    const by = Object.fromEntries(countries.map((c) => [c.iso3, c.name]))
    expect(by.GNB).toBe('Guinea-Bissau')
    expect(by.CIV).toBe('Côte d’Ivoire')
    expect(by.BHS).toBe('Bahamas')
    expect(by.GMB).toBe('Gambia')
    expect(by.CHN).toBe('China')
  })
  it('Naoero keeps its UN name and is found by its former name', () => {
    const nru = countries.find((c) => c.iso3 === 'NRU')!
    expect(nru.name).toBe('Naoero')
    expect(nru.former_name).toBe('Nauru')
    expect(findCountry(countries, 'Nauru')?.iso3).toBe('NRU')
    expect(findCountry(countries, 'nau')?.iso3).toBe('NRU')
    expect(nameMatches(nru, 'nauru')).toBe(true)
    expect(findCountry(countries, 'France')?.iso3).toBe('FRA')
    expect(findCountry(countries, 'usa')?.iso3).toBe('USA')
  })
})

describe('country search', () => {
  const find = (q: string) => matchCountries(countries, q).map((c) => c.iso3).sort()
  it.each([
    // names and abbreviations that used to open the wrong country or nothing
    ['UK', 'GBR'], ['US', 'USA'], ['USA', 'USA'], ['UAE', 'ARE'], ['DRC', 'COD'], ['South Korea', 'KOR'], ['North Korea', 'PRK'],
    ['Turkey', 'TUR'], ['Vietnam', 'VNM'], ['Laos', 'LAO'], ['Ivory Coast', 'CIV'], ['DR Congo', 'COD'], ['Cape Verde', 'CPV'],
    ['Czech Republic', 'CZE'], ['Swaziland', 'SWZ'], ['Burma', 'MMR'],
    // an exact name wins over the longer names that contain it
    ['Guinea', 'GIN'], ['Niger', 'NER'], ['Congo-Brazzaville', 'COG'], ['Republic of the Congo', 'COG'], ['Congo-Kinshasa', 'COD'], ['Sudan', 'SDN'], ['Samoa', 'WSM'], ['Dominica', 'DMA'], ['Republic of Korea', 'KOR'],
    // case, accents, apostrophes, punctuation, "the"
    ['turkiye', 'TUR'], ["cote d'ivoire", 'CIV'], ['CÔTE D’IVOIRE', 'CIV'], ['Lao People’s Democratic Republic', 'LAO'], ['u.k.', 'GBR'], ['S. Korea', 'KOR'], ['N Korea', 'PRK'],
    ['  the Gambia ', 'GMB'], ['Guinea Bissau', 'GNB'], ['St. Lucia', 'LCA'], ['Trinidad & Tobago', 'TTO'], ['fra', 'FRA'],
  ])('%s finds %s only', (q, iso3) => {
    expect(find(q)).toEqual([iso3])
    expect(findCountry(countries, q)?.iso3).toBe(iso3)
  })
  it.each([
    ['Korea', ['KOR', 'PRK']], ['Congo', ['COD', 'COG']], ['the congo', ['COD', 'COG']], ['united', ['ARE', 'GBR', 'TZA', 'USA']], ['guin', ['GIN', 'GNB']], ['Congo-', ['COD', 'COG']],
  ])('%s matches %j', (q, isos) => {
    expect(find(q)).toEqual(isos)
    if (isos.length > 1) expect(findCountry(countries, q)).toBeUndefined()
  })
  it.each(['u', 'uk ra', 'zz', 'an', 'zzzz', '’', 'Taiwan', 'Kosovo', 'Palestine', 'State of Palestine', 'Republic of China', 'Chinese Taipei', 'TWN', 'XKX', 'PSE'])('%s matches nothing', (q) => {
    expect(find(q)).toEqual([])
  })
  it('one or two letters match only an exact code or alias', () => {
    const exact = new Set(countries.flatMap(searchTerms).filter((t) => t.length < 3))
    expect([...exact].sort()).toEqual(['nz', 'uk', 'us'])
    const abc = [...'abcdefghijklmnopqrstuvwxyz']
    for (const q of [...abc, ...abc.flatMap((a) => abc.map((b) => a + b))]) expect(find(q)).toHaveLength(exact.has(q) ? 1 : 0)
  })
  it('no match says so; places outside the 193 are named neutrally', () => {
    expect(noMatchMessage('zzzz')).toBe('No match for “zzzz” among the 193 UN member states covered here.')
    expect(noMatchMessage('zz')).toBe('No exact match for “zz”. Type at least 3 letters.')
    for (const p of ['Taiwan', 'Kosovo', 'Palestine']) expect(noMatchMessage(p.toLowerCase())).toBe(`${p} is not among the 193 UN member states covered here.`)
  })
  it('every name, short name, ISO3 code and alias opens its own country, and no two countries share one', () => {
    const owner = new Map<string, string>()
    for (const c of countries) for (const t of searchTerms(c)) {
      expect(owner.get(t), `"${t}" is used by ${owner.get(t)} and ${c.iso3}`).toBeUndefined()
      owner.set(t, c.iso3)
      expect(find(t)).toEqual(t === 'congo' ? ['COD', 'COG'] : [c.iso3]) // "Congo" is a choice, although it is COG's exact name
    }
  })
  it('aliases belong to covered countries and repeat nothing the app already knows', () => {
    const by = new Map(countries.map((c) => [c.iso3, c]))
    for (const [iso3, aliases] of Object.entries(SEARCH_ALIASES)) {
      const c = by.get(iso3)!
      expect(c, iso3).toBeDefined()
      const known = [iso3, c.name, c.former_name ?? '', shortName(c.name)].map(normalizeName)
      for (const a of aliases) expect(known, `${iso3}: ${a}`).not.toContain(normalizeName(a))
    }
  })
})

describe('one matching for every country box', () => {
  it('resolveCountry: one country, a choice, no match, the excluded one', () => {
    expect(resolveCountry(countries, 'uk')).toEqual({ iso3: 'GBR' })
    const c = resolveCountry(countries, 'Congo')
    expect('note' in c && c.note.choices.map((x) => x.iso3).sort()).toEqual(['COD', 'COG'])
    expect('note' in c && resolveCountry(countries, 'Congo', 'COG')).toMatchObject({ note: { choices: [{ iso3: 'COD' }] } })
    expect(resolveCountry(countries, 'zzzz')).toMatchObject({ note: { choices: [], message: noMatchMessage('zzzz') } })
    expect(resolveCountry(countries, 'America', 'USA')).toMatchObject({ note: { message: 'Pick a different country' } })
    expect(resolveCountry(countries, ' ')).toMatchObject({ note: { message: 'Type a country name.' } })
  })
  it('"Cut trade" and Contagion "Add origin" use it, not their own name comparison', () => {
    const src = (f: string) => readFileSync(join(__dirname, 'components', f), 'utf8')
    expect(src('DisruptionCard.tsx')).toContain('<CutTrade countries={p.countries}'); expect(src('CutTrade.tsx')).toContain('resolveCountry(countries,')
    expect(src('ContagionPanel.tsx')).toMatch(/<CountrySearch [^>]*countries=\{p\.countries\}/)
    for (const f of ['DisruptionCard.tsx', 'ContagionPanel.tsx', 'CutTrade.tsx']) expect(src(f), f).not.toMatch(/name\.toLowerCase\(\) ===/)
  })
})
