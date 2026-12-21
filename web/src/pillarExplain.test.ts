// A3: the one-line pillar explanation uses the real numbers (pillars_raw and pillars) and adds no math.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pillarExplain } from './pillarExplain'
import type { Country, Meta } from './types'

const countries = (JSON.parse(readFileSync(join(__dirname, '../public/data/countries.json'), 'utf8')) as { countries: Country[] }).countries
const meta = JSON.parse(readFileSync(join(__dirname, '../public/data/meta.json'), 'utf8')) as Meta
const by = Object.fromEntries(countries.map((c) => [c.iso3, c]))

describe('pillar explanation line', () => {
  it('Tunisia economic: average 67.5 of 5 indicators, higher than 89% of countries', () => {
    expect(pillarExplain(by.TUN, 'economic', meta)).toBe('Average of its 5 indicator scores: 67.5. That average is higher than 89% of countries with this pillar, so the pillar score is 89.')
  })
  it('the numbers match pillars_raw and pillars for three countries, every pillar', () => {
    for (const iso of ['TUN', 'USA', 'JPN']) for (const p of meta.pillars) {
      const c = by[iso], line = pillarExplain(c, p, meta)!
      expect(line, `${iso} ${p}`).toContain(`: ${c.pillars_raw![p]!.toFixed(1)}. `)
      expect(line).toContain(`so the pillar score is ${Math.round(c.pillars[p]!)}.`)
      if (p !== 'geopolitical') { // the raw value really is the average of the indicator scores counted in the line
        const sc = meta.scored_indicators.filter((i) => i.pillar === p && c.indicators[i.id]?.score != null).map((i) => c.indicators[i.id]!.score!)
        expect(sc.reduce((a, v) => a + v, 0) / sc.length).toBeCloseTo(c.pillars_raw![p]!, 6)
        expect(line).toContain(`Average of its ${sc.length} indicator score`)
      } else expect(line).toMatch(/^Average of its security \(\d+\.\d\) and dependency \(\d+\.\d\) sub-scores/)
    }
  })
  it('no line without a pillar score (missing stays missing)', () => {
    expect(pillarExplain(by.PRK, 'economic', meta)).toBeNull()
  })
})
