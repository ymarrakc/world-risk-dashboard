// Live demo, step data and pure helpers (see demo.ts).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RAIL } from './components/Rail'
import { DEMO_KEY, DEMO_STEPS, DEFAULT_VIEW, fullView, markDemoSeen, OLD_TOUR_KEY, placeBox, shouldWelcome, demoSeen, clampStep, type Rect } from './demo'
import { encodeScenario, isEmpty, PRESETS } from './disruption'
import { buildMeasures } from './measures'
import { activeMode } from './mode'
import type { Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const J = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'))
const meta = J('meta.json') as Meta
const countries = (J('countries.json') as { countries: Country[] }).countries
const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}

describe('demo steps', () => {
  it('13 steps with unique ids, short texts, and no typed numbers (only "30", "2021" and "3D")', () => {
    expect(DEMO_STEPS).toHaveLength(13)
    expect(new Set(DEMO_STEPS.map((s) => s.id)).size).toBe(13)
    for (const s of DEMO_STEPS) {
      expect(s.text.length, s.id).toBeLessThan(200)
      expect(s.title.length, s.id).toBeLessThan(40)
      const rest = `${s.title} ${s.text}`.replace(/\b(30|2021|3D)\b/g, '')
      expect(rest, s.id).not.toMatch(/\d/)
    }
  })
  it('the scenario, replay and contagion steps say "estimate, not a forecast"', () => {
    for (const id of ['whatif', 'replay', 'contagion']) expect(DEMO_STEPS.find((s) => s.id === id)!.text).toContain('estimate, not a forecast')
  })
  it('the story is Egypt and the Suez Canal; the what-if step closes Hormuz, whose estimate covers most countries', () => {
    expect(fullView(DEMO_STEPS[1]).country).toBe('EGY')
    expect(fullView(DEMO_STEPS[4]).scenario.cp).toEqual({ hormuz: 1 })
    expect(DEMO_STEPS.filter((s) => /hormuz/i.test(JSON.stringify(s))).map((s) => s.id)).toEqual(['whatif'])
    expect(PRESETS.map((p) => p.id)).toContain('red_sea') // Suez stays available in the app
    const missing = (id: string) => (J('disruption/coverage.json') as { chokepoints: Record<string, { not_estimated: unknown[] }> }).chokepoints[id].not_estimated.length
    expect([missing('hormuz'), missing('suez')]).toEqual([4, 124])
    expect(fullView(DEMO_STEPS[7]).ctg?.cp).toEqual({ id: 'suez', r: 1 })
  })
  it('every value exists: measure, country, commodity file, network, replay, chokepoints, panels, tabs', () => {
    const measures = new Set(buildMeasures(meta).map((m) => m.id))
    const isos = new Set(countries.map((c) => c.iso3))
    const nets = new Set((J('networks/index.json') as { networks: { id: string }[] }).networks.map((n) => n.id))
    const replays = new Set((J('replays/replays.json') as { replays: { id: string }[] }).replays.map((r) => r.id))
    const chokes = new Set((J('chokepoints.json') as { chokepoints: { id: string }[] }).chokepoints.map((c) => c.id))
    const panels = new Set(RAIL.map((r) => r.id))
    const blocs = new Set((J('alliances.json') as { blocs: { id: string }[] }).blocs.map((b) => b.id))
    for (const s of DEMO_STEPS) {
      const v = fullView(s)
      expect(measures.has(v.measure), s.id).toBe(true)
      if (v.bloc) expect(blocs.has(v.bloc), s.id).toBe(true)
      if (v.country) expect(isos.has(v.country), s.id).toBe(true)
      if (v.com) expect(existsSync(join(DATA, 'commodities', `${v.com}.json`)), s.id).toBe(true)
      if (v.net.on) expect(nets.has(v.net.key === 'commodity' ? `commodity_${v.net.ncom}` : v.net.key), s.id).toBe(true)
      if (v.ctg) expect(nets.has(v.ctg.network), s.id).toBe(true)
      if (v.ctg?.type === 'chokepoint') expect(chokes.has(v.ctg.cp.id), s.id).toBe(true)
      if (v.replay) expect(replays.has(v.replay), s.id).toBe(true)
      for (const id of Object.keys(v.scenario.cp)) expect(chokes.has(id), `${s.id} ${id}`).toBe(true)
      if (v.panel) expect(panels.has(v.panel), s.id).toBe(true)
      expect(s.target.length, s.id).toBeGreaterThan(0)
    }
  })
  it('the replay step uses the replay\'s own model scenario (as ?replay=ever_given expands it)', () => {
    const r = (J('replays/replays.json') as { replays: { id: string; scenario: string }[] }).replays.find((x) => x.id === 'ever_given')!
    expect(encodeScenario(fullView(DEMO_STEPS[5]).scenario)).toBe(r.scenario)
  })
  it('at most one coloring mode per step (activeMode), and the mode matches what the step sets', () => {
    for (const s of DEMO_STEPS) {
      const v = fullView(s)
      const on = [v.net.on, !isEmpty(v.scenario), !!v.com, !!v.bloc, v.measure !== 'overall'].filter(Boolean).length
      expect(on, s.id).toBeLessThanOrEqual(1)
      const m = activeMode({ networksOn: v.net.on, scenarioActive: !isEmpty(v.scenario), commodityId: v.com, blocId: v.bloc, measureId: v.measure })
      expect(m, s.id).toBe(v.net.on ? 'networks' : !isEmpty(v.scenario) ? 'scenario' : v.com ? 'commodity' : v.bloc ? 'alliance' : null)
    }
  })
  it('a step is a full view: unlisted settings are the defaults, whatever step came before', () => {
    const v = fullView(DEMO_STEPS[0])
    expect(v).toEqual(DEFAULT_VIEW)
    expect(fullView(DEMO_STEPS[12])).toEqual(DEFAULT_VIEW)
    expect(fullView(DEMO_STEPS[6]).net).toEqual({ ...DEFAULT_VIEW.net, on: true })
    expect(fullView(DEMO_STEPS[11]).weights).toBeNull() // step 12 shows the sliders without moving them
    expect(clampStep(-3)).toBe(0); expect(clampStep(99)).toBe(12)
  })
})

