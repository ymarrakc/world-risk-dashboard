// Left rail: one panel at a time, remembered; every feature stays reachable.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initialRail, RAIL, RAIL_KEY, rememberRail } from './components/Rail'

describe('left rail', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } } }
  it('has the six panels', () => expect(RAIL.map((r) => r.id)).toEqual(['map', 'networks', 'whatif', 'commodities', 'ranking', 'weights']))
  it('remembers the last open panel, and a collapsed rail', () => {
    const { m, s } = mem()
    expect(initialRail(s)).toBeNull() // first visit: collapsed, the starter cards use the space
    rememberRail('ranking', s); expect(m.get(RAIL_KEY)).toBe('ranking'); expect(initialRail(s)).toBe('ranking')
    rememberRail(null, s); expect(initialRail(s)).toBeNull()
    expect(initialRail({ getItem: () => 'bogus' })).toBeNull()
    expect(initialRail({ getItem: () => { throw new Error('denied') } })).toBeNull()
  })
  it('App: every former sidebar card and top-bar control is in a rail panel; the top bar keeps Color by and Search', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    for (const [panel, comp] of [['map', 'LayersMenu inline'], ['map', 'AllianceSelect'], ['networks', 'NetworkPanel'], ['weights', 'WeightSliders embedded'],
      ['ranking', 'RankTable embedded'], ['commodities', 'CommoditiesCard embedded'], ['whatif', 'DisruptionCard embedded']])
      expect(app, `${panel}: ${comp}`).toMatch(new RegExp(`railPanel === '${panel}' && [\\s\\S]{0,900}<${comp}`))
    const top = app.slice(app.indexOf('<header className="topbar">'), app.indexOf('</header>'))
    expect(top).toContain('aria-label="Measure"'); expect(top).toContain('aria-label="Search a country"')
    expect(app).toContain("if (selected && window.innerWidth < 1280) setRailPanelRaw(null)") // small screens: never both panels
  })
})
