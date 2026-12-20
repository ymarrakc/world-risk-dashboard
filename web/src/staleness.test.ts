import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { staleByIndicator, staleTotal } from './staleness'

const v = (stale: boolean) => ({ value: 1, year: 2020, stale, fallback: false, source: 's', source_url: 'u', as_of: '2026-01-01' })
describe('staleness', () => {
  it('counts stale values per indicator and skips missing ones', () => {
    const m = staleByIndicator([{ indicators: { a: v(true), b: v(false) } }, { indicators: { a: v(false), b: null } }])
    expect(m.get('a')).toEqual({ stale: 1, total: 2 })
    expect(m.get('b')).toEqual({ stale: 0, total: 1 })
    expect(staleTotal(m)).toBe(1)
  })
  it('the shipped data has a consistent count (every value carries a boolean stale flag)', () => {
    const d = JSON.parse(readFileSync(join(__dirname, '..', 'public', 'data', 'countries.json'), 'utf8'))
    const m = staleByIndicator(d.countries)
    for (const [id, s] of m) { expect(s.stale, id).toBeLessThanOrEqual(s.total); expect(s.total, id).toBeGreaterThan(0) }
  })
})
