// The browser recomputes overall scores and ranks when the weight sliders move.
// These tests pin that the browser formula reproduces the pipeline's numbers exactly.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeWeights, overallScore, scoreAll } from './score'
import type { Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const meta = JSON.parse(readFileSync(join(DATA, 'meta.json'), 'utf8')) as Meta
const countries = (JSON.parse(readFileSync(join(DATA, 'countries.json'), 'utf8')) as { countries: Country[] }).countries

describe('parity with the Python pipeline', () => {
  const scored = scoreAll(countries, meta.default_weights)

  it('reproduces every overall score at default weights', () => {
    for (const c of countries) {
      const s = scored.get(c.iso3)!
      if (c.overall === null) expect(s.overall).toBeNull()
      else expect(s.overall).toBeCloseTo(c.overall, 9)
    }
  })

  it('reproduces every rank at default weights', () => {
    for (const c of countries) expect(scored.get(c.iso3)!.rank).toBe(c.rank)
  })
})

describe('weights', () => {
  it('normalizes to sum 1 and rejects all-zero', () => {
    const w = normalizeWeights({ economic: 2, governance: 1, conflict: 1 })
    expect(w.economic + w.governance + w.conflict).toBeCloseTo(1, 12)
    expect(w.economic).toBeCloseTo(0.5, 12)
    expect(() => normalizeWeights({ economic: 0, governance: 0, conflict: 0 })).toThrow()
  })

  it('skips missing pillars instead of treating them as zero risk', () => {
    expect(overallScore({ economic: 80, governance: null, conflict: null }, meta.default_weights)).toBeCloseTo(80, 12)
  })

  it('moving the governance slider up promotes governance-risky countries', () => {
    const econHeavy = scoreAll(countries, { economic: 1, governance: 0, conflict: 0 })
    const govHeavy = scoreAll(countries, { economic: 0, governance: 1, conflict: 0 })
    // the country with the highest governance pillar must be rank 1 under governance-only weights
    const ranked = countries.filter((c) => !c.insufficient && c.pillars.governance !== null)
    const topGov = ranked.reduce((a, b) => (b.pillars.governance! > a.pillars.governance! ? b : a))
    expect(govHeavy.get(topGov.iso3)!.rank).toBe(1)
    const topEcon = ranked.reduce((a, b) => (b.pillars.economic! > a.pillars.economic! ? b : a))
    expect(econHeavy.get(topEcon.iso3)!.rank).toBe(1)
  })

  it('insufficient-data countries are never ranked', () => {
    const s = scoreAll(countries, { economic: 0.3, governance: 0.3, conflict: 0.4 })
    for (const c of countries.filter((x) => x.insufficient)) expect(s.get(c.iso3)!.rank).toBeNull()
  })
})
