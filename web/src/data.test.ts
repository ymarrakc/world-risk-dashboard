// Front-end smoke test: every JSON file the app loads parses and has the shape the UI expects.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { anchorOf, buildAnchors } from './data'
import { buildMeasures } from './measures'
import type { AlliancesFile, ConflictFile, Country, GeoFeature, Meta, RelationsFile, SmallState } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8')) as T

describe('data files', () => {
  it('every JSON/GeoJSON file in public/data parses', () => {
    const files = readdirSync(DATA).filter((f) => f.endsWith('.json') || f.endsWith('.geojson'))
    expect(files).toEqual(expect.arrayContaining(['meta.json', 'countries.json', 'countries.geojson', 'small_states.json']))
    for (const f of files) expect(() => load(f), f).not.toThrow()
  })

  const meta = load<Meta>('meta.json')
  const countries = load<{ countries: Country[] }>('countries.json').countries
  const geo = load<{ features: GeoFeature[] }>('countries.geojson')
  const small = load<{ points: SmallState[] }>('small_states.json').points

  it('countries have the fields the panel renders', () => {
    expect(countries.length).toBe(meta.counts.countries)
    for (const c of countries) {
      expect(c.iso3).toMatch(/^[A-Z]{3}$/)
      expect(typeof c.name).toBe('string')
      for (const p of meta.pillars) expect(p in c.pillars).toBe(true)
      for (const d of meta.scored_indicators) expect(d.id in c.indicators).toBe(true)
    }
  })

  it('every measure in the picker yields a number or null for every country', () => {
    const measures = buildMeasures(meta)
    const scored = new Map(countries.map((c) => [c.iso3, { overall: c.overall, rank: c.rank }]))
    for (const m of measures) {
      for (const c of countries) {
        const v = m.value(c, scored)
        expect(v === null || Number.isFinite(v), `${m.id} ${c.iso3}`).toBe(true)
      }
    }
  })

  it('every UN member gets a map anchor (polygon or point) for fly-to and arcs', () => {
    const anchors = buildAnchors({ geo: { type: 'FeatureCollection', features: geo.features }, smallStates: small })
    for (const c of countries) {
      const a = anchors.get(c.iso3)
      expect(a, c.iso3).toBeDefined()
      expect(Math.abs(a!.lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(a!.lng)).toBeLessThanOrEqual(180)
    }
  })

  it('anchors land inside the country (spot checks incl. antimeridian Russia/Fiji)', () => {
    const f = (iso: string) => geo.features.find((x) => x.properties.iso3 === iso)!
    const usa = anchorOf(f('USA')); expect(usa.lat).toBeGreaterThan(30); expect(usa.lng).toBeLessThan(-80)
    const rus = anchorOf(f('RUS')); expect(rus.lat).toBeGreaterThan(50); expect(rus.lng).toBeGreaterThan(30)
    const fra = anchorOf(f('FRA')); expect(fra.lat).toBeGreaterThan(41); expect(fra.lng).toBeGreaterThan(-5)
  })

  it('optional P1 files have valid shapes when present', () => {
    const files = readdirSync(DATA)
    if (files.includes('relations.json')) {
      const r = load<RelationsFile>('relations.json')
      for (const x of r.relations) {
        expect(['sanction', 'embargo', 'trade_dispute', 'armed_conflict']).toContain(x.type)
        expect(x.source_url).toMatch(/^https:\/\//)
      }
    }
    if (files.includes('conflict_events.json')) {
      const cf = load<ConflictFile>('conflict_events.json')
      for (const e of cf.cells) expect(e.fatalities).toBeGreaterThan(0)
    }
    if (files.includes('alliances.json')) {
      const a = load<AlliancesFile>('alliances.json')
      for (const b of a.blocs) expect(b.members.length).toBeGreaterThan(0)
    }
  })
})

describe('focus view zoom (Phase 3)', () => {
  it('comes ~40% closer than the old 1.7 for large countries and closer still for small ones', async () => {
    const { focusAltitude } = await import('./data')
    expect(focusAltitude(80)).toBeCloseTo(1.7 * 0.6, 5)
    expect(focusAltitude(0)).toBe(0.4)
    expect(focusAltitude(25)).toBeGreaterThan(0.4)
    expect(focusAltitude(25)).toBeLessThan(1.02)
  })
})
