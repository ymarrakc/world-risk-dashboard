// Networks 3D: height mapping, edge cap, 2D/3D toggle state and URL handling.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DIM_KEY, edgesFor3d, H3D, heightOf, HEIGHT_TICKS, HUB_LEVEL, initialDim, MAX_3D_EDGES, rememberDim, UNRANKED_LEVEL } from './net3d'
import { readUrlState, URL_DEFAULTS, writeSearch } from './urlState'

describe('height mapping (risk score -> height)', () => {
  it('0 at the floor, 100 at the top, linear in between', () => {
    expect(heightOf(0)).toBe(0); expect(heightOf(100)).toBe(H3D); expect(heightOf(50)).toBe(H3D / 2); expect(heightOf(25, 'country', 200)).toBe(50)
  })
  it('lower risk sits lower', () => expect(heightOf(12)).toBeLessThan(heightOf(80)))
  it('unranked countries get their own default shelf below the floor (not a fake score)', () => {
    for (const v of [null, undefined, NaN]) expect(heightOf(v)).toBe(UNRANKED_LEVEL)
    expect(UNRANKED_LEVEL).toBeLessThan(heightOf(0))
  })
  it('blocs and organizations sit on a shelf above the top', () => {
    expect(heightOf(null, 'hub')).toBe(HUB_LEVEL); expect(HUB_LEVEL).toBeGreaterThan(heightOf(100))
  })
  it('scores outside 0–100 are clamped', () => { expect(heightOf(-5)).toBe(0); expect(heightOf(140)).toBe(H3D) })
  it('the axis has ticks for 0, 50, 100, unranked and blocs', () => {
    expect(HEIGHT_TICKS.map((t) => t.label)).toEqual(['0 (lowest risk)', '50', '100 (highest risk)', 'unranked', 'blocs and organizations'])
  })
})

describe('edge cap in 3D', () => {
  const edges = Array.from({ length: 900 }, (_, i) => ({ i }))
  it('keeps the first (strongest) edges up to the cap', () => {
    const out = edgesFor3d(edges)
    expect(out.length).toBe(MAX_3D_EDGES); expect(out[0].i).toBe(0); expect(out.at(-1)!.i).toBe(MAX_3D_EDGES - 1)
  })
  it('under the cap nothing changes (same array)', () => { const few = edges.slice(0, 150); expect(edgesFor3d(few)).toBe(few) })
  it('ghosted (removed) edges are always kept, within the same total', () => {
    const out = edgesFor3d(edges, (e) => e.i >= 880, 600)
    expect(out.length).toBe(600); expect(out.filter((e) => e.i >= 880).length).toBe(20); expect(out[579].i).toBe(579)
  })
})

describe('2D / 3D toggle state', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } } }
  it('defaults to 2D', () => expect(initialDim(null, mem().s)).toBe('2d'))
  it('remembers the last choice in local storage', () => {
    const { m, s } = mem(); rememberDim('3d', s)
    expect(m.get(DIM_KEY)).toBe('3d'); expect(initialDim('', s)).toBe('3d')
  })
  it('the address wins over local storage', () => {
    const { s } = mem(); rememberDim('3d', s)
    expect(initialDim('2d', s)).toBe('2d')
    expect(initialDim('3d', mem().s)).toBe('3d')
  })
  it('storage errors fall back to 2D', () => {
    expect(initialDim(null, { getItem: () => { throw new Error('denied') } })).toBe('2d')
    expect(() => rememberDim('3d', { setItem: () => { throw new Error('denied') } })).not.toThrow()
  })
  it('the URL carries dim=3d and height=off only while Networks is on', () => {
    expect(writeSearch('', { ...URL_DEFAULTS, net: 'trade', dim: '3d', height: 'off' })).toBe('?net=trade&dim=3d&height=off')
    expect(writeSearch('', { ...URL_DEFAULTS, net: 'trade', dim: '3d' })).toBe('?net=trade&dim=3d')
    expect(writeSearch('', { ...URL_DEFAULTS, net: 'trade', dim: '2d', height: 'off' })).toBe('?net=trade')
    expect(writeSearch('', { ...URL_DEFAULTS, dim: '3d', height: 'off' })).toBe('')
    expect(readUrlState('?net=trade&dim=3d&height=off')).toMatchObject({ net: 'trade', dim: '3d', height: 'off' })
    expect(readUrlState('?dim=bogus&height=bogus')).toMatchObject({ dim: '', height: 'risk' })
  })
  it('App: falls back to 2D when WebGL is missing or the 3D module fails', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("return d === '3d' && !webglAvailable() ? '2d' : d")
    expect(app).toMatch(/<ErrorBoundary onError=\{\(\) => \{ setNetDimRaw\('2d'\)/)
    expect(app).toContain("const NetworkGraph3D = lazy(() => import('./components/NetworkGraph3D'))")
  })
})