describe('welcome card: seen key and shared links', () => {
  it('true only on a clean first visit', () => {
    expect(shouldWelcome(store(), '', '')).toBe(true)
    expect(shouldWelcome(store(), '', '#/')).toBe(true)
  })
  it('false after skip (key set), and the old tour key is removed', () => {
    const s = store({ [OLD_TOUR_KEY]: 'done' })
    markDemoSeen(s)
    expect(s.m.get(DEMO_KEY)).toBe('seen'); expect(s.m.has(OLD_TOUR_KEY)).toBe(false)
    expect(shouldWelcome(s, '', '')).toBe(false); expect(demoSeen(s)).toBe(true)
  })
  it('false with any query or any hash (a shared link opens as it was sent)', () => {
    for (const q of ['?panel=fx', '?scn=cp.suez.100', '?x']) expect(shouldWelcome(store(), q, ''), q).toBe(false)
    for (const h of ['#/c/FRA', '#/how', '#/compare/FRA/DEU']) expect(shouldWelcome(store(), '', h), h).toBe(false)
  })
  it('false when storage throws or is missing', () => {
    const bad = { getItem: () => { throw new Error('denied') } }
    expect(shouldWelcome(bad, '', '')).toBe(false)
    expect(shouldWelcome(null, '', '')).toBe(false)
    expect(() => markDemoSeen({ setItem: () => { throw new Error('denied') }, removeItem: () => {} })).not.toThrow()
  })
})

describe('demo box position', () => {
  const area = { top: 64, bottom: 820 }
  const box = { w: 360, h: 160 }
  const hit = (p: { left: number; top: number }, r: Rect) => p.left < r.right && r.left < p.left + box.w && p.top < r.bottom && r.top < p.top + box.h
  it('bottom right when nothing is in the way', () => {
    expect(placeBox(1440, 900, box, [], area)).toEqual({ left: 1428 - 360, top: 660 })
  })
  it('a country panel on the right and the legend at the bottom left: the free band between them', () => {
    const panel = { left: 1028, top: 64, right: 1428, bottom: 703 }, legend = { left: 70, top: 640, right: 430, bottom: 860 }
    const p = placeBox(1440, 900, box, [panel, legend], area)
    expect(hit(p, panel) || hit(p, legend)).toBe(false)
  })
  it('1024 px with a country panel: still clear of the panel and the legend', () => {
    const panel = { left: 652, top: 92, right: 1012, bottom: 700 }, legend = { left: 70, top: 620, right: 430, bottom: 730 }
    const p = placeBox(1024, 768, box, [panel, legend], { top: 92, bottom: 700 })
    expect(hit(p, panel) || hit(p, legend)).toBe(false)
  })
})
