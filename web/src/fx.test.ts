// Currencies panel: sorting, base toggle, up/down signs, "not available", stale badges, lazy load, never part of the score.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTEXT_RAMP } from './colors'
import {
  changeText, coferBars, coferStale, ecbRowFor, fxStale, loadFx, rateInBase, rateStale, rateText, reerLine, reerStale, resetFxCache, rowsForBase,
  sortRows, sparkPoints, GAIN_COLOR, LOSS_COLOR, type FxFile, type FxRow,
} from './fx'

const ch = (d1: number | null, m1: number | null, ytd: number | null, y1: number | null) => ({ d1, m1, ytd, y1 })
const row = (code: string, usd: number, y1: number | null, extra: Partial<FxRow> = {}): FxRow => ({
  code, name: `${code} name`, countries: [], main: null, rate_usd: usd, rate_eur: usd * 1.25, changes_usd: ch(0.1, 1, 2, y1), changes_eur: ch(0.2, 2, 3, y1 == null ? null : -y1),
  na_usd: y1 == null ? { y1: 'no ECB rate on or before 2025-12-18' } : {}, na_eur: {}, spark_dates: [], spark_usd: [1, 2, 3], spark_eur: [3, 2, 1],
  as_of: '2026-12-18', source: 'ECB', stale: false, ...extra,
})
const doc = (rows: FxRow[]): FxFile => ({
  as_of: '2026-12-18', fetched_at: '2026-12-20T00:00:00Z', provider: 'ECB', source: 's', source_url: 'u', terms_url: 't', note: '', eur_usd: 1.25, stale: false, currencies: rows,
  bis_reer: { economies: { USA: { economy: 'United States', ref_area: 'US', value: 110, month: '2026-11', change_1y_pct: 10, base_month: '2025-11', na_reason: null },
    JPN: { economy: 'Japan', ref_area: 'JP', value: 70, month: '2026-11', change_1y_pct: null, base_month: '2025-11', na_reason: 'no BIS value for 2025-11' } },
    unmapped: { XM: 'Euro area' }, source: 's', source_url: 'u', terms_url: 't', as_of: '2026-11', stale: false, meaning: 'm' },
  cofer: { quarter: '2026-Q3', shares: { USD: 56, EUR: 20, JPY: 5, GBP: 5, CNY: 2, AUD: 2, CAD: 2, CHF: 1, OTHER: 7 }, unallocated: { quarter: '2026-Q3', value: 0 }, source: 's', source_url: 'u', as_of: '2026-Q3', stale: false, meaning: 'm' },
})

describe('sorting', () => {
  const rows = [row('JPY', 160, -3.5), row('EUR', 0.8, 1.2), row('GBP', 0.7, null), row('CHF', 0.9, 4.1)]
  it('sorts by code, and by a change in either direction with missing values always last', () => {
    expect(sortRows(rows, 'code', 'asc', 'USD', 1.25).map((r) => r.code)).toEqual(['CHF', 'EUR', 'GBP', 'JPY'])
    expect(sortRows(rows, 'y1', 'desc', 'USD', 1.25).map((r) => r.code)).toEqual(['CHF', 'EUR', 'JPY', 'GBP'])
    expect(sortRows(rows, 'y1', 'asc', 'USD', 1.25).map((r) => r.code)).toEqual(['JPY', 'EUR', 'CHF', 'GBP'])
  })
  it('sorts by rate in the chosen base and by the base-specific change', () => {
    expect(sortRows(rows, 'rate', 'desc', 'USD', 1.25)[0].code).toBe('JPY')
    expect(sortRows(rows, 'y1', 'desc', 'EUR', 1.25).map((r) => r.code)).toEqual(['JPY', 'EUR', 'CHF', 'GBP']) // EUR-base changes are the stored ones (signs flipped in the fixture)
  })
  it('does not mutate its input', () => { const c = [...rows]; sortRows(rows, 'rate', 'asc', 'USD', 1.25); expect(rows).toEqual(c) })
})

describe('base toggle', () => {
  it('EUR quote = USD quote x EUR/USD (the same as the USD per-unit value divided by EUR/USD)', () => {
    const r = row('JPY', 160, 0)
    expect(rateInBase(r, 1.25, 'USD')).toBe(160)
    expect(rateInBase(r, 1.25, 'EUR')).toBe(200)                         // 160 yen per USD = 200 yen per EUR when 1 EUR = 1.25 USD
    expect(1 / rateInBase(r, 1.25, 'EUR')).toBeCloseTo((1 / 160) / 1.25) // per-unit value in EUR = per-unit value in USD divided by EUR/USD
  })
  it('the base currency has no row; the stored EUR quote agrees with the USD quote in the real file', () => {
    const d = doc([row('USD', 1, 0), row('EUR', 0.8, 1), row('JPY', 160, -3)])
    expect(rowsForBase(d, 'USD').map((r) => r.code)).toEqual(['EUR', 'JPY'])
    expect(rowsForBase(d, 'EUR').map((r) => r.code)).toEqual(['USD', 'JPY'])
    const real = JSON.parse(readFileSync(join(__dirname, '../public/data/fx/fx.json'), 'utf8')) as FxFile
    for (const r of real.currencies) expect(rateInBase(r, real.eur_usd, 'EUR')).toBeCloseTo(r.rate_eur, 3)
  })
})

