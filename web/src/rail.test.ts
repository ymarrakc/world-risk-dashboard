// Left rail: one panel at a time, remembered; every feature stays reachable.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initialRail, RAIL, RAIL_KEY, rememberRail } from './components/Rail'

describe('left rail', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } } }
  it('has the seven panels, Currencies right after Commodities', () => expect(RAIL.map((r) => r.id)).toEqual(['map', 'networks', 'whatif', 'commodities', 'fx', 'ranking', 'weights']))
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
      ['ranking', 'RankTable embedded'], ['commodities', 'CommoditiesCard embedded'], ['fx', 'Suspense fallback={<Loading what="currencies" panel />}><CurrenciesCard'], ['whatif', 'DisruptionCard embedded']])
      expect(app, `${panel}: ${comp}`).toMatch(new RegExp(`railPanel === '${panel}' && [\\s\\S]{0,900}<${comp}`))
    const top = app.slice(app.indexOf('<header className="topbar">'), app.indexOf('</header>'))
    expect(top).toContain('aria-label="Measure"'); expect(top).toContain('aria-label="Search a country"')
    expect(app).toContain("if (selected && window.innerWidth < 1280) setRailPanelRaw(null)") // small screens: never both panels
  })
  it('Currencies opens and closes like the other panels, one panel at a time', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    // one state value holds the open panel, so two can never be open; clicking the open panel's icon collapses it
    expect(app).toContain('setRailPanel(railPanel === id ? null : id)')
    expect(app.match(/railPanel === 'fx' &&/g)?.length).toBe(1)
    expect(RAIL.find((r) => r.id === 'fx')?.label).toBe('Currencies')
    const { m, s } = mem()
    rememberRail('fx', s); expect(initialRail(s)).toBe('fx'); rememberRail(null, s); expect(initialRail(s)).toBeNull()
    expect(m.get(RAIL_KEY)).toBe('none')
  })
  it('the open panel is in the address: ?panel=fx', async () => {
    const { readPanel, withPanel } = await import('./urlState')
    expect(readPanel('?panel=fx')).toBe('fx'); expect(readPanel('?panel=bogus')).toBe(''); expect(readPanel('')).toBe('')
    expect(withPanel('?measure=inflation', 'fx')).toBe('?measure=inflation&panel=fx')
    expect(withPanel('?panel=fx&scn=a', '')).toBe('?scn=a')
  })
})
