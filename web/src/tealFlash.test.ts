// B5: opening a country never flashes the teal Relations colors. The default risk view only uses risk-ramp colors,
// and the zoom rule that switches to the Relations view is ignored while the app's own camera flight runs.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { colorFor, CONTEXT_RAMP, INSUFFICIENT, NO_DATA, NOT_SCORED, rampOf, RISK_RAMP } from './colors'
import { binsFor, buildMeasures, colorValueOf } from './measures'
import { altitudeMode } from './mode'
import { scoreAll } from './score'
import { TRADE_RAMP } from './trade'
import type { Country, Meta } from './types'

const countries = (JSON.parse(readFileSync(join(__dirname, '../public/data/countries.json'), 'utf8')) as { countries: Country[] }).countries
const meta = JSON.parse(readFileSync(join(__dirname, '../public/data/meta.json'), 'utf8')) as Meta
const scored = scoreAll(countries, meta.default_weights)
const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')

describe('no teal flash (B5)', () => {
  it('the default risk view fill never returns a teal (trade) or context-ramp color', () => {
    const overall = buildMeasures(meta).find((m) => m.id === 'overall')!
    const bins = binsFor(overall, countries, scored)
    const ramp = rampOf(overall.ramp)
    expect(ramp).toEqual(RISK_RAMP)
    const allowed = new Set([...RISK_RAMP, INSUFFICIENT, NO_DATA, NOT_SCORED])
    const forbidden = new Set([...TRADE_RAMP, ...CONTEXT_RAMP])
    for (const c of countries) {
      const fill = colorFor(colorValueOf(overall, c, scored), bins, ramp)
      expect(forbidden.has(fill)).toBe(false)
      expect(allowed.has(fill)).toBe(true)
    }
  })
  it('zoom rule: far out = relations, close in = risk, in between = no change', () => {
    expect(altitudeMode(2.4)).toBe('relations')
    expect(altitudeMode(0.9)).toBe('risk')
    expect(altitudeMode(1.4)).toBeNull()
  })
  it('the zoom rule is skipped during a flight and applied once when it ends', () => {
    const onAlt = app.slice(app.indexOf('const onAltitude'), app.indexOf('const pickMode'))
    expect(onAlt).toMatch(/flyingRef\.current\) return/)
    const flyEnd = app.slice(app.indexOf('const onFlyEnd'))
    expect(flyEnd.slice(0, 900)).toMatch(/flyingRef\.current = false[\s\S]*altitudeMode\(lastPov\.current\.altitude\)/)
  })
})