describe('signs, colors and not available', () => {
  it('shows a triangle as well as the sign, so it works without color', () => {
    expect(changeText(1.234)).toMatchObject({ text: '+1.23%', tri: '▲', tone: 'gain' })
    expect(changeText(-0.5)).toMatchObject({ text: '−0.50%', tri: '▼', tone: 'loss' })
    expect(changeText(0.001)).toMatchObject({ text: '0.00%', tri: '•', tone: 'flat' })
  })
  it('null or NaN is "not available", with the reason when known', () => {
    expect(changeText(null)).toMatchObject({ text: 'not available', tone: 'na', tri: '' })
    expect(changeText(NaN).text).toBe('not available')
    expect(changeText(null, 'no ECB rate on or before 2025-12-18').label).toContain('no ECB rate on or before 2025-12-18')
  })
  it('gains and losses use the app neutral context ramp, not red or green', () => {
    expect(CONTEXT_RAMP).toContain(GAIN_COLOR); expect(CONTEXT_RAMP).toContain(LOSS_COLOR); expect(GAIN_COLOR).not.toBe(LOSS_COLOR)
  })
  it('formats rates and sparklines', () => {
    expect(rateText(161.5003)).toBe('161.50'); expect(rateText(0.83648)).toBe('0.83648'); expect(rateText(1.0704)).toBe('1.0704'); expect(rateText(NaN)).toBe('not available')
    expect(sparkPoints([1, 2, 3], 10, 10, 0).split(' ')).toEqual(['0.0,10.0', '5.0,5.0', '10.0,0.0'])
    expect(sparkPoints([5, 5], 10, 10, 0)).toBe('0.0,5.0 10.0,5.0'); expect(sparkPoints([1], 10, 10)).toBe('')
  })
})

describe('staleness badges', () => {
  const now = new Date('2026-12-20T12:00:00Z')
  it('rates > 7 days, REER > 3 months, COFER > 2 quarters', () => {
    expect(rateStale('2026-12-13', now)).toBe(false); expect(rateStale('2026-12-12', now)).toBe(true)
    expect(reerStale('2026-09', now)).toBe(false); expect(reerStale('2026-08', now)).toBe(true)
    expect(coferStale('2026-Q2', now)).toBe(false); expect(coferStale('2026-Q1', now)).toBe(true)
  })
  it('counts the stale datasets for the footer, and nothing before the file is loaded', () => {
    expect(fxStale(null, now)).toEqual({ stale: 0, total: 0, which: [] })
    const d = doc([row('JPY', 1, 1)]); d.as_of = '2026-11-01'; d.cofer.quarter = '2025-Q4'
    expect(fxStale(d, now)).toEqual({ stale: 2, total: 3, which: ['ECB rates', 'IMF COFER'] })
  })
})

describe('country panel and context cards', () => {
  const d = doc([row('JPY', 160, -3, { countries: ['JPN'] }), row('USD', 1, 0, { countries: ['USA', 'ECU'] }), row('EUR', 0.8, 1, { countries: ['DEU', 'FRA'] })])
  it('ECB line only where the currency is covered; dollar users have no rate to track', () => {
    expect(ecbRowFor(d, 'JPN')?.code).toBe('JPY'); expect(ecbRowFor(d, 'FRA')?.code).toBe('EUR')
    expect(ecbRowFor(d, 'USA')).toBeNull(); expect(ecbRowFor(d, 'ECU')).toBeNull(); expect(ecbRowFor(d, 'BRA')).toBeNull(); expect(ecbRowFor(null, 'JPN')).toBeNull()
  })
  it('REER line: value and month, null change as not available with the reason, uncovered country stated', () => {
    expect(reerLine(d, 'USA')).toEqual({ text: 'REER 1-year change: +10.00% (2026-11)', covered: true })
    expect(reerLine(d, 'JPN').text).toContain('not available: no BIS value for 2025-11')
    expect(reerLine(d, 'XXX')).toMatchObject({ covered: false })
  })
  it('COFER bar list: USD, EUR, JPY, GBP, CNY and the rest together; unallocated stays out of the shares', () => {
    const bars = coferBars(d)
    expect(bars.map((b) => b.label)).toEqual(['USD', 'EUR', 'JPY', 'GBP', 'CNY', 'Others'])
    expect(bars.at(-1)?.value).toBe(12)
    expect(bars.reduce((a, b) => a + b.value, 0)).toBeCloseTo(100)
  })
})

describe('lazy loading and the score', () => {
  it('fetches once, only when asked; a failure is not cached', async () => {
    resetFxCache()
    let n = 0
    const ok = (async (url: string) => { n++; expect(url).toBe('base/data/fx/fx.json'); return { ok: true, json: async () => ({ as_of: 'x' }) } }) as unknown as typeof fetch
    expect(n).toBe(0)
    await loadFx('base/', ok); await loadFx('base/', ok); expect(n).toBe(1)
    resetFxCache()
    const bad = (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch
    await expect(loadFx('base/', bad)).rejects.toThrow('HTTP 500')
    await loadFx('base/', ok); expect(n).toBe(2)
    resetFxCache()
  })
  it('the entry code never imports the currency card or data (lazy chunk), and fx never feeds the score', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("lazy(() => import('./components/CurrenciesCard'))")
    expect(app).not.toMatch(/import [^\n]*CurrenciesCard[^\n]*from/)
    for (const f of ['score.ts', 'data.ts', 'measures.ts']) expect(readFileSync(join(__dirname, f), 'utf8')).not.toMatch(/from '\.\/fx'/)
  })
})
