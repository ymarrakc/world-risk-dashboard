// Replays: scenarios through the real decoder, caption / pill / URL, one mode at a time, gaps as gaps, lazy loading.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeScenario, encodeScenario, EMPTY, PRESETS } from './disruption'
import { activeMode, captionFor, clearsFor, pillFor, type CaptionInput } from './mode'
import {
  figureText, gasRows, loadReplays, modelVsObserved, readReplay, replayCaption, replayDates, replayLink, replayScenario, resetReplaysCache,
  scenarioMatches, shipRows, withReplay, type GasObserved, type ReplaysFile, type ShipObserved,
} from './replays'

const doc = JSON.parse(readFileSync(join(__dirname, '../public/data/replays/replays.json'), 'utf8')) as ReplaysFile
const chokeIds = new Set((JSON.parse(readFileSync(join(__dirname, '../public/data/chokepoints.json'), 'utf8')) as { chokepoints: { id: string }[] }).chokepoints.map((c) => c.id))
const byId = Object.fromEntries(doc.replays.map((r) => [r.id, r]))
const base: CaptionInput = { networksOn: false, scenarioActive: false, commodityId: '', blocId: '', measureId: 'overall', measureLabel: 'Overall risk score', measureKind: 'score', measureRamp: 'risk', countries: 176 }

describe('replay scenarios use the existing decoder', () => {
  it('every scenario string decodes with nothing dropped, into known chokepoints; the gas replay has none', () => {
    for (const r of doc.replays) {
      if (!r.scenario) { expect(replayScenario(r)).toEqual(EMPTY); continue }
      const sc = decodeScenario(r.scenario)
      expect(encodeScenario(sc), r.id).toBe(r.scenario) // lossless: every token decoded
      for (const id of Object.keys(sc.cp)) expect(chokeIds.has(id), id).toBe(true)
    }
  })
  it('Red Sea and Panama are the existing presets', () => {
    expect(byId.red_sea.scenario).toBe(encodeScenario(PRESETS.find((p) => p.id === 'red_sea')!.scenario))
    expect(byId.panama_drought.scenario).toBe(encodeScenario(PRESETS.find((p) => p.id === 'panama')!.scenario))
    expect(byId.ever_given.scenario).toBe('cp.suez.100'); expect(byId.gas_2022.scenario).toBeNull()
  })
  it('a manual change of the scenario no longer matches the replay', () => {
    expect(scenarioMatches(byId.ever_given, decodeScenario('cp.suez.100'))).toBe(true)
    expect(scenarioMatches(byId.ever_given, decodeScenario('cp.suez.50'))).toBe(false)
    expect(scenarioMatches(byId.gas_2022, EMPTY)).toBe(true)
  })
})

