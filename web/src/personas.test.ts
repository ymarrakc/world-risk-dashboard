// Persona presets: existing settings only, one mode each, and the same URL language as the rest of the app.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildMeasures } from './measures'
import { activeMode } from './mode'
import { PICKER } from './network'
import { matchPersona, PERSONAS, personaSearch, personaState } from './personas'
import type { Meta } from './types'
import { LAYERS, PANEL_IDS, readPanel, readUrlState, URL_DEFAULTS } from './urlState'

const meta = JSON.parse(readFileSync(join(__dirname, '../public/data/meta.json'), 'utf8')) as Meta
const measureIds = new Set(buildMeasures(meta).map((m) => m.id))
// short neutral-wording guard (the replays guard lives in the Python tests; logged in AGENT_LOG)
const LOADED = ['aggression', 'aggressor', 'justified', 'unjustified', 'rogue', 'regime', 'terror', 'evil', 'hostile', 'enemy']

describe('persona presets', () => {
  it('three presets in order, each with a title and a short "who" line', () => {
    expect(PERSONAS.map((p) => p.id)).toEqual(['trader', 'macro', 'geopolitics'])
    for (const p of PERSONAS) { expect(p.title.length).toBeGreaterThan(0); expect(p.who.length).toBeGreaterThan(0); expect(p.who.length).toBeLessThanOrEqual(110) }
  })
  it('every setting already exists', () => {
    for (const p of PERSONAS) {
      const v = p.view
      if (v.measure) expect(measureIds.has(v.measure), v.measure).toBe(true)
      if (v.com) expect(existsSync(join(__dirname, `../public/data/commodities/${v.com}.json`)), v.com).toBe(true)
      if (v.net) expect(PICKER.some((x) => x.key === v.net), v.net).toBe(true)
      for (const l of v.layers ?? []) expect((LAYERS as readonly string[]).includes(l), l).toBe(true)
      if (v.panel) expect((PANEL_IDS as readonly string[]).includes(v.panel), v.panel).toBe(true)
      if (v.bloc) expect(v.bloc).toMatch(/^[A-Za-z ]+$/)
    }
    expect(buildMeasures(meta).find((m) => m.id === 'pillar_fiscal')?.label).toBe('Fiscal & external pillar')
  })
  it('one mode at a time: each preset turns on exactly its mode and one coloring setting', () => {
    for (const p of PERSONAS) {
      const s = personaState(p.id)
      expect(activeMode({ networksOn: !!s.net, scenarioActive: false, commodityId: s.com, blocId: s.bloc, measureId: s.measure }), p.id).toBe(p.mode)
      const on = [s.net !== '', s.com !== '', s.bloc !== '', s.measure !== URL_DEFAULTS.measure].filter(Boolean).length
      expect(on, p.id).toBe(1)
    }
  })
  it('the addresses are the app’s own URL language (writeSearch + withPanel)', () => {
    expect(personaSearch('trader')).toBe('?layers=maritime&com=crude_oil&panel=commodities')
    expect(personaSearch('macro')).toBe('?measure=pillar_fiscal&panel=fx')
    expect(personaSearch('geopolitics')).toBe('?layers=conflict&net=sanctions')
    for (const p of PERSONAS) expect(personaSearch(p.id)).not.toMatch(/persona|preset/)
  })
  it('round trip: reading the address gives back the preset', () => {
    for (const p of PERSONAS) {
      const q = personaSearch(p.id)
      expect(readUrlState(q), p.id).toEqual(personaState(p.id))
      expect(readPanel(q), p.id).toBe(p.view.net ? '' : p.view.panel ?? '')
    }
  })
  it('neutral wording: the lines describe tasks', () => {
    for (const p of PERSONAS) for (const w of LOADED) expect(`${p.title} ${p.who}`.toLowerCase(), `${p.id}: ${w}`).not.toContain(w)
  })
  it('matchPersona marks the preset on screen, and nothing once a setting changes', () => {
    const cur = { measure: 'overall', bloc: '', layers: ['maritime'], com: 'crude_oil', net: '', panel: 'commodities' }
    expect(matchPersona(cur)).toBe('trader')
    expect(matchPersona({ ...cur, layers: ['maritime', 'conflict'] })).toBeNull()
    expect(matchPersona({ ...cur, panel: '' })).toBeNull()
    expect(matchPersona({ measure: 'pillar_fiscal', bloc: '', layers: [], com: '', net: '', panel: 'fx' })).toBe('macro')
    expect(matchPersona({ measure: 'overall', bloc: '', layers: ['conflict'], com: '', net: 'sanctions', panel: 'networks' })).toBe('geopolitics')
    expect(matchPersona({ measure: 'overall', bloc: '', layers: [], com: '', net: '', panel: '' })).toBeNull()
  })
})
