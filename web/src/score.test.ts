// The browser recomputes overall scores and ranks when the weight sliders move.
// These tests pin that the browser formula reproduces the pipeline's numbers exactly.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeWeights, overallScore, scoreAll } from './score'
import { soloWeights } from './components/WeightSliders'
import type { Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')) as Meta
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries

describe('parity with the Python pipeline', () => {
  const scored = scoreAll(countries, meta.default_weights)

  it('reproduces every overall score at default weights', () => {
    for (const c of countries) {
      const s = scored.get(c.iso3)!
      // thin-data countries: no official score; the provisional score matches the pipeline's (pipeline/transform/provisional.py)
      if (c.overall === null) { if (c.provisional?.score != null) { expect(s.thin).toBe(true); expect(s.overall!).toBeCloseTo(c.provisional.score, 3); expect(s.rank).toBeNull() } else expect(s.overall).toBeNull() }
      else { expect(s.overall).toBeCloseTo(c.overall, 9); expect(s.thin).toBeFalsy() }
    }
  })

  it('reproduces every rank at default weights', () => {
    for (const c of countries) expect(scored.get(c.iso3)!.rank).toBe(c.rank)
  })
})

describe('weights', () => {
  const W = (e: number, f: number, g: number, x: number) => ({ economic: e, fiscal: f, governance: g, geopolitical: x })

  it('normalizes to sum 1 and rejects all-zero', () => {
    const w = normalizeWeights(W(2, 1, 1, 0))
    expect(w.economic + w.fiscal + w.governance + w.geopolitical).toBeCloseTo(1, 12)
    expect(w.economic).toBeCloseTo(0.5, 12)
    expect(() => normalizeWeights(W(0, 0, 0, 0))).toThrow()
  })

  it('default weights are equal 25/25/25/25', () => {
    expect(meta.pillars).toEqual(['economic', 'fiscal', 'governance', 'geopolitical'])
    for (const p of meta.pillars) expect(meta.default_weights[p]).toBeCloseTo(0.25, 12)
  })

  it('skips missing pillars instead of treating them as zero risk', () => {
    expect(overallScore({ economic: 80, fiscal: 40, governance: null, geopolitical: null }, meta.default_weights)).toBeCloseTo(60, 12)
  })

  it('Solo: a single pillar at 100% ranks countries exactly by that pillar percentile', () => {
    for (const p of meta.pillars) {
      const solo = scoreAll(countries, soloWeights(p))
      for (const c of countries.filter((x) => !x.insufficient && x.pillars[p] !== null)) {
        expect(solo.get(c.iso3)!.overall).toBeCloseTo(c.pillars[p]!, 9)
      }
      const ranked = countries.filter((c) => !c.insufficient && c.pillars[p] !== null)
      const least = ranked.reduce((a, b) => (b.pillars[p]! < a.pillars[p]! ? b : a))
      expect(solo.get(least.iso3)!.rank).toBe(1) // rank 1 = least risky
    }
  })

  it('insufficient-data countries (< 3 of 4 pillars or < 80% coverage) are never ranked', () => {
    const s = scoreAll(countries, W(0.3, 0.2, 0.2, 0.3))
    for (const c of countries.filter((x) => x.insufficient)) {
      expect(s.get(c.iso3)!.rank).toBeNull()
      const pillars = Object.values(c.pillars).filter((v) => v !== null).length
      expect(pillars < 3 || c.coverage < 0.8).toBe(true)
    }
    for (const c of countries.filter((x) => !x.insufficient)) expect(c.coverage).toBeGreaterThanOrEqual(0.8)
  })
})

describe('Stage 2 in the browser', () => {
  it('HDI and GDP growth volatility are in the Color by menu and the Economic pillar; external debt is optional fiscal', async () => {
    const { buildMeasures } = await import('./measures')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const meta = JSON.parse(readFileSync(join(__dirname, '..', 'public', 'data', 'meta.json'), 'utf8'))
    const ids = buildMeasures(meta).map((m) => m.id)
    expect(ids).toEqual(expect.arrayContaining(['hdi', 'gdp_volatility']))
    const eco = meta.scored_indicators.filter((d: { pillar: string }) => d.pillar === 'economic').map((d: { id: string }) => d.id)
    expect(eco).toEqual(expect.arrayContaining(['hdi', 'gdp_volatility']))
    const opt = meta.scored_indicators.filter((d: { optional?: boolean }) => d.optional).map((d: { id: string }) => d.id).sort()
    expect(opt).toEqual(['debt_service_exports', 'external_debt_gni', 'short_term_debt_reserves'])
  })
})
