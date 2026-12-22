// Fix 1: a country without a chokepoint estimate is "not estimated" everywhere, never 0%, "none" or ranked.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import DisruptionCard, { DisruptionLegend, EXPOSURE_NOT_EST, EXPOSURE_RAMP, EXPOSURE_ZERO, exposureColor } from './components/DisruptionCard'
import { chokepointShock, runCascade, runLinear, toDense, type WFile } from './contagion'
import { NOT_SCORED } from './colors'
import { deltaE } from './cvd'
import { contagionBias, COVERAGE_FAILED, CSV_HEADER, exposureCsvRows, exposureText, leftOutNote, rankEstimated, scenarioExposure, unestimated, type CoverageFile } from './coverage'
import { EMPTY, exposureOf, PRESETS, type ExposureFile, type Scenario } from './disruption'

const D = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(D, f), 'utf8')) as T
const file = load<ExposureFile>('disruption/exposure.json'), cov = load<CoverageFile>('disruption/coverage.json')
const x = (iso: string, cp: Record<string, number>) => scenarioExposure(file, cov, cp, iso)
const RED = { suez: 1, bab_el_mandeb: 1 }, HORMUZ = { hormuz: 1 }
const card = (scenario: Scenario) => renderToStaticMarkup(h(DisruptionCard, { embedded: true, scenario, setScenario: () => {}, chokepoints: [], exposure: file, coverage: cov,
  routes: null, netImpact: null, nameOf: (i: string) => `<${i}>`, countries: [], onSelect: () => {} }))

