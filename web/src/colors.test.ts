import { describe, expect, it } from 'vitest'
import {
  binIndex, colorFor, CONFLICT_COLOR, CONTEXT_RAMP, GLOBE, linearBins, mix, NO_DATA, quantileBins, RAMP, rampOf, RISK_RAMP,
} from './colors'
import { contrast, deltaE, lightness, type Vision } from './cvd'

const VISIONS: Vision[] = ['normal', 'protan', 'deutan', 'tritan']

describe('color scales', () => {
  it('linear bins split 0–100 evenly and clamp the max into the last bin', () => {
    const b = linearBins(0, 100)
    expect(b.breaks).toHaveLength(RAMP.length - 1)
    expect(colorFor(0, b)).toBe(RAMP[0])
    expect(colorFor(100, b)).toBe(RAMP[RAMP.length - 1])
  })

  it('quantile bins give each color about the same number of countries, despite an outlier', () => {
    const values = [...Array.from({ length: 69 }, (_, i) => i), 100000]
    const b = quantileBins(values)
    const counts = new Array(RAMP.length).fill(0)
    values.forEach((v) => counts[binIndex(v, b)]++)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
  })

  it('missing values get the no-data color', () => {
    expect(colorFor(null, linearBins(0, 100))).toBe(NO_DATA)
    expect(colorFor(Number.NaN, linearBins(0, 100))).toBe(NO_DATA)
  })

  it('mix interpolates between colors', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})

describe('colorblind-safe, high-contrast ramps (Phase 2)', () => {
  const pairs = (r: string[]) => r.slice(1).map((c, i) => [r[i], c] as const)

  it('risk ramp runs yellow -> dark red with strictly falling lightness', () => {
    const L = RISK_RAMP.map(lightness)
    for (let i = 1; i < L.length; i++) expect(L[i]).toBeLessThan(L[i - 1] - 0.05)
  })

  it('every adjacent risk step is clearly distinct for normal, protan, deutan and tritan vision (ΔE ≥ 8)', () => {
    for (const v of VISIONS) for (const [a, b] of pairs(RISK_RAMP)) expect(deltaE(a, b, v), `${v} ${a} ${b}`).toBeGreaterThanOrEqual(8)
  })

  it('context ramp: monotonic lightness, adjacent ΔE ≥ 7 under all visions (values on hover are the 2nd encoding)', () => {
    const L = CONTEXT_RAMP.map(lightness)
    for (let i = 1; i < L.length; i++) expect(L[i]).toBeGreaterThan(L[i - 1] + 0.05)
    for (const v of VISIONS) for (const [a, b] of pairs(CONTEXT_RAMP)) expect(deltaE(a, b, v), `${v} ${a} ${b}`).toBeGreaterThanOrEqual(7)
  })

  it('the least-risky color stands out strongly against the dark globe; every step is visible', () => {
    expect(contrast(RISK_RAMP[0], GLOBE)).toBeGreaterThan(12)
    for (const c of [...RISK_RAMP, ...CONTEXT_RAMP]) expect(contrast(c, GLOBE), c).toBeGreaterThan(1.8)
  })

  it('no-data grey and the conflict-point color cannot be confused with any ramp step', () => {
    for (const c of [...RISK_RAMP, ...CONTEXT_RAMP]) expect(deltaE(c, NO_DATA)).toBeGreaterThan(10)
    for (const v of VISIONS) {
      for (const c of RISK_RAMP) expect(deltaE(c, CONFLICT_COLOR, v), `${v} ${c}`).toBeGreaterThanOrEqual(8)
      // context maps: floor 6.5 is legal because conflict marks also differ in shape (3D columns)
      for (const c of CONTEXT_RAMP) expect(deltaE(c, CONFLICT_COLOR, v), `${v} ${c}`).toBeGreaterThanOrEqual(6.5)
    }
  })

  it('higher-is-better indicators use the reversed ramp (high reserves = pale = low risk)', () => {
    expect(rampOf('risk_reversed')[0]).toBe(RISK_RAMP[RISK_RAMP.length - 1])
    expect(rampOf('risk')).toEqual(RISK_RAMP)
  })
})
