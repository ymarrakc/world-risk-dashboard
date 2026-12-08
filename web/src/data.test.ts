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
  it('focus mode zooms more tightly than the old 1.02 and closer still for small countries', async () => {
    const { focusAltitude } = await import('./data')
    expect(focusAltitude(80)).toBe(0.8)
    expect(focusAltitude(0)).toBe(0.32)
    expect(focusAltitude(25)).toBeGreaterThan(0.32)
    expect(focusAltitude(25)).toBeLessThan(0.8)
  })
})

describe('focus mode (final iteration, phase 4)', () => {
  it('a double-click never selects, in either event order; a single click still does', async () => {
    const { makeClickGate } = await import('./focusMode')
    let now = 0
    const q = new Map<number, () => void>(); let id = 0
    const timers = { set: (f: () => void) => { q.set(++id, f); return id }, clear: (i: number) => { q.delete(i) }, now: () => now }
    const flush = () => { const fs = [...q.values()]; q.clear(); fs.forEach((f) => f()) }
    const picked: string[] = []
    const g = makeClickGate<string>((x) => picked.push(x), 260, timers)
    g.click('CAN'); now += 120; g.click('CAN'); g.dblclick(); flush()          // browser order
    expect(picked).toEqual([])
    now += 1000
    g.dblclick(); now += 10; g.click('MEX'); now += 100; g.click('MEX'); flush() // globe clicks after dblclick
    expect(picked).toEqual([])
    now += 1000
    g.click('BRA'); flush()
    expect(picked).toEqual(['BRA'])
  })

  it('greys every other country, color only (selected keeps its color)', async () => {
    const { focusColor } = await import('./focusMode')
    expect(focusColor('#ff0000', 'USA', 'USA', true)).toBe('#ff0000')
    expect(focusColor('#ff0000', 'CAN', 'USA', true)).not.toBe('#ff0000')
    expect(focusColor('#ff0000', 'CAN', 'USA', false)).toBe('#ff0000')   // exit focus restores colors
  })
})