describe('status per country and scenario', () => {
  it('Suez: DEU, FRA, ESP, EGY and SAU are not estimated; Hormuz: SAU, IRN, OMN and ARE', () => {
    for (const i of ['DEU', 'FRA', 'ESP', 'EGY', 'SAU']) expect(x(i, { suez: 1 }).status, i).toBe('not_estimated')
    expect(unestimated(file, cov, HORMUZ).map((r) => r.iso3).sort()).toEqual(['ARE', 'IRN', 'OMN', 'SAU'])
    expect(x('SAU', HORMUZ).reason).toMatch(/^has coasts on both sides of the Strait of Hormuz/)
  })
  it('the UAE is not estimated for Hormuz (Fujairah is outside the strait) but still counts in its partners\' numbers', () => {
    expect(exposureText(x('ARE', HORMUZ))).toBe('Not estimated: has coasts on both sides of the Strait of Hormuz (the Gulf, and Fujairah on the Gulf of Oman)')
    const rows = cov.chokepoints.hormuz.not_estimated
    expect(rows.filter((r) => r.in_route_group).map((r) => r.iso3)).toEqual(['ARE'])
    expect(contagionBias(rows.find((r) => r.iso3 === 'ARE')!)).toContain('overstated'); expect(contagionBias(rows.find((r) => r.iso3 === 'SAU')!)).toContain('understated')
    // the same figure as before the change: India's trade with the UAE is still in it
    expect(+(x('IND', HORMUZ).result!.share * 100).toFixed(2)).toBe(13.36)
  })
  it('the Gulf states keep their Hormuz shares', () => {
    const want = { QAT: 91.5, IRQ: 88.7, BHR: 88.3, KWT: 86.2 }
    for (const [i, v] of Object.entries(want)) { const r = x(i, HORMUZ); expect(r.status).toBe('estimated'); expect(+(r.result!.share * 100).toFixed(1), i).toBe(v) }
    expect(rankEstimated(file, cov, HORMUZ).slice(0, 4).map((r) => r.iso3)).toEqual(Object.keys(want))
  })
  it('every estimated country keeps exactly the number exposureOf gives', () => {
    for (const p of PRESETS) for (const i of Object.keys(file.countries)) { const r = x(i, p.scenario.cp); if (r.status === 'estimated') expect(r.result).toEqual(exposureOf(file.countries[i], p.scenario.cp, i)) }
  })
  it('no trade data is its own status', () => { for (const i of ['MCO', 'LIE']) expect(x(i, { suez: 1 }).status).toBe('no_data') })
  it('mixed scenario (Hormuz and Suez): Germany is not estimated, with the Hormuz part as "at least"', () => {
    const g = x('DEU', { hormuz: 1, suez: 1 }), part = (exposureOf(file.countries.DEU, HORMUZ).share * 100).toFixed(1)
    expect(g.status).toBe('not_estimated'); expect(g.result).toBeNull()
    expect(exposureText(g)).toContain(`at least ${part}% through the Strait of Hormuz`)
    expect(Number(part)).toBeGreaterThan(0)
  })
  it('a chokepoint without any estimate (Panama) is left out of a mixed scenario, and a line says so', () => {
    for (const cp of [HORMUZ, { suez: 1 }, { hormuz: 0.5, suez: 1 }] as Record<string, number>[]) {
      const mix = { ...cp, panama: 0.5 }
      for (const i of Object.keys(file.countries)) expect(x(i, mix), i).toEqual(x(i, cp)) // same status, number, reason and "at least" part
      expect(rankEstimated(file, cov, mix)).toEqual(rankEstimated(file, cov, cp))
      expect(rankEstimated(file, cov, mix).length).toBeGreaterThan(50)
      expect(leftOutNote(file, cov, mix)).toBe('Panama is not estimated. These figures leave it out.')
      expect(leftOutNote(file, cov, cp)).toBe('')
      expect(card({ ...EMPTY, cp: mix })).toContain('Panama is not estimated. These figures leave it out.')
      expect(card({ ...EMPTY, cp })).not.toContain('leave it out')
    }
    expect(leftOutNote(file, cov, { hormuz: 1, panama: 1, taiwan_strait: 1 })).toBe('Panama and the Taiwan Strait are not estimated. These figures leave them out.')
  })
  it('Panama alone stays not estimated for every country', () => {
    for (const i of Object.keys(file.countries)) expect(x(i, { panama: 1 }).status, i).toBe('not_estimated')
    expect(exposureText(x('USA', { panama: 1 }))).toBe('Not estimated: the Panama Canal has no estimate for any country')
    expect(rankEstimated(file, cov, { panama: 1 })).toEqual([]); expect(leftOutNote(file, cov, { panama: 1 })).toBe('')
    expect(card({ ...EMPTY, cp: { panama: 1 } })).not.toContain('dis-table')
  })
})