describe('caption, pill and URL', () => {
  it('opening each replay: caption and pill', () => {
    for (const r of doc.replays) {
      const estimated = !!r.scenario && r.id !== 'panama_drought'
      const c = { ...base, scenarioActive: !!r.scenario, replayActive: true, replayTitle: r.title, replayCaption: replayCaption(r, estimated) }
      expect(activeMode(c)).toBe('scenario')
      expect(pillFor(c)).toBe(`Replay: ${r.title}`)
      const cap = captionFor(c)
      if (!r.scenario) expect(cap).toBe(`Replay: ${r.title}. Observed data only, no model estimate.`)
      else if (!estimated) expect(cap).toContain('No country estimate')
      else expect(cap).toBe(`Replay: ${r.title} (${replayDates(r)}). Map = model estimate.`)
    }
  })
  it('opening writes ?replay= and the scenario; closing restores the previous scenario; other parameters stay', () => {
    const before = '?measure=inflation&scn=cp.hormuz.100'
    const open = withReplay(before, 'ever_given', replayScenario(byId.ever_given))
    expect(open).toBe('?measure=inflation&scn=cp.suez.100&replay=ever_given')
    expect(readReplay(open)).toBe('ever_given')
    const closed = withReplay(open, '', decodeScenario('cp.hormuz.100'))
    expect(closed).toBe('?measure=inflation&scn=cp.hormuz.100')
    expect(withReplay('?replay=gas_2022&scn=cp.suez.100', 'gas_2022', null)).toBe('?replay=gas_2022') // no model scenario
    expect(withReplay('?replay=gas_2022', '', null)).toBe('')
    expect(readReplay('?replay=../../x')).toBe('')
  })
  it('Copy link is a clean ?replay= link', () => {
    expect(replayLink('https://ymarrakc.github.io', '/world-risk-dashboard/', 'red_sea')).toBe('https://ymarrakc.github.io/world-risk-dashboard/?replay=red_sea')
  })
  it('App: opening pushes a history entry, closing restores, Back/Forward read the address, a link applies once loaded', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toMatch(/const openReplay = useCallback[\s\S]{0,700}pushUrl\(`\$\{window\.location\.pathname\}\$\{withReplay\(window\.location\.search, id, sc\)\}/)
    expect(app).toMatch(/const closeReplay = useCallback[\s\S]{0,400}setScenarioRaw\(prev\)[\s\S]{0,200}pushUrl\(/) // live demo: history writes go through the nav.ts gate
    expect(app).toMatch(/addEventListener\('popstate', on\)[\s\S]{0,10}/)
    expect(app).toMatch(/const id = readReplay\(window\.location\.search\)[\s\S]{0,200}setScenarioRaw\(decodeScenario/)
    expect(app).toContain("lazy(() => import('./components/ReplaysCard'))")
  })
})

describe('one coloring mode at a time', () => {
  it('a replay is the scenario mode, so a commodity, an alliance or a Color by choice clears it, and it clears them', () => {
    expect(clearsFor('commodity').scenario).toBe(true); expect(clearsFor('alliance').scenario).toBe(true); expect(clearsFor('measure').scenario).toBe(true)
    expect(clearsFor('scenario')).toEqual({ scenario: false, commodity: true, alliance: true, measure: true })
    expect(activeMode({ ...base, replayActive: true, commodityId: 'wheat' })).toBe('scenario')
  })
  it('App: clearing the scenario mode ends the replay; opening one calls exclusive(scenario); the pill × ends it', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toMatch(/clearScenarioRef\.current = \(\) => \{[^\n]*if \(replayId\) endReplay\(\)/)
    expect(app).toMatch(/const openReplay = useCallback[\s\S]{0,400}exclusive\('scenario'\)/)
    expect(app).toMatch(/m === 'scenario'\) \{ setScenario\([^\n]*if \(replayId\) endReplay\(\)/)
  })
})

describe('chart data: gaps stay gaps', () => {
  it('a missing day is null in the chart rows (never zero, never joined)', () => {
    const o = { dates: ['2021-03-01', '2021-03-02', '2021-03-03'], series: { suez: { n_total: [50, null, 40] }, cape_of_good_hope: { n_total: [30, 31, null] } } } as unknown as ShipObserved
    expect(shipRows(o)).toEqual([{ date: '2021-03-01', suez: 50, cape_of_good_hope: 30 }, { date: '2021-03-02', suez: null, cape_of_good_hope: 31 }, { date: '2021-03-03', suez: 40, cape_of_good_hope: null }])
    const card = readFileSync(join(__dirname, 'components/ReplaysCard.tsx'), 'utf8')
    expect(card).toContain('connectNulls={false}')
    expect(card).not.toMatch(/connectNulls(?!=\{false\})/)
  })
  it('gas: a missing month is empty, and "other partners" is extra-EU minus Russia minus Ukraine and Belarus', () => {
    const o = { eu27: [{ month: '2021-01', russia: 10, ukraine_belarus: 5, extra_eu: 40 }, { month: '2021-02', russia: null, ukraine_belarus: 5, extra_eu: 40 }] } as unknown as GasObserved
    expect(gasRows(o)).toEqual([{ month: '2021-01', russia: 10, ukraine_belarus: 5, other: 25 }, { month: '2021-02', russia: null, ukraine_belarus: 5, other: null }])
  })
  it('every real series row lines up with the dates', () => {
    for (const r of doc.replays) if (r.observed_data.kind === 'portwatch') {
      const rows = shipRows(r.observed_data)
      expect(rows.length).toBe(r.observed_data.dates.length)
    }
  })
})

describe('words', () => {
  it('figures carry their period and source; model vs observed has no judgement', () => {
    const r = byId.ever_given
    const f = (r.figures as Record<string, Parameters<typeof figureText>[1]>).suez
    expect(figureText('Suez Canal', f)).toMatch(/^Suez Canal transits −70% vs\. the 90 days before \(23 Mar 2021 – 29 Mar 2021; source: IMF PortWatch\)$/)
    expect(modelVsObserved(r)).toBe('The model assumes the Suez Canal fully closed. Observed Suez Canal traffic fell 70% over the event, compared with the 90 days before.')
    expect(modelVsObserved(byId.red_sea)).toContain('over the latest 90 days')
    expect(modelVsObserved(byId.gas_2022)).toMatch(/^No model estimate for this replay; observed data only\./)
    for (const x of doc.replays) expect(modelVsObserved(x)).not.toMatch(/\b(right|wrong|accurate|validat|correct)\w*/i)
  })
  it('dates read as written in the sources', () => {
    expect(replayDates(byId.red_sea)).toBe('from 16 Dec 2023, ongoing')
    expect(replayDates(byId.panama_drought)).toBe('3 Nov 2023 – 5 Aug 2024')
  })
})

describe('lazy loading', () => {
  it('fetches once, only when asked; a failure is not cached', async () => {
    resetReplaysCache()
    let n = 0
    const ok = (async (u: string) => { n++; expect(u).toBe('b/data/replays/replays.json'); return { ok: true, json: async () => ({}) } }) as unknown as typeof fetch
    await loadReplays('b/', ok); await loadReplays('b/', ok); expect(n).toBe(1)
    resetReplaysCache()
    await expect(loadReplays('b/', (async () => ({ ok: false, status: 404 })) as unknown as typeof fetch)).rejects.toThrow('HTTP 404')
    resetReplaysCache()
  })
})
