// Phase 3: focus view data and helpers (regions, density colors, label decluttering).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTEXT_RAMP, densityColor, NO_DATA, plainRegionColor } from './colors'
import { declutterBoxes, type MarkerDatum } from './labels'
import type { Admin1File, Country } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const A1 = join(DATA, 'admin1')
const load = (iso: string) => JSON.parse(readFileSync(join(A1, `${iso}.json`), 'utf8')) as Admin1File
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries

describe('admin-1 files', () => {
  it('one file per UN member, each with regions, cities and provenance', () => {
    const files = new Set(readdirSync(A1))
    for (const c of countries) {
      expect(files.has(`${c.iso3}.json`), c.iso3).toBe(true)
      const d = load(c.iso3)
      expect(d.iso3).toBe(c.iso3)
      expect(d.regions.features.length).toBeGreaterThan(0)
      expect(d.cities.length).toBeLessThanOrEqual(3)
      expect(d.sources.regions.source_url).toMatch(/^https:\/\//)
    }
  })

  it('density exists only for the US and Canada, with a cited official source', () => {
    for (const c of countries) {
      const d = load(c.iso3)
      const has = d.regions.features.some((f) => f.properties.density !== null)
      expect(has, c.iso3).toBe(['USA', 'CAN'].includes(c.iso3))
      if (has) {
        expect(d.sources.density!.source).toMatch(/Census Bureau|Statistics Canada/)
        expect(d.regions.features.every((f) => f.properties.density !== null)).toBe(true)
      }
    }
  })

  it('Morocco never extends into Western Sahara (south of 27°40′N)', () => {
    const d = load('MAR')
    for (const f of d.regions.features) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][])
      for (const poly of polys) for (const ring of poly) for (const p of ring) expect(p[1]).toBeGreaterThanOrEqual(27.6666)
    }
  })
})

describe('focus helpers', () => {
  it('density colors: fixed log-like breaks on the context ramp; missing stays "no data"', () => {
    expect(densityColor(0.2)).toBe(CONTEXT_RAMP[0])
    expect(densityColor(7)).toBe(CONTEXT_RAMP[2])
    expect(densityColor(1000)).toBe(CONTEXT_RAMP[6])
    expect(densityColor(null)).toBe(NO_DATA)
    // New Jersey (densest US state) and Nunavut sit at opposite ends
    const nj = load('USA').regions.features.find((f) => f.properties.name === 'New Jersey')!
    expect(densityColor(nj.properties.density!.value)).toBe(CONTEXT_RAMP[6])
  })

  it('plain mode keeps the country color, alternating a slight shade', () => {
    expect(plainRegionColor('#808080', 0)).toBe('#808080')
    expect(plainRegionColor('#808080', 1)).not.toBe('#808080')
  })

  it('label decluttering keeps cities first and drops overlapping labels', () => {
    const ms: MarkerDatum[] = [
      { kind: 'city', name: 'Casablanca', lat: 0, lng: 0 },
      { kind: 'region', name: 'Grand Casablanca', lat: 0, lng: 0.01 },
      { kind: 'region', name: 'Far away', lat: 10, lng: 10 },
    ]
    const proj = (m: MarkerDatum) => ({ x: m.lng * 100, y: m.lat * 100 })
    expect(declutterBoxes(ms, proj)).toEqual([true, false, true])
    expect(declutterBoxes(ms, () => null)).toEqual([false, false, false]) // off-screen
  })
})
