import { describe, expect, it } from 'vitest'
import { binIndex, colorFor, linearBins, mix, NO_DATA, quantileBins, RAMP } from './colors'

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
