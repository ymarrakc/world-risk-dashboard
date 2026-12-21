// URL state: read and write the shareable view state; country hash with tab.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { countryHash, parseCountryHash, readUrlState, URL_DEFAULTS, writeSearch } from './urlState'

describe('query string view state', () => {
  it('empty search gives the defaults, and the defaults write an empty search', () => {
    expect(readUrlState('')).toEqual(URL_DEFAULTS)
    expect(writeSearch('', URL_DEFAULTS)).toBe('')
  })
  it('round-trips a full state', () => {
    const st = { measure: 'inflation', bloc: 'NATO', layers: ['conflict', 'maritime'], net: 'sanctions', mode: 'dependence' as const, com: 'copper', ncom: 'wheat', dim: '' as const, height: 'risk' as const }
    const q = writeSearch('', st)
    expect(q).toBe('?measure=inflation&bloc=NATO&layers=conflict,maritime&net=sanctions&mode=dependence&com=copper&ncom=wheat')
    expect(readUrlState(q)).toEqual(st)
  })
  it('keeps parameters it does not own (the disruption scenario) and drops defaults', () => {
    const q = writeSearch('?scn=cp.hormuz.100&measure=gdp_growth', { ...URL_DEFAULTS })
    expect(q).toBe('?scn=cp.hormuz.100')
  })
  it('mode and the Networks commodity are only written while Networks is on', () => {
    expect(writeSearch('', { ...URL_DEFAULTS, mode: 'dependence', ncom: 'wheat' })).toBe('')
  })
  it('layers are written in a fixed order, unknown ones ignored', () => {
    expect(writeSearch('', { ...URL_DEFAULTS, layers: ['maritime', 'bogus', 'conflict'] })).toBe('?layers=conflict,maritime')
    expect(readUrlState('?layers=energy,bogus').layers).toEqual(['energy'])
  })
  it('old ?layers=chokepoints or routes links mean the merged maritime layer', () => {
    expect(readUrlState('?layers=chokepoints').layers).toEqual(['maritime'])
    expect(readUrlState('?layers=routes,conflict').layers).toEqual(['conflict', 'maritime'])
  })
  it('malformed values fall back to the defaults', () => {
    const r = readUrlState('?measure=<script>&net=a%20b&mode=weird&bloc=' + 'x'.repeat(60))
    expect(r).toEqual(URL_DEFAULTS)
  })
})

describe('country hash', () => {
  it('writes overview as the bare country and other tabs as a suffix', () => {
    expect(countryHash('FRA')).toBe('#/c/FRA')
    expect(countryHash('FRA', 'economy')).toBe('#/c/FRA/economy')
  })
  it('parses with and without a tab; unknown tabs mean overview; other hashes are not countries', () => {
    expect(parseCountryHash('#/c/FRA')).toEqual({ iso3: 'FRA', tab: 'overview' })
    expect(parseCountryHash('#/c/JPN/alliances')).toEqual({ iso3: 'JPN', tab: 'alliances' })
    expect(parseCountryHash('#/c/JPN/bogus')).toEqual({ iso3: 'JPN', tab: 'overview' })
    for (const h of ['#/', '', '#/compare/JPN/TUN', '#/how', '#/c/fra']) expect(parseCountryHash(h), h).toBeNull()
  })
})

describe('App wiring', () => {
  const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
  it('every piece of view state is read from and written to the address', () => {
    for (const k of ['readUrlState(window.location.search).com', 'readUrlState(window.location.search).net', 'readUrlState(window.location.search).mode',
      'readUrlState(window.location.search).ncom']) expect(app).toContain(k)
    expect(app).toMatch(/writeSearch\(window\.location\.search, \{ measure: measureId, bloc: blocId,/)
  })
  it('selecting a country adds a history entry and Back/Forward follow the address', () => {
    expect(app).toContain('pushUrl(countryHash(iso3))') // live demo: history writes go through the nav.ts gate
    expect(app).toContain("window.addEventListener('popstate', on)")
  })
  it('Esc closes the innermost thing first and respects a popover that already handled it', () => {
    expect(app).toMatch(/if \(chokeIdRef\.current\)[\s\S]{0,80}if \(routeSelRef\.current\)[\s\S]{0,80}if \(focusModeRef\.current\)[\s\S]{0,80}if \(selectedRef\.current\)/)
    expect(app).toContain('e.defaultPrevented')
  })
})