describe('no not-estimated country renders as 0% or none', () => {
  const scenarios: Record<string, number>[] = [{ suez: 1 }, RED, HORMUZ, { hormuz: 1, suez: 1 }, { malacca: 0.25 }, { bosporus: 1 }, { danish_straits: 1 }, { gibraltar: 0.5 }, { hormuz: 1, panama: 0.5 }]
  it('tooltip, table and CSV', () => {
    for (const cp of scenarios) {
      const miss = unestimated(file, cov, cp), ids = new Set(miss.map((r) => r.iso3))
      expect(miss.length).toBeGreaterThan(0)
      for (const r of miss) {
        const t = exposureText(r)
        expect(t).toMatch(/^Not estimated: \S/); expect(t).not.toMatch(/(?<![\d.])0(\.0)?%|\bnone\b|no trade assigned/)
      }
      const rows = exposureCsvRows(file, cov, cp, (i) => i)
      for (const r of rows) { expect(r).toHaveLength(CSV_HEADER.length); if (ids.has(r[1] as string)) { expect(r[3]).toBeNull(); expect(r[4]).toBeNull(); expect(r.at(-1)).toBe('not_estimated') } else expect(r.at(-1)).toBe('estimated') }
      expect(rows.filter((r) => r.at(-1) === 'not_estimated')).toHaveLength(miss.length)
      const html = card({ ...EMPTY, cp }), table = html.match(/<table.*?<\/table>/s)?.[0] ?? '', list = html.split('class="dis-ne"')[1]
      expect(html).toContain(`Not estimated (${miss.length})`)
      for (const i of ids) { expect(table).not.toContain(`&lt;${i}&gt;`); expect(list).toContain(`&lt;${i}&gt;`) }
      expect(list.split('</details>')[0]).not.toMatch(/[ (]0(\.0)?%|\bnone\b/)
    }
  })
  it('the legend has its own "not estimated" key, and its grey differs from none, no data and every exposure step', () => {
    const html = renderToStaticMarkup(h(DisruptionLegend, { mode: 'maritime', onBack: () => {}, none: NOT_SCORED }))
    for (const t of ['none', 'no data', 'not estimated']) expect(html).toContain(`>${t}<`)
    expect(renderToStaticMarkup(h(DisruptionLegend, { mode: 'network', onBack: () => {}, none: NOT_SCORED }))).not.toContain('not estimated<')
    for (const c of EXPOSURE_RAMP) expect(deltaE(EXPOSURE_NOT_EST, c), c).toBeGreaterThan(8)
    // under color-blind vision a mid grey is close to one middle step of the ramp: the hatch is the second cue there
    for (const c of [EXPOSURE_ZERO, NOT_SCORED]) for (const v of ['normal', 'protan', 'deutan', 'tritan'] as const) expect(deltaE(EXPOSURE_NOT_EST, c, v), `${c} ${v}`).toBeGreaterThan(8)
    expect(exposureColor(undefined, NOT_SCORED)).toBe(NOT_SCORED)
  })
})

// reference hashes computed with contagion.ts and disruption.ts as they are on main (308ef32)
describe('contagion numbers are the same as before the coverage file', () => {
  const W = load<WFile>('contagion/W_trade_import.json')
  const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)
  it.each([['suez', 1, '5b4db82ef564a172', '557e31672b5ad8bb'], ['hormuz', 0.5, '346eaf58c98e61ec', '19457c3dddaeccae'], ['malacca', 1, '32b2c266206e1fc3', 'a6d550bba46b4053']] as const)('%s at %d', (id, r, linear, cascade) => {
    const s = chokepointShock(W.nodes, file, { [id]: r }), m = toDense(W)
    expect({ linear: sha(runLinear(m, s, 0.5).impact), cascade: sha(runCascade(m, s).impact) }).toEqual({ linear, cascade })
  })
})

describe('review findings: the opened, hovered and failed states', () => {
  const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
  it('an opened country keeps the scenario color: no risk- or density-colored regions during a scenario', () => {
    expect(app).toMatch(/focusData\.regions\.features\.length > 1 && colorMode === 'risk' && !commodityId && !disruptShares/)
  })
  it('a hovered or selected not-estimated country stays flat, below its hatch', () => {
    expect(app).toMatch(/if \(relationsOn \|\| disruptShares\?\.get\(iso3\) === 'not_estimated'\) return iso3 === hovered \? 0\.015 : 0\.012/)
    expect(readFileSync(join(__dirname, 'components', 'GlobeView.tsx'), 'utf8')).toContain('STRIPE_ALT = 0.02')
  })
  it('without coverage.json the table says why and shows no share', () => {
    const html = renderToStaticMarkup(h(DisruptionCard, { embedded: true, scenario: { ...EMPTY, cp: RED }, setScenario: () => {}, chokepoints: [], exposure: file, coverage: null, coverageFailed: true,
      routes: null, netImpact: null, nameOf: (i: string) => i, countries: [], onSelect: () => {} }))
    expect(html).toContain(COVERAGE_FAILED)
    expect(html).not.toContain('dis-table')
    expect(html).not.toContain('Loading')
  })
  it('contagion round 0 does not color a partial direct hit like an estimate', () => {
    expect(readFileSync(join(__dirname, 'components', 'ContagionPanel.tsx'), 'utf8')).toContain('if (x[i] > 0 && !(round <= 0 && unknown[c])) impact[c] = x[i]')
  })
})
