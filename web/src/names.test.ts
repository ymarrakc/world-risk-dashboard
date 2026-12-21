// B6: country names are the UN M49 English names (data/curated/m49_names.json); Naoero is also found as Nauru.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findCountry, nameMatches } from './names'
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
